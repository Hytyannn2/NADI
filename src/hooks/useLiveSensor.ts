/**
 * The latest reading of each river sensor, kept fresh while the tab is visible.
 * Asks the database every few seconds, and at once when Realtime says a reading arrived.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_SENSOR_NODE } from '@/src/config/constants';
import { listSensors, type SensorStatus } from '@/src/lib/db/flood';
import { isReadingStale } from '@/src/lib/flood';
import { createClient } from '@/src/lib/supabase/client';

export type LiveSensor = Omit<SensorStatus, 'id'> & {
    id: string | null;
    /** False: level and the other measurements are null, so an old number can never look live. */
    is_current: boolean;
};

const NO_MEASUREMENT = {
    distance_cm: null, level_m: null, rise_cm_hr: null, battery_pct: null, rssi_dbm: null,
    temperature_c: null, humidity_pct: null, pressure_hpa: null, is_current: false,
};
/** What every screen gets until a current reading arrives. No reading never means safe. */
const NOTHING_YET: LiveSensor = {
    ...NO_MEASUREMENT, id: null, name: DEFAULT_SENSOR_NODE, mode: 'demo', river: null, place: '', district: null,
    lat: null, lng: null, reference_point: null, warning_level_m: null, danger_level_m: null,
    levels_source: null, received_at: null, risk: 'no_data',
};

export function toLiveSensor(row: SensorStatus, answeredAt: number, now: number): LiveSensor {
    const hasReading = row.risk !== 'no_data' && row.risk !== 'fault' && row.risk !== 'stale';
    if (hasReading && !isReadingStale(row.received_at, answeredAt, now)) return { ...row, is_current: true };
    // An old fault stays a fault; an old good reading becomes "no data"
    return { ...row, ...NO_MEASUREMENT, risk: hasReading ? 'stale' : row.risk };
}

interface Options { intervalMs?: number; realtime?: boolean }

export function useLiveSensors({ intervalMs = 5000, realtime = false }: Options = {}): LiveSensor[] {
    const [latest, setLatest] = useState<{ rows: SensorStatus[]; answeredAt: number }>({ rows: [], answeredAt: 0 });
    // Moves on every poll, even a failed one, so a reading goes old on screen while the network is down
    const [now, setNow] = useState(0);

    useEffect(() => {
        const db = createClient();
        let isMounted = true;
        let timer: ReturnType<typeof setInterval> | undefined;
        let asked = 0, shown = 0; // on a slow line answers can arrive in the wrong order

        const refresh = async () => {
            const turn = ++asked;
            setNow(Date.now());
            try {
                const rows = await listSensors(db);
                if (!isMounted || turn < shown) return;
                shown = turn;
                const answeredAt = Date.now();
                setNow(answeredAt);
                setLatest({ rows, answeredAt });
            } catch {
                // Logged by run(). The last reading stays until it is too old.
            }
        };
        const onVisibility = () => {
            clearInterval(timer);
            if (document.visibilityState !== 'visible') return;
            refresh();
            timer = setInterval(refresh, intervalMs);
        };
        onVisibility();
        document.addEventListener('visibilitychange', onVisibility);

        const channel = realtime
            ? db.channel('sensor_readings_live')
                .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sensor_readings' }, refresh)
                .subscribe()
            : null;

        return () => {
            isMounted = false;
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisibility);
            if (channel) db.removeChannel(channel);
        };
    }, [intervalMs, realtime]);

    return useMemo(() => latest.rows.map(row => toLiveSensor(row, latest.answeredAt, now)), [latest, now]);
}

/** The one sensor that the flood screen shows. */
export const useLiveSensor = (options?: Options): LiveSensor =>
    useLiveSensors(options).find(s => s.name === DEFAULT_SENSOR_NODE) ?? NOTHING_YET;
