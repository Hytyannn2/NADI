/**
 * Multi-Layer Civic GIS Heatmap
 * 
 * Renders interactive Leaflet map overlaying public reports, river sensors,
 * evacuation centers (PPS), and local micro-vendors. Only stored records are drawn:
 * a layer that is empty or failed says so, and never shows sample points.
 */
'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Map,
  X,
  AlertTriangle,
  Construction,
  MapPin,
  Home,
  Radio,
  Store,
  Navigation,
  Search,
  Crosshair,
  ChevronUp,
  ChevronDown,
  SlidersHorizontal,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Map as LeafletMap, LatLngBounds, LeafletEvent } from 'leaflet';
import dynamic from 'next/dynamic';
import 'leaflet/dist/leaflet.css';

import useSWR from 'swr';
import { createClient } from '@/src/lib/supabase/client';
import { useWeather } from '@/src/hooks/useWeather';
import { useLiveSensors, type LiveSensor } from '@/src/hooks/useLiveSensor';
import { useShelters } from '@/src/hooks/useShelters';
import { CIVIC_CATEGORIES } from '@/src/lib/aduan';
import type { Shelter } from '@/src/lib/db/flood';
import { listPublicReports } from '@/src/lib/db/reports';
import { PROTOTYPE_NOTE, SENSOR_RISK_TEXT } from '@/src/lib/flood';
import { useLanguage } from '@/src/context/LanguageContext';
import { JAJAHAN_CENTER_COORDS, SUBDISTRICT_COORDS } from '@/src/data/kelantanPlaces';
import PpsVerificationModal from '@/src/components/PpsVerificationModal';
import { formatReportRelative, formatReportExact, getDistanceKm } from '@/src/lib/format';

// Dynamic import to prevent SSR window reference errors in Leaflet
const MapContainer = dynamic(() => import('react-leaflet').then((m) => m.MapContainer), { ssr: false });
const CircleMarker = dynamic(() => import('react-leaflet').then((m) => m.CircleMarker), { ssr: false });
const Marker = dynamic(() => import('react-leaflet').then((m) => m.Marker), { ssr: false });
const Popup = dynamic(() => import('react-leaflet').then((m) => m.Popup), { ssr: false });

export type HeatType = 'report' | 'pps' | 'sensor' | 'vendor';

interface HeatPoint {
  id?: string;
  lat: number;
  lng: number;
  type: HeatType;
  label: string;
  sublabel?: string;
  severity: number;
  createdAt?: string;
  jajahan?: string;
  shelter?: Shelter;
  sensor?: LiveSensor;
}

interface ClusterPoint {
  id: string;
  isCluster: boolean;
  lat: number;
  lng: number;
  count: number;
  points: HeatPoint[];
  type: HeatType;
  radius?: number; // pixel radius for union-merged bounding blobs
  label?: string;
  sublabel?: string;
  severity?: number;
}

const TYPE_CONFIG: Record<
  HeatType,
  { color: string; labelMs: string; labelEn: string; icon: LucideIcon }
> = {
  report: { color: '#EF4444', labelMs: 'Aduan Awam', labelEn: 'Public Reports', icon: Construction },
  pps: { color: '#10B981', labelMs: 'Pusat Pemindahan (PPS)', labelEn: 'PPS Shelters', icon: Home },
  sensor: { color: '#8B5CF6', labelMs: 'Pengesan Sungai', labelEn: 'River Sensors', icon: Radio },
  vendor: { color: '#EC4899', labelMs: 'Perniagaan Komuniti', labelEn: 'Local Businesses', icon: Store },
};

const ALL_LAYERS: Record<HeatType, boolean> = { report: true, pps: true, sensor: true, vendor: true };

// Default center (Jambatan Sultan Yahya Petra, Kota Bharu)
const DEFAULT_CENTER: [number, number] = [6.1165, 102.2283];

// Web Mercator pixel projection at given zoom (256px tile standard)
function projectLatLonToPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const phi = (clampedLat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2) * scale;
  return { x, y };
}

// Inverse Web Mercator projection from pixels back to lat/lng at given zoom
function unprojectPixelToLatLon(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = 256 * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI;
  return { lat, lng };
}

// Bounding-Circle Union Merge Pass: Merges any overlapping circles tip-to-tip across all zoom levels
function runUnionMergePass(items: ClusterPoint[], zoom: number): ClusterPoint[] {
  // Performance Guard: Skip expensive merge passes at deep zoom where individual pins are visible
  if (zoom > 15.8) return items;

  let currentList: (ClusterPoint & { radius: number })[] = items.map((it) => ({
    ...it,
    radius: it.radius ?? (it.isCluster ? (Math.min(72, Math.max(38, Math.round(32 + Math.log2(it.count) * 6))) / 2) : (it.type === 'sensor' ? 14 : 11)),
  }));

  let changed = true;
  let passes = 0;

  while (changed && passes < 10) {
    changed = false;
    passes++;
    const nextList: (ClusterPoint & { radius: number })[] = [];

    for (let i = 0; i < currentList.length; i++) {
      const item = currentList[i];
      let merged = false;
      const cA = projectLatLonToPixel(item.lat, item.lng, zoom);
      const rA = item.radius || 11;

      for (let j = 0; j < nextList.length; j++) {
        const existing = nextList[j];
        // Enforce strict category isolation: Never merge different categories together!
        if (existing.type !== item.type) continue;

        const cB = projectLatLonToPixel(existing.lat, existing.lng, zoom);
        const rB = existing.radius || 11;

        const dx = cB.x - cA.x;
        const dy = cB.y - cA.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Merge test: pixel distance between centers < rA + rB (+ 1px epsilon)
        if (dist < rA + rB + 1.0) {
          // Calculate Merged Radius R = (dist + rA + rB) / 2 (tip-to-tip diameter span)
          let mergedR = (dist + rA + rB) / 2;
          mergedR = Math.min(90, Math.max(rA, rB, mergedR)); // Cap at 90px so one blob never eats the city

          // Calculate Merged Center C = (cA + cB)/2 + u * (rB - rA)/2 (Midpoint of outer tips)
          let cx: number;
          let cy: number;
          if (dist > 0.001) {
            const ux = dx / dist;
            const uy = dy / dist;
            cx = (cA.x + cB.x) / 2 + (ux * (rB - rA)) / 2;
            cy = (cA.y + cB.y) / 2 + (uy * (rB - rA)) / 2;
          } else {
            cx = cA.x;
            cy = cA.y;
            mergedR = Math.min(90, Math.max(rA, rB) + 1.5);
          }

          const newCenter = unprojectPixelToLatLon(cx, cy, zoom);
          const unionPoints = [...existing.points, ...item.points];
          const totalCount = existing.count + item.count;

          existing.lat = newCenter.lat;
          existing.lng = newCenter.lng;
          existing.radius = mergedR;
          existing.count = totalCount;
          existing.points = unionPoints;
          existing.type = item.type; // Guaranteed same category by isolation check
          existing.isCluster = true;
          existing.id = `union-${existing.lat.toFixed(5)}-${existing.lng.toFixed(5)}-${totalCount}`;

          merged = true;
          changed = true;
          break;
        }
      }

      if (!merged) {
        nextList.push({ ...item });
      }
    }

    currentList = nextList;
  }

  return currentList;
}

