/**
 * Weather and the user's position, shared by every screen so they always agree.
 *
 * Until GPS answers, or when it is refused, the weather is Kota Bharu's and the label says so.
 * userLat and userLng then stay null, so nothing is measured from a place the user is not at.
 */
import { useSyncExternalStore } from 'react';

export interface WeatherData {
    temp: number;
    feelsLike: number;
    humidity: number;
    windSpeed: number;
    rainMm: number;
    /** From rain, humidity and air pressure only. Not a river level. */
    floodRisk: string;
    weatherCode?: number;
    condition?: string;
    /** Air quality is null when its own source failed */
    aqi: number | null;
    pm25: number | null;
    pm10: number | null;
}

interface Store {
    /** null = no data, shown as such */
    weather: WeatherData | null;
    isWeatherLoading: boolean;
    locationLabel: string;
    userLat: number | null;
    userLng: number | null;
}

const REFRESH_MS = 120_000;
// Cards cut long names short, so the warning comes first
const NO_GPS = { lat: 6.1254, lng: 102.2381, label: 'Tanpa GPS: Kota Bharu' };
const INITIAL: Store = { weather: null, isWeatherLoading: true, locationLabel: NO_GPS.label, userLat: null, userLng: null };

let store = INITIAL;
const listeners = new Set<() => void>();
const update = (change: Partial<Store>) => { store = { ...store, ...change }; listeners.forEach(fn => fn()); };

let lastTurn = 0; // an answer for the place before must not replace the one for the place now

async function refreshWeather() {
    const turn = ++lastTurn;
    const { lat, lng } = store.userLat !== null && store.userLng !== null ? { lat: store.userLat, lng: store.userLng } : NO_GPS;
    update({ isWeatherLoading: true });
    const res = await fetch(`/api/weather?lat=${lat.toFixed(2)}&lng=${lng.toFixed(2)}`).catch(() => null);
    const body = res?.ok ? await res.json().catch(() => null) : null;
    // Failed: show "no data", never the last or a made-up weather
    if (turn === lastTurn) update({ weather: body?.weather ?? null, isWeatherLoading: false });
}

/** The name of the area, or null when it is not known. */
export async function fetchPlaceName(lat: number, lng: number): Promise<string | null> {
    try {
        const res = await fetch(`/api/places?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}`, { signal: AbortSignal.timeout(5000) });
        return res.ok ? (await res.json()).location : null;
    } catch {
        return null;
    }
}

function onPosition({ coords: { latitude, longitude, accuracy } }: GeolocationPosition) {
    if (accuracy >= 5000) return; // too rough to say which shelter is near
    const { userLat, userLng } = store;
    if (userLat !== null && userLng !== null && Math.abs(latitude - userLat) < 0.0015 && Math.abs(longitude - userLng) < 0.0015) return;
    update({ userLat: latitude, userLng: longitude, locationLabel: 'Lokasi Semasa' });
    refreshWeather();
    fetchPlaceName(latitude, longitude).then(name => { if (name && store.userLat === latitude) update({ locationLabel: name }); });
}

let stop = () => {};
function start() {
    refreshWeather();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refreshWeather(); }, REFRESH_MS);
    const watch = navigator.geolocation?.watchPosition(onPosition, () => {}, { enableHighAccuracy: true, maximumAge: 15_000, timeout: 10_000 });
    return () => { clearInterval(timer); if (watch !== undefined) navigator.geolocation.clearWatch(watch); };
}

// GPS and polling run only while some screen needs them
function subscribe(listener: () => void) {
    listeners.add(listener);
    if (listeners.size === 1) stop = start();
    return () => { listeners.delete(listener); if (!listeners.size) stop(); };
}

export function useWeather() {
    return { ...useSyncExternalStore(subscribe, () => store, () => INITIAL), refreshWeather };
}
