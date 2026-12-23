/**
 * Global Pothole Detector Context & Background Accelerometer Pipeline (Pipeline 1)
 * 
 * Runs continuously at root layout level regardless of active tab or page navigation.
 * Captures vehicle motion spikes (impact magnitude, Z-drop, gyroscope rotation)
 * and saves each one as a report. The toast says whether it was really saved.
 */
'use client';

import { createContext, useContext, useEffect, useState, useCallback, useRef, ReactNode, RefObject } from 'react';
import { usePotholeDetector, type SensorAnomalyEvent } from '@/src/hooks/usePotholeDetector';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';
import { messageOf } from '@/src/lib/db/query';
import { sendReport } from '@/src/lib/db/reports';
import { createClient } from '@/src/lib/supabase/client';

export interface PotholeDetectorContextType {
  isDetecting: boolean;
  isActive: boolean;
  isCalibrating: boolean;
  calibrationProgress: number;
  currentSpeed: number;
  userLat: number;
  userLng: number;
  motionError: string | null;
  clearMotionError: () => void;
  potholeCount: number;
  detectionCount: number;
  lastAnomaly: SensorAnomalyEvent | null;
  lastDetection: SensorAnomalyEvent | null;
  startDetection: () => Promise<void>;
  startDriving: () => Promise<void>;
  stopDetection: () => void;
  stopDriving: () => void;
  // Set by AduanView to dashcam.captureFrame while the dashcam is on
  snapshotProviderRef: RefObject<(() => string | null) | null>;
}

const PotholeDetectorContext = createContext<PotholeDetectorContextType | null>(null);

export function PotholeDetectorProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { playAlertSound } = useTheme();
  const [supabase] = useState(() => createClient());
  const [toast, setToast] = useState<{ event: SensorAnomalyEvent; text: string } | null>(null);
  const snapshotProviderRef = useRef<(() => string | null) | null>(null);

  const handleAnomalyDetected = useCallback(async (event: SensorAnomalyEvent) => {
    const show = (text: string) => setToast({ event, text });
    try {
      playAlertSound('beep');
    } catch {}
    if (!user?.id) return show('Tidak disimpan: log masuk dahulu');

    show('Menyimpan...');
    // Dashcam frame (raw base64 JPEG), only while the dashcam is on
    const frame = snapshotProviderRef.current?.() ?? null;
    try {
      // The database groups it with nearby detections by itself
      await sendReport(supabase, {
        source: 'detector',
        category: 'jalan',
        lat: event.lat,
        lng: event.lng,
        title: `Lubang jalan dikesan telefon (${event.zDrop.toFixed(1)}g)`,
        photo: frame ? `data:image/jpeg;base64,${frame}` : null,
        ai_analysis: frame ? { has_photo: true } : null,
        detector_data: {
          z_drop_g: event.zDrop,
          speed_kmh: event.speedKmh,
          gyro_deg_s: event.gyroMaxRotation,
          duration_ms: event.waveformDurationMs,
          score_pct: event.confidenceScore,
        },
      });
      show(`Laporan disimpan (${event.speedKmh} km/j)`);
    } catch (e) {
      show(`Tidak disimpan. ${messageOf(e)}`);
    }
  }, [user, supabase, playAlertSound]);

  const detector = usePotholeDetector({
    enabled: true,
    onAnomalyDetected: handleAnomalyDetected,
  });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <PotholeDetectorContext.Provider
      value={{
        ...detector,
        snapshotProviderRef,
      }}
    >
      {children}
      {/* Background Pothole Sensor Alert Toast (Active across all tabs) */}
      {toast && (
        <div role="status" className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[9999] max-w-sm w-[90%] bg-zinc-950/95 backdrop-blur-xl border border-red-500/40 p-3.5 rounded-2xl shadow-2xl shadow-red-950/50 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-4 duration-300 pointer-events-auto">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-500/20 border border-red-500/30 flex items-center justify-center shrink-0">
              <span className="text-base">🚨</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase font-bold tracking-wider text-red-400">Sensor Lubang Jalan</span>
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-red-500/10 text-red-300 font-bold border border-red-500/20">
                  {toast.event.zDrop.toFixed(1)}g
                </span>
              </div>
              <p className="text-xs font-semibold text-zinc-100 truncate mt-0.5">
                {toast.text}
              </p>
            </div>
          </div>
          <button
            onClick={() => setToast(null)}
            className="text-zinc-400 hover:text-zinc-200 text-xs px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 shrink-0 font-bold active:scale-95 transition-transform"
          >
            Tutup
          </button>
        </div>
      )}
    </PotholeDetectorContext.Provider>
  );
}

export function usePotholeContext() {
  const context = useContext(PotholeDetectorContext);
  if (!context) {
    throw new Error('usePotholeContext must be used within a PotholeDetectorProvider');
  }
  return context;
}