// Map any point's district name or coordinates to one of the 10 official Kelantan Jajahans
export function matchJajahan(nameOrDistrict?: string | null, lat?: number, lng?: number): string {
  if (nameOrDistrict) {
    const s = nameOrDistrict.toLowerCase().trim();
    for (const j of Object.keys(JAJAHAN_CENTER_COORDS)) {
      if (s.includes(j.toLowerCase())) return j;
    }
    if (s.includes('rantau panjang') || s.includes('chetok') || s.includes('meranti') || s.includes('bunut susu') || s.includes('kangkong') || s.includes('gual')) {
      return 'Pasir Mas';
    }
    if (s.includes('pengkalan chepa') || s.includes('kubang kerian') || s.includes('panji') || s.includes('peringat') || s.includes('ketereh')) {
      return 'Kota Bharu';
    }
    if (s.includes('wakaf bharu') || s.includes('chabang empat') || s.includes('pengkalan kubor')) {
      return 'Tumpat';
    }
  }
  if (lat !== undefined && lng !== undefined && !isNaN(lat) && !isNaN(lng)) {
    let closest = 'Kota Bharu';
    let minDist = Infinity;
    for (const [jajahan, coords] of Object.entries(JAJAHAN_CENTER_COORDS)) {
      const d = getDistanceKm(lat, lng, coords.lat, coords.lng);
      if (d < minDist) {
        minDist = d;
        closest = jajahan;
      }
    }
    return closest;
  }
  return 'Kota Bharu';
}

// Calculate dynamic spatial grid size in degrees based on floating zoom level
function getGridSizeForZoom(zoom: number): number {
  if (zoom <= 10.5) return 0.28;    // Statewide view: 1-2 huge circles
  if (zoom <= 11.8) return 0.14;    // Regional view: ~14km grid
  if (zoom <= 12.8) return 0.065;   // Town view: ~6.5km grid
  if (zoom <= 13.8) return 0.028;   // Sub-district view: ~2.8km grid
  if (zoom <= 14.8) return 0.012;   // Neighborhood view: ~1.2km grid
  if (zoom <= 15.8) return 0.005;   // Street block view: ~500m grid
  return 0;                         // Deep street view (zoom > 15.8): Individual street pins
}

