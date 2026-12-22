/**
 * Live river/BME280 sensor telemetry for the default node.
 * Polls /api/bencana/sensors while the tab is visible (paused when hidden),
 * optionally also listening to Supabase Realtime row updates.
 */
'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/src/lib/supabase/client';
import { DEFAULT_SENSOR_NODE } from '@/src/config/constants';
import { floodStatus, isReadingStale } from '@/src/lib/flood';

export interface SensorData {
    id: string | null;
    status: 'safe' | 'warning' | 'danger' | 'offline' | 'sensor_fault' | string;
    /** Metres. Null whenever there is no current reading: an old level must not look live. */
    water_level: number | null;
    battery_pct: number | null;
    rssi_dbm: number | null;
    temperature_c: number | null;
    humidity_pct: number | null;
    pressure_hpa: number | null;
    rise_rate_cm_hr: number;
    last_reading: string | null;
    is_online: boolean;
}

/** Raw sensor row as stored in nadi_bencana_sensors / returned by the API. */
interface SensorRow {
    id?: string | null;
    name?: string;
    status?: string | null;
    water_level?: number | null;
    battery_pct?: number | null;
    rssi_dbm?: number | null;
    temperature_c?: number | null;
    humidity_pct?: number | null;
    pressure_hpa?: number | null;
    rise_rate_cm_hr?: number | null;
    last_reading?: string | null;
    is_online?: boolean | null;
}

/** What every screen gets until a current reading arrives. No reading never means safe. */
const NO_READING: SensorData = {
    id: null, status: 'offline', water_level: null, battery_pct: null, rssi_dbm: null,
    temperature_c: null, humidity_pct: null, pressure_hpa: null,
    rise_rate_cm_hr: 0, last_reading: null, is_online: false,
};

function toSensorData(r: SensorRow, receivedAt: number, now: number): SensorData {
    const level = r.water_level ?? null;
    const online = level !== null && r.is_online !== false && r.status !== 'sensor_fault' && r.status !== 'offline'
        && !isReadingStale(r.last_reading, receivedAt, now);
    if (!online) {
        return {
            ...NO_READING,
            id: r.id ?? null,
            status: r.status === 'sensor_fault' ? 'sensor_fault' : 'offline',
            last_reading: r.last_reading ?? null,
        };
    }
    return {
        id: r.id ?? null,
        status: r.status || floodStatus(level),
        water_level: level,
        battery_pct: r.battery_pct ?? null,
        rssi_dbm: r.rssi_dbm ?? null,
        temperature_c: r.temperature_c ?? null,
        humidity_pct: r.humidity_pct ?? null,
        pressure_hpa: r.pressure_hpa ?? null,
        rise_rate_cm_hr: r.rise_rate_cm_hr ?? 0,
        last_reading: r.last_reading ?? null,
        is_online: true,
    };
}

export function useLiveSensor({ intervalMs = 5000, realtime = false }: { intervalMs?: number; realtime?: boolean } = {}): SensorData {
    const [latest, setLatest] = useState<{ row: SensorRow; receivedAt: number } | null>(null);
    // Moves on every poll, even a failed one, so a reading goes old on screen while the network is down
    const [now, setNow] = useState(0);

    useEffect(() => {
        let timer: ReturnType<typeof setInterval> | undefined;
        let inflight: AbortController | undefined;

        const receive = (row: SensorRow | null) => {
            const receivedAt = Date.now();
            setNow(receivedAt);
            setLatest(row && { row, receivedAt });
        };

        const fetchLatest = () => {
            setNow(Date.now());
            inflight?.abort();
            inflight = new AbortController();
            fetch(`/api/bencana/sensors?_t=${Date.now()}`, { cache: 'no-store', signal: inflight.signal })
                .then(res => res.json())
                .then((d: { success?: boolean; sensors?: SensorRow[] }) => {
                    if (!d.success || !Array.isArray(d.sensors)) return;
                    // Never fall back to another node: its level would be shown under this node's name
                    receive(d.sensors.find(s => s.name === DEFAULT_SENSOR_NODE) ?? null);
                })
                .catch(() => {}); // network blip or abort: the last reading stays until it is too old
        };

        const start = () => {
            fetchLatest();
            if (!timer) timer = setInterval(fetchLatest, intervalMs);
        };
        const stop = () => {
            clearInterval(timer);
            timer = undefined;
            inflight?.abort();
        };
        const onVisibility = () => (document.visibilityState === 'visible' ? start() : stop());

        if (document.visibilityState === 'visible') start();
        document.addEventListener('visibilitychange', onVisibility);

        const supabase = realtime ? createClient() : null;
        const channel = supabase?.channel('sensor_changes')
            .on('postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'nadi_bencana_sensors', filter: `name=eq.${DEFAULT_SENSOR_NODE}` },
                (payload) => { if (payload.new) receive(payload.new as SensorRow); })
            .subscribe();

        return () => {
            stop();
            document.removeEventListener('visibilitychange', onVisibility);
            if (supabase && channel) supabase.removeChannel(channel);
        };
    }, [intervalMs, realtime]);

    return latest ? toSensorData(latest.row, latest.receivedAt, now) : NO_READING;
}