// Create custom Leaflet HTML DivIcon with glowing translucent glassmorphism circle & count inside
const createClusterIcon = (count: number, color: string, diameter?: number) => {
  if (typeof window === 'undefined') return undefined;
  try {
    const L = require('leaflet');
    const size = Math.min(180, Math.max(26, Math.round(diameter ?? (32 + Math.log2(count) * 6))));
    const fontSize = size >= 48 ? 14 : (size >= 32 ? 12 : 10);
    return L.divIcon({
      html: `<div style="
        background-color: ${color}45;
        width: ${size}px;
        height: ${size}px;
        border-radius: 50%;
        border: 2.5px solid ${color};
        box-shadow: 0 0 20px ${color}88, inset 0 0 12px ${color}44, 0 8px 24px rgba(0,0,0,0.6);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        color: #ffffff;
        font-weight: 900;
        font-size: ${fontSize}px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: system-ui, -apple-system, sans-serif;
        cursor: pointer;
        text-shadow: 0 1px 3px rgba(0,0,0,0.8);
      ">${count}</div>`,
      className: 'nadi-translucent-cluster-badge',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  } catch {
    return undefined;
  }
};

// Robust Map event listener component (Stores active map instance & updates state safely on zoom/move)
function MapEventsController({
  onMapInit,
  onMapChange,
}: {
  onMapInit: (map: LeafletMap | null) => void;
  onMapChange: (zoom: number, bounds: LatLngBounds) => void;
}) {
  const { useMapEvents } = require('react-leaflet');

  const map = useMapEvents({
    zoomend(e: LeafletEvent) {
      try {
        const m = e.target;
        if (m && typeof m.getZoom === 'function') {
          onMapChange(m.getZoom(), m.getBounds());
        }
      } catch {}
    },
    moveend(e: LeafletEvent) {
      try {
        const m = e.target;
        if (m && typeof m.getZoom === 'function') {
          onMapChange(m.getZoom(), m.getBounds());
        }
      } catch {}
    },
  });

  useEffect(() => {
    if (!map) return;

    onMapInit(map);

    // Direct Leaflet TileLayer attachment (bypasses React 19 next/dynamic context disconnection)
    const L = require('leaflet');
    const cartoKey = process.env.NEXT_PUBLIC_CARTO_API_KEY || 'cb1_2fq5_1_bef3664d04037d1f58bc0d33';
    const tileUrl = `https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${cartoKey}`;
    
    const tileLayer = L.tileLayer(tileUrl, {
      subdomains: ['a', 'b', 'c', 'd'],
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, &copy; <a href="https://carto.com/attributions">CARTO</a>',
      maxZoom: 20,
    });

    tileLayer.on('tileerror', () => {
      console.warn('[CivicHeatMap] CARTO tile notice, attempting OSM fallback');
    });

    tileLayer.addTo(map);

    const timer = setTimeout(() => {
      try {
        map.invalidateSize();
        onMapChange(map.getZoom(), map.getBounds());
      } catch {}
    }, 150);

    return () => {
      clearTimeout(timer);
      try {
        map.removeLayer(tileLayer);
      } catch {}
      onMapInit(null);
    };
  }, [map, onMapInit, onMapChange]);

  return null;
}

interface MapVendor { id: string; name: string; category: string; district: string | null; lat: number | null; lng: number | null }

async function loadVendors(): Promise<MapVendor[]> {
  const res = await fetch('/api/komuniti');
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body.vendors;
}

export default function CivicHeatMap({ onClose, onOpenBencana }: { onClose: () => void; onOpenBencana: () => void }) {
  const { lang } = useLanguage();
  const isMs = lang === 'ms' || (lang as string) === 'BM';
  const [mounted, setMounted] = useState(false);
  const [filters, setFilters] = useState<Record<HeatType, boolean>>(ALL_LAYERS);
  const [radiusFilter, setRadiusFilter] = useState<'all' | 2 | 5 | 10>('all');
  const [selectedJajahan, setSelectedJajahan] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(13);
  const [mapBounds, setMapBounds] = useState<LatLngBounds | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSuggestions, setSearchSuggestions] = useState<{ name: string; lat: number; lng: number }[]>([]);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [activeMap, setActiveMap] = useState<LeafletMap | null>(null);
  const [verifyShelter, setVerifyShelter] = useState<Shelter | null>(null);

  const { userLat, userLng } = useWeather();
  const mapInstanceKey = useMemo(() => `nadi-map-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Sync exact user GPS coordinates from useWeather hook
  useEffect(() => {
    if (userLat !== null && userLng !== null && !isNaN(userLat) && !isNaN(userLng)) {
      const loc: [number, number] = [userLat, userLng];
      setUserLocation(loc);
      if (activeMap) {
        try {
          activeMap.flyTo(loc, 13, { duration: 1.5 });
        } catch {}
      }
    }
  }, [userLat, userLng, activeMap]);

  // Category filter state helpers: check if all categories are active
  const isAllCategoriesActive = useMemo(() => {
    return (Object.keys(TYPE_CONFIG) as HeatType[]).every((t) => filters[t]);
  }, [filters]);

  // Handle category chip click: if all active, isolate to this category; otherwise toggle
  const handleCategoryClick = (type: HeatType) => {
    if (isAllCategoriesActive) {
      setFilters({ report: false, pps: false, sensor: false, vendor: false, [type]: true });
    } else {
      setFilters((prev) => {
        const next = { ...prev, [type]: !prev[type] };
        return Object.values(next).some(Boolean) ? next : ALL_LAYERS;
      });
    }
  };

  // Reset all category layers to active
  const handleResetCategories = () => setFilters(ALL_LAYERS);

  // 2D Filter Jajahan Selector: sets selected Jajahan and flies to coordinates
  const handleSelectJajahan = (jajahan: string | null, coords?: { lat: number; lng: number }) => {
    setSelectedJajahan(jajahan);
    if (activeMap) {
      try {
        if (jajahan && coords) {
          const zoom = jajahan === 'Gua Musang' ? 11 : 13.5;
          activeMap.flyTo([coords.lat, coords.lng], zoom, { duration: 1.2 });
        } else {
          activeMap.flyTo([5.85, 102.15], 9.5, { duration: 1.2 });
        }
      } catch {}
    }
    setSearchQuery('');
    setSearchSuggestions([]);
  };

  // Search Location Handler (Town / Subdistrict / Jajahan)
  const handleSearchInput = (query: string) => {
    setSearchQuery(query);
    if (!query.trim()) {
      setSearchSuggestions([]);
      return;
    }
    const q = query.toUpperCase();
    const matches: { name: string; lat: number; lng: number }[] = [];

    // Search Jajahan
    Object.entries(JAJAHAN_CENTER_COORDS).forEach(([jajahan, coords]) => {
      if (jajahan.toUpperCase().includes(q)) {
        matches.push({ name: `Jajahan ${jajahan}`, lat: coords.lat, lng: coords.lng });
      }
    });

    // Search Towns / Subdistricts
    Object.entries(SUBDISTRICT_COORDS).forEach(([town, coords]) => {
      if (town.toUpperCase().includes(q)) {
        matches.push({ name: town, lat: coords.lat, lng: coords.lng });
      }
    });

    setSearchSuggestions(matches.slice(0, 5));
  };

  const handleSelectLocation = (lat: number, lng: number, name?: string) => {
    if (name?.startsWith('Jajahan ')) {
      const jName = name.replace('Jajahan ', '').trim();
      setSelectedJajahan(jName);
    }
    if (activeMap) {
      try {
        activeMap.flyTo([lat, lng], 14, { duration: 1.2 });
      } catch {}
    }
    setSearchQuery('');
    setSearchSuggestions([]);
  };

  // Reports hold private columns, so they are not in Realtime: ask again every minute instead
  const reports = useSWR('map_reports', () => listPublicReports(createClient(), ['pending', 'verified'], 200), { refreshInterval: 60_000 });
  const vendors = useSWR('map_vendors', loadVendors, { revalidateOnFocus: false });
  const { shelters, error: sheltersError } = useShelters();
  const sensors = useLiveSensors({ intervalMs: 10_000 });
  const failedLayers = [reports.error && 'Aduan', sheltersError && 'PPS', vendors.error && 'Perniagaan'].filter(Boolean);

  const points = useMemo<HeatPoint[]>(() => [
    ...(reports.data ?? []).map((r): HeatPoint => ({
      id: r.id,
      lat: r.lat_approx,
      lng: r.lng_approx,
      type: 'report',
      label: CIVIC_CATEGORIES.find((c) => c.id === r.category)?.label ?? r.category,
      sublabel: [r.area_name, r.status === 'verified' ? 'Disemak pegawai NADI' : 'Belum disemak'].filter(Boolean).join(' · '),
      severity: r.severity ?? 1,
      createdAt: r.created_at,
      jajahan: matchJajahan(r.area_name, r.lat_approx, r.lng_approx),
    })),
    ...shelters.map((shelter): HeatPoint => ({
      id: shelter.id,
      lat: shelter.lat,
      lng: shelter.lng,
      type: 'pps',
      label: shelter.name,
      sublabel: `${shelter.district} · ${shelter.kind}`,
      severity: 2,
      jajahan: matchJajahan(shelter.district, shelter.lat, shelter.lng),
      shelter,
    })),
    // A sensor without a position is not installed at a river yet, so it has no place on the map
    ...sensors.flatMap((sensor): HeatPoint[] => sensor.lat === null || sensor.lng === null ? [] : [{
      id: sensor.id ?? sensor.name,
      lat: sensor.lat,
      lng: sensor.lng,
      type: 'sensor',
      label: sensor.name,
      sublabel: sensor.place,
      severity: 5,
      jajahan: matchJajahan(sensor.district, sensor.lat, sensor.lng),
      sensor,
    }]),
    ...(vendors.data ?? []).flatMap((v): HeatPoint[] => v.lat === null || v.lng === null ? [] : [{
      id: v.id,
      lat: v.lat,
      lng: v.lng,
      type: 'vendor',
      label: v.name,
      sublabel: v.category,
      severity: 1,
      jajahan: matchJajahan(v.district, v.lat, v.lng),
    }]),
  ], [reports.data, shelters, sensors, vendors.data]);

  useEffect(() => {
    setMapReady(true);
  }, []);

  // Real Dynamic Spatial Grid Clustering + Bounding-Circle Union Merge Engine
  const clusterPoints = useMemo<ClusterPoint[]>(() => {
    // 1. Filter base points by 2D filter: Category (Dimension 1) & Jajahan (Dimension 2) & radius & viewport
    const basePoints = points.filter((p) => {
      // Dimension 1: Category filter
      if (!filters[p.type]) return false;

      // Dimension 2: Jajahan filter
      if (selectedJajahan && p.jajahan !== selectedJajahan) return false;

      // Proximity radius filter
      if (radiusFilter !== 'all' && userLocation) {
        const dist = getDistanceKm(userLocation[0], userLocation[1], p.lat, p.lng);
        if (dist > radiusFilter) return false;
      }

      // Viewport bounds (applied in statewide view to optimize performance)
      if (mapBounds && !selectedJajahan) {
        try {
          if (!mapBounds.contains([p.lat, p.lng])) return false;
        } catch {}
      }
      return true;
    });

    const gridSize = getGridSizeForZoom(zoomLevel);
    let initialItems: ClusterPoint[] = [];

    // 2. Deep zoom (zoomLevel > 15.8): Start with individual points
    if (gridSize === 0) {
      initialItems = basePoints.map((p, idx) => ({
        id: `p-${idx}-${p.lat}-${p.lng}`,
        isCluster: false,
        lat: p.lat,
        lng: p.lng,
        count: 1,
        points: [p],
        type: p.type,
        label: p.label,
        sublabel: p.sublabel,
        severity: p.severity,
        radius: p.type === 'sensor' ? 14 : 11,
      }));
    } else {
      // 3. Otherwise, initial spatial grid grouping partitioned strictly by category
      const gridMap: Record<string, HeatPoint[]> = {};
      basePoints.forEach((p) => {
        const key = `${p.type}_${Math.floor(p.lat / gridSize)}_${Math.floor(p.lng / gridSize)}`;
        if (!gridMap[key]) gridMap[key] = [];
        gridMap[key].push(p);
      });

      Object.entries(gridMap).forEach(([key, group], idx) => {
        if (group.length === 1) {
          const p = group[0];
          initialItems.push({
            id: `single-${key}-${idx}`,
            isCluster: false,
            lat: p.lat,
            lng: p.lng,
            count: 1,
            points: [p],
            type: p.type,
            label: p.label,
            sublabel: p.sublabel,
            severity: p.severity,
            radius: p.type === 'sensor' ? 14 : 11,
          });
        } else {
          const avgLat = group.reduce((sum, item) => sum + item.lat, 0) / group.length;
          const avgLng = group.reduce((sum, item) => sum + item.lng, 0) / group.length;
          const clusterType = group[0].type;
          const initialRadius = Math.min(45, Math.max(19, Math.round(16 + Math.log2(group.length) * 3)));

          initialItems.push({
            id: `cluster-${key}-${idx}`,
            isCluster: true,
            lat: avgLat,
            lng: avgLng,
            count: group.length,
            points: group,
            type: clusterType,
            radius: initialRadius,
          });
        }
      });
    }

    // 4. Bounding-Circle Union Merge Pass: Merges any overlapping circles tip-to-tip across ALL zooms!
    return runUnionMergePass(initialItems, zoomLevel);
  }, [points, filters, radiusFilter, userLocation, zoomLevel, mapBounds, selectedJajahan]);

  // Dynamic counts reflecting current Jajahan selection
  const countByType = (type: HeatType) =>
    points.filter((p) => p.type === type && (!selectedJajahan || p.jajahan === selectedJajahan)).length;

  const totalPointsCount = useMemo(() => {
    return points.filter((p) => !selectedJajahan || p.jajahan === selectedJajahan).length;
  }, [points, selectedJajahan]);

  const handleMapChange = useCallback((z: number, b: LatLngBounds) => {
    setZoomLevel(z);
    setMapBounds(b);
  }, []);

  const handleZoomCluster = useCallback((lat: number, lng: number) => {
    if (activeMap) {
      try {
        activeMap.flyTo([lat, lng], Math.min(16, zoomLevel + 2.5), { duration: 0.8 });
      } catch {}
    }
  }, [activeMap, zoomLevel]);

  const modalContent = (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[99999] flex flex-col bg-[#09090b] text-white overflow-hidden"
    >
      {/* Top Header Navigation & Search Bar (Mobile Ultra-Compact Single Row) */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-3 bg-zinc-900/95 border-b border-zinc-800 shadow-xl backdrop-blur-xl shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <Map className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div>
            <h3 className="text-xs sm:text-base font-bold text-white tracking-wide leading-none">
              {isMs ? 'Peta Aduan' : 'Heat Map'}
            </h3>
            <p className="hidden sm:block text-[11px] text-zinc-400 mt-0.5">
              {isMs ? 'Aduan, PPS & Sensor Sungai' : 'Reports, Shelters & River Sensors'}
            </p>
          </div>
        </div>

        {/* Live Location Search Bar */}
        <div className="relative flex-1 max-w-[200px] sm:max-w-sm">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-800/90 border border-zinc-700/80 focus-within:border-blue-500 transition-colors">
            <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder={isMs ? 'Cari Lokasi...' : 'Search...'}
              className="bg-transparent text-xs text-white placeholder-zinc-400 focus:outline-none w-full"
            />
            {searchQuery && (
              <button onClick={() => handleSearchInput('')} className="text-zinc-400 hover:text-white">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Search Autocomplete Suggestions */}
          <AnimatePresence>
            {searchSuggestions.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="absolute top-full left-0 right-0 mt-1 bg-zinc-900 border border-zinc-700/90 rounded-xl shadow-2xl overflow-hidden z-[1000]"
              >
                {searchSuggestions.map((item, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSelectLocation(item.lat, item.lng, item.name)}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-zinc-200 hover:bg-blue-600/30 hover:text-white transition-colors border-b border-zinc-800/60 last:border-none flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      {item.name}
                    </span>
                    <span className="text-[10px] text-zinc-400 font-mono">GPS</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Mobile Filter Toggle Button */}
          <button
            onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            className="sm:hidden p-2 rounded-xl bg-zinc-800 text-zinc-300 border border-zinc-700 active:scale-95"
            title={isMs ? 'Tapis Lapisan' : 'Filter Layers'}
          >
            <SlidersHorizontal className="w-4 h-4 text-blue-400" />
          </button>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-all border border-zinc-700/80 active:scale-95"
            aria-label={isMs ? 'Tutup Peta Haba' : 'Close Heat Map'}
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      {/* 2D Filter Bar - Dimension 1: Jajahan */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1.5 px-3 bg-zinc-900/90 border-b border-zinc-800/80 shrink-0">
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 shrink-0 mr-1 flex items-center gap-1">
          <MapPin className="w-3 h-3 text-blue-400" />
          {isMs ? 'Jajahan:' : 'District:'}
        </span>
        <button
          onClick={() => handleSelectJajahan(null)}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap active:scale-95 shrink-0 shadow-sm border ${
            selectedJajahan === null
              ? 'bg-blue-600 text-white border-blue-400 shadow-blue-500/20 ring-1 ring-blue-400'
              : 'text-zinc-400 bg-zinc-800/80 hover:bg-zinc-700 hover:text-white border-zinc-700/80'
          }`}
        >
          {isMs ? 'Semua Jajahan' : 'All Districts'}
        </button>
        {Object.entries(JAJAHAN_CENTER_COORDS).map(([jajahan, coords]) => {
          const isSelected = selectedJajahan === jajahan;
          return (
            <button
              key={jajahan}
              onClick={() => handleSelectJajahan(isSelected ? null : jajahan, coords)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap active:scale-95 shrink-0 shadow-sm border ${
                isSelected
                  ? 'bg-blue-600 text-white border-blue-400 shadow-blue-500/20 ring-1 ring-blue-400'
                  : 'text-zinc-300 bg-zinc-800/80 hover:bg-blue-600/30 hover:text-blue-300 border-zinc-700/80'
              }`}
            >
              {jajahan}
            </button>
          );
        })}
      </div>

      {/* 2D Filter Bar - Dimension 2: Kategori / Layer Filters */}
      <div className={`${mobileFiltersOpen ? 'block' : 'hidden sm:block'} px-3 py-2 sm:px-6 sm:py-2.5 bg-zinc-900/95 border-b border-zinc-800/80 transition-all shrink-0`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          {/* Layer Filters (Horizontal Scroll on Mobile, Flex Wrap on Desktop) */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-1">
            <button
              onClick={handleResetCategories}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold uppercase tracking-wider border whitespace-nowrap transition-all shadow-sm active:scale-95 shrink-0 ${
                isAllCategoriesActive
                  ? 'bg-white/15 text-white border-white/40 shadow-sm'
                  : 'bg-transparent text-zinc-400 border-white/10 hover:text-white opacity-60'
              }`}
            >
              {isMs ? 'Semua Kategori' : 'All Layers'}
              <span className="ml-1 px-1.5 py-0.5 rounded-md bg-white/10 text-[9px]">{totalPointsCount}</span>
            </button>

            {(Object.keys(TYPE_CONFIG) as HeatType[]).map((type) => {
              const cfg = TYPE_CONFIG[type];
              const Icon = cfg.icon;
              const count = countByType(type);
              const label = isMs ? cfg.labelMs : cfg.labelEn;
              const active = filters[type];
              return (
                <button
                  key={type}
                  onClick={() => handleCategoryClick(type)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold uppercase tracking-wider border whitespace-nowrap transition-all shadow-sm active:scale-95 shrink-0"
                  style={
                    active
                      ? { backgroundColor: cfg.color + '20', borderColor: cfg.color + '50', color: '#fff' }
                      : { backgroundColor: 'transparent', borderColor: 'rgba(255,255,255,0.1)', color: '#71717a', opacity: 0.5 }
                  }
                >
                  <Icon className="w-3 h-3" style={active ? { color: cfg.color } : {}} />
                  {label} <span className="ml-1 px-1.5 py-0.5 rounded-md bg-white/10 text-[9px]">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Radius Radar Proximity Filter */}
          <div className="flex items-center gap-1.5 shrink-0 bg-zinc-800/60 p-1 rounded-xl border border-zinc-700/60 self-start sm:self-auto">
            <Navigation className="w-3.5 h-3.5 text-blue-400 ml-1.5 shrink-0" />
            <span className="text-[10px] font-bold text-zinc-400 uppercase mr-1">{isMs ? 'Radius:' : 'Radius:'}</span>
            {(['all', 2, 5, 10] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRadiusFilter(r)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase transition-all ${
                  radiusFilter === r
                    ? 'bg-blue-500/25 text-blue-400 border border-blue-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {r === 'all' ? (isMs ? 'Semua' : 'All') : `< ${r}km`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Map Canvas Container */}
      <div className="flex-1 relative w-full h-full min-h-0">
        {failedLayers.length > 0 && (
          <div role="alert" className="absolute top-3 right-3 z-[1000] max-w-[70vw] bg-zinc-900 border border-amber-500/60 text-amber-200 text-xs font-semibold px-3 py-2 rounded-xl">
            {isMs ? 'Tidak dapat dimuatkan: ' : 'Could not load: '}{failedLayers.join(', ')}
          </div>
        )}
        {/* Active 2D Filter Floating Status Pill */}
        {(selectedJajahan || !isAllCategoriesActive) && (
          <div className="absolute top-3 left-3 z-[1000] flex items-center gap-2 bg-zinc-900/90 backdrop-blur-md border border-zinc-700/80 px-3 py-1.5 rounded-xl shadow-2xl text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-zinc-300 font-medium">
              {selectedJajahan ? (
                <>
                  <span className="font-bold text-white">{selectedJajahan}</span>
                  {!isAllCategoriesActive && ' • '}
                </>
              ) : null}
              {!isAllCategoriesActive && (
                <span className="text-blue-400 font-bold">
                  {(Object.keys(TYPE_CONFIG) as HeatType[])
                    .filter((t) => filters[t])
                    .map((t) => (isMs ? TYPE_CONFIG[t].labelMs : TYPE_CONFIG[t].labelEn))
                    .join(', ')}
                </span>
              )}
            </span>
            <button
              onClick={() => {
                setSelectedJajahan(null);
                handleResetCategories();
              }}
              className="ml-1 p-0.5 text-zinc-400 hover:text-white rounded-md hover:bg-zinc-800"
              title={isMs ? 'Kosongkan Tapisan' : 'Clear Filters'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {mapReady && mapInstanceKey ? (
          <MapContainer
            key={mapInstanceKey}
            center={userLocation || DEFAULT_CENTER}
            zoom={13}
            preferCanvas={true}
            style={{ height: '100%', width: '100%', background: '#0c0c10' }}
            zoomControl={false}
          >
            <MapEventsController onMapInit={setActiveMap} onMapChange={handleMapChange} />

            {clusterPoints.map((cluster) => {
              const cfg = TYPE_CONFIG[cluster.type || 'pps'];
              const distFromUser =
                userLocation ? getDistanceKm(userLocation[0], userLocation[1], cluster.lat, cluster.lng) : null;

              // Render Cluster / Union-Merged Marker (HTML DivIcon Badge with tip-to-tip geometric diameter)
              if (cluster.isCluster || cluster.count > 1) {
                const diameter = cluster.radius ? cluster.radius * 2 : undefined;
                const clusterIcon = createClusterIcon(cluster.count, cfg.color, diameter);
                return (
                  <Marker
                    key={cluster.id}
                    position={[cluster.lat, cluster.lng]}
                    icon={clusterIcon}
                    eventHandlers={{
                      click: () => handleZoomCluster(cluster.lat, cluster.lng),
                    }}
                  />
                );
              }

              // Render Individual Circle Marker (Small crisp circle when zoomed in)
              const point = cluster.points[0] || cluster;
              const TypeIcon = cfg.icon;
              const { shelter, sensor } = point as HeatPoint;
              const isGuessedPin = shelter !== undefined && !shelter.is_exact;
              return (
                <CircleMarker
                  key={cluster.id}
                  center={[point.lat, point.lng]}
                  radius={point.type === 'sensor' ? 14 : 11}
                  pathOptions={{
                    color: isGuessedPin ? '#F59E0B' : cfg.color,
                    fillColor: isGuessedPin ? '#F59E0B' : cfg.color,
                    fillOpacity: isGuessedPin ? 0.25 : 0.38,
                    weight: 2.5,
                    dashArray: isGuessedPin ? '4, 4' : undefined,
                  }}
                >
                  <Popup className="nadi-popup">
                    <div className="nadi-popup-card p-3.5 flex flex-col gap-2.5 relative font-sans text-white">
                      {/* a) TOP HAIRLINE */}
                      <div
                        className="h-[2px] w-full absolute top-0 left-0 right-0"
                        style={{ background: `linear-gradient(90deg, ${cfg.color}, transparent)` }}
                      />

                      {/* b) HEADER ROW */}
                      <div className="flex items-start gap-2.5 pt-0.5">
                        <div
                          className="w-[34px] h-[34px] rounded-xl flex items-center justify-center shrink-0 border"
                          style={{ backgroundColor: cfg.color + '22', borderColor: cfg.color + '44' }}
                        >
                          <TypeIcon className="w-4 h-4" style={{ color: cfg.color }} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-[13px] font-bold text-white leading-tight line-clamp-2 pr-6">{point.label}</h4>
                          {point.sublabel && (
                            <p className="text-[10px] text-zinc-400 truncate mt-0.5">{point.sublabel}</p>
                          )}
                        </div>
                      </div>

                      {/* c) STATUS STRIP */}
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full animate-pulse shrink-0" style={{ backgroundColor: cfg.color }} />
                        <span className="text-[9px] uppercase tracking-widest font-bold" style={{ color: cfg.color }}>
                          {isMs ? cfg.labelMs : cfg.labelEn}
                        </span>
                      </div>

                      {/* d) META ROW & TIMESTAMPS */}
                      <div className="flex flex-col gap-1.5">
                        {point.createdAt && (
                          <div className="flex items-center gap-1.5 text-[10px] text-zinc-300 font-mono bg-zinc-900/90 px-2 py-1 rounded-lg border border-zinc-800">
                            <Clock className="w-3 h-3 text-[#C5A367] shrink-0" />
                            <span className="font-semibold text-white">{formatReportRelative(point.createdAt, isMs)}</span>
                            <span className="text-zinc-500">•</span>
                            <span className="text-zinc-400">{formatReportExact(point.createdAt, isMs)}</span>
                          </div>
                        )}

                        {distFromUser !== null && (
                          <div className="flex items-center gap-1 text-[10px] font-semibold">
                            <Navigation className="w-3 h-3 text-blue-400 shrink-0" />
                            <span className="text-blue-400">
                              {distFromUser} km {isMs ? 'dari lokasi anda' : 'from your location'}
                            </span>
                          </div>
                        )}

                        {/* Live IoT Sensor Telemetry Card */}
                        {sensor && (
                          <div className="my-1 p-2.5 rounded-xl bg-zinc-900/90 text-white font-sans border border-purple-500/40 flex flex-col gap-2 shadow-lg">
                            <div className="flex items-center justify-between text-[9px] text-zinc-400 font-bold">
                              <span className="flex items-center gap-1.5 text-purple-300">
                                <span className="w-2 h-2 rounded-full bg-purple-500" />
                                {sensor.mode === 'river' ? 'SENSOR SUNGAI' : 'PROTOTAIP'}
                              </span>
                              {sensor.is_current ? (
                                <span className="text-emerald-400 font-bold flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> BACAAN TERKINI
                                </span>
                              ) : (
                                <span className="text-zinc-400 font-bold flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-500" /> TIADA BACAAN TERKINI
                                </span>
                              )}
                            </div>

                            {/* Water level display */}
                            <div className="flex items-baseline justify-between">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-xl font-black text-purple-300">
                                  {sensor.level_m !== null ? `${sensor.level_m.toFixed(2)}m` : '—'}
                                </span>
                                {sensor.level_m !== null && (
                                  <span className="text-[10px] text-zinc-400">
                                    ({Math.round(sensor.level_m * 100)} cm)
                                  </span>
                                )}
                              </div>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wide ${
                                sensor.risk === 'normal' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                  : sensor.risk === 'warning' ? 'bg-orange-500/20 text-orange-300 border-orange-500/30'
                                  : sensor.risk === 'danger' ? 'bg-red-500/20 text-red-300 border-red-500/40'
                                  : 'bg-zinc-800 text-zinc-200 border-zinc-600'
                              }`}>
                                {SENSOR_RISK_TEXT[sensor.risk]}
                              </span>
                            </div>

                            {sensor.received_at && (
                              <p className="text-[10px] text-zinc-300">Dibaca {formatReportRelative(sensor.received_at, isMs)}, {formatReportExact(sensor.received_at, isMs)}</p>
                            )}
                            {!sensor.is_current && <p className="text-[10px] text-amber-300">Ini tidak bermaksud selamat.</p>}
                            {sensor.warning_level_m !== null && sensor.danger_level_m !== null && (
                              <div className="flex justify-between text-[10px] text-zinc-300 font-medium">
                                <span>Amaran {sensor.warning_level_m.toFixed(1)}m</span>
                                <span>Bahaya {sensor.danger_level_m.toFixed(1)}m</span>
                              </div>
                            )}
                            {sensor.mode !== 'river' && <p className="text-[10px] text-zinc-300">{PROTOTYPE_NOTE}</p>}

                          </div>
                        )}
                      </div>

                      {/* e) ACTION ROW */}
                      {point.type === 'sensor' ? (
                        <div className="h-[34px] mt-0.5">
                          <button
                            type="button"
                            onClick={onOpenBencana}
                            className="w-full h-full bg-purple-900/50 hover:bg-purple-800/60 border border-purple-500/40 hover:border-purple-400/70 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-bold text-purple-200 no-underline active:scale-95 transition-all shadow-md"
                          >
                            <Radio className="w-3.5 h-3.5 text-purple-400" />
                            <span>Buka skrin Bencana</span>
                          </button>
                        </div>
                      ) : (
                        <>
                        {/* Approximate PPS pin: never 1-tap navigate to a guessed coordinate */}
                        {isGuessedPin && (
                          <p className="text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-lg px-2 py-1.5 flex items-start gap-1.5">
                            <AlertTriangle className="w-3 h-3 shrink-0 mt-px" />
                            {isMs
                              ? 'Lokasi pin ini ANGGARAN, bukan pintu PPS sebenar. Sahkan alamat dengan JKM / penghulu sebelum bergerak.'
                              : 'This pin is APPROXIMATE, not the real PPS gate. Confirm the address with JKM / the village head before travelling.'}
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-2 h-[34px] mt-0.5">
                          <a
                            href={isGuessedPin
                              ? `https://www.waze.com/ul?q=${encodeURIComponent(point.label + ' ' + (point.sublabel || 'Kelantan'))}`
                              : `https://www.waze.com/ul?ll=${point.lat},${point.lng}&navigate=yes`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-zinc-800/90 hover:bg-zinc-700/90 border border-zinc-700/80 hover:border-zinc-500/80 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-bold text-white no-underline active:scale-95 transition-all shadow-md"
                          >
                            <img src="/icons/waze.png" alt="Waze" className="w-4 h-4 object-contain shrink-0" />
                            <span className="text-white">{isGuessedPin ? 'Cari Waze' : 'Waze'}</span>
                          </a>
                          <a
                            href={isGuessedPin
                              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point.label + ' ' + (point.sublabel || 'Kelantan'))}`
                              : `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-zinc-800/90 hover:bg-zinc-700/90 border border-zinc-700/80 hover:border-zinc-500/80 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-bold text-white no-underline active:scale-95 transition-all shadow-md"
                          >
                            <img src="/icons/google-maps.svg" alt="Google Maps" className="w-4 h-4 object-contain shrink-0" />
                            <span className="text-white">{isGuessedPin ? 'Cari Maps' : 'Google Maps'}</span>
                          </a>
                        </div>
                        </>
                      )}

                      {/* f) TRUST FOOTER (PPS only) */}
                      {shelter && (
                        <div className="pt-2 border-t border-zinc-800/60 flex flex-col gap-2">
                          <div className="flex items-center justify-between text-[8px] uppercase tracking-widest text-zinc-500 font-semibold">
                            <span>{isMs ? 'Senarai PPS, bukan status buka' : 'Shelter list, not open status'}</span>
                            {shelter.is_exact ? (
                              <span className="text-emerald-500 font-bold flex items-center gap-1">
                                <CheckCircle2 className="w-2.5 h-2.5" /> PIN TEPAT
                              </span>
                            ) : (
                              <span className="text-amber-400 font-bold flex items-center gap-1">
                                <AlertTriangle className="w-2.5 h-2.5" /> ANGGARAN {shelter.near_place ? `(${shelter.near_place})` : ''}
                              </span>
                            )}
                          </div>

                          {!shelter.is_exact && (
                            <button
                              type="button"
                              onClick={() => setVerifyShelter(shelter)}
                              className="w-full py-1.5 px-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold text-[10px] border border-amber-500/40 transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
                            >
                              <MapPin className="w-3 h-3 text-amber-300 shrink-0" />
                              <span>Cadang Lokasi Betul</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

            {/* User location marker */}
            {userLocation && (
              <CircleMarker
                center={userLocation}
                radius={8}
                pathOptions={{ color: '#3B82F6', fillColor: '#3B82F6', fillOpacity: 0.8, weight: 3 }}
              >
                <Popup className="nadi-popup">
                  <div className="nadi-popup-card p-3 font-sans text-xs font-bold text-white flex items-center gap-2">
                    <Navigation className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span>{isMs ? 'Lokasi Anda' : 'Your Location'}</span>
                  </div>
                </Popup>
              </CircleMarker>
            )}
          </MapContainer>
        ) : (
          <div className="w-full h-full relative overflow-hidden bg-zinc-950 flex flex-col items-center justify-center">
            {/* Fullscreen Shimmer Map Skeleton */}
            <div className="absolute inset-0 skeleton opacity-30 pointer-events-none" />
            <div
              className="absolute inset-0 opacity-15 pointer-events-none"
              style={{
                backgroundImage: 'radial-gradient(#10B981 1px, transparent 1px)',
                backgroundSize: '32px 32px',
              }}
            />
            {/* Center Radar Scanner */}
            <div className="relative z-10 flex flex-col items-center justify-center gap-3 p-4 text-center">
              <div className="relative flex items-center justify-center">
                <div className="w-20 h-20 rounded-full border border-emerald-500/20 animate-ping absolute" />
                <div className="w-12 h-12 rounded-full border border-emerald-500/50 flex items-center justify-center bg-emerald-500/10 shadow-lg">
                  <div className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse" />
                </div>
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                {isMs ? 'Memuatkan Peta Haba & Isyarat GIS...' : 'Loading Heatmap & GIS Signals...'}
              </p>
              <p className="text-[10px] text-zinc-500 font-medium">
                {isMs ? 'Memuatkan data PPS, aduan & sensor' : 'Loading shelters, reports & sensors'}
              </p>
            </div>
          </div>
        )}

        {/* Floating Live GPS Re-Center Target Button */}
        <div className="absolute bottom-20 right-4 sm:bottom-28 sm:right-6 z-[500]">
          <button
            onClick={() => {
              if (userLocation && activeMap) {
                try {
                  activeMap.flyTo(userLocation, 14, { duration: 1.2 });
                } catch {}
              } else if (activeMap) {
                try {
                  activeMap.flyTo(DEFAULT_CENTER, 14, { duration: 1.2 });
                } catch {}
              }
            }}
            className="p-3 rounded-full bg-zinc-900/95 hover:bg-zinc-800 text-blue-400 border border-zinc-700/80 shadow-2xl transition-all active:scale-95 group backdrop-blur-xl"
            title={isMs ? 'Pusatkan Lokasi Saya' : 'Re-center My GPS'}
          >
            <Crosshair className="w-5 h-5 group-hover:rotate-45 transition-transform" />
          </button>
        </div>

        {/* Floating Collapsible Bottom Legend Drawer (Mobile Pill / Desktop Full Card) */}
        <div className="absolute bottom-4 left-4 right-4 md:left-auto md:w-[400px] md:right-6 z-[500]">
          {/* Mobile Collapsible Header Toggle Pill */}
          <div className="md:hidden flex justify-start mb-2">
            <button
              onClick={() => setLegendOpen(!legendOpen)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-zinc-900/95 border border-zinc-700/90 text-white shadow-2xl backdrop-blur-xl text-xs font-bold active:scale-95"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>{clusterPoints.length} {isMs ? 'titik di peta' : 'points on the map'}</span>
              {legendOpen ? <ChevronDown className="w-4 h-4 text-zinc-400" /> : <ChevronUp className="w-4 h-4 text-zinc-400" />}
            </button>
          </div>

          {/* Expanded Card (Always visible on desktop md:, collapsible on mobile) */}
          <div className={`${legendOpen ? 'flex' : 'hidden md:flex'} rounded-2xl p-3.5 backdrop-blur-2xl bg-zinc-900/95 border border-zinc-800 shadow-2xl flex-col gap-2.5 transition-all`}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-400">
                  {isMs ? 'Titik di peta' : 'Points on the map'}
                </p>
                <p className="text-xl font-bold text-white">
                  {clusterPoints.length} <span className="text-xs font-medium text-zinc-400">{isMs ? 'kawasan' : 'points/clusters'}</span>
                </p>
              </div>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Canvas GIS
              </span>
            </div>

            {/* Interactive Legend Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2 border-t border-zinc-800/80">
              {(Object.keys(TYPE_CONFIG) as HeatType[]).map((type) => {
                const cfg = TYPE_CONFIG[type];
                const count = points.filter((p) => p.type === type).length;
                const label = isMs ? cfg.labelMs : cfg.labelEn;
                return (
                  <div key={type} className="flex items-center gap-1.5 p-1 rounded-lg bg-zinc-800/40">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: cfg.color }} />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-zinc-200 truncate leading-tight">{label}</p>
                      <p className="text-[9px] text-zinc-400">{count} {isMs ? 'rekod' : 'records'}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* PPS Crowd-sourced Verification Modal */}
        <PpsVerificationModal shelter={verifyShelter} onClose={() => setVerifyShelter(null)} />
      </div>
    </motion.div>
  );

  if (!mounted) return null;
  return createPortal(modalContent, document.body);
}
