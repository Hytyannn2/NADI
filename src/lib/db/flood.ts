/**
 * Flood information: river sensors, shelters, risk areas and notices. Anyone may read all of it.
 */
import { run, type Db } from '@/src/lib/db/query';

/** Decided by the database (view sensor_status). "normal" never means safe. */
export type SensorRisk = 'no_data' | 'stale' | 'fault' | 'not_rated' | 'normal' | 'warning' | 'danger';

export interface SensorStatus {
    id: string;
    name: string;
    mode: 'lab' | 'demo' | 'river';
    river: string | null;
    place: string;
    district: string | null;
    lat: number | null;
    lng: number | null;
    reference_point: string | null;
    warning_level_m: number | null;
    danger_level_m: number | null;
    levels_source: string | null;
    distance_cm: number | null;
    /** Height above the site's reference point, in metres. */
    level_m: number | null;
    rise_cm_hr: number | null;
    battery_pct: number | null;
    rssi_dbm: number | null;
    temperature_c: number | null;
    humidity_pct: number | null;
    pressure_hpa: number | null;
    received_at: string | null;
    risk: SensorRisk;
}

/** Asked every few seconds, so it fails at once instead of retrying. */
export const listSensors = (db: Db): Promise<SensorStatus[]> =>
    run(db.from('sensor_status').select('*').order('name').retry(false).abortSignal(AbortSignal.timeout(10_000)));

/** Good readings since that time, oldest first. */
export const sensorHistory = (db: Db, sensorId: string, since: Date): Promise<{ level_m: number; received_at: string }[]> =>
    run(db.from('sensor_readings').select('level_m, received_at')
        .eq('sensor_id', sensorId).eq('is_fault', false).gte('received_at', since.toISOString())
        .order('received_at', { ascending: false }).limit(1000)
        .then(({ data, error }) => ({ data: (data ?? []).reverse(), error })));

export interface Shelter {
    id: string;
    name: string;
    district: string;
    kind: string;
    lat: number;
    lng: number;
    /** False: the pin only shows the sub-district, not the building. */
    is_exact: boolean;
    near_place: string | null;
}

export async function listShelters(db: Db): Promise<Shelter[]> {
    const all: Shelter[] = [];
    // Supabase cuts a list at 1,000 rows without saying so
    for (let from = 0; ; from += 1000) {
        const page: Shelter[] = await run(db.from('shelters')
            .select('id, name, district, kind, lat, lng, is_exact, near_place')
            .eq('is_active', true).order('district').order('name').range(from, from + 999));
        all.push(...page);
        if (page.length < 1000) return all;
    }
}

/** An officer decides before the pin moves. */
export const suggestShelterPin = (db: Db, pin: { shelter_id: string; lat: number; lng: number; notes: string | null }) =>
    run(db.from('shelter_corrections').insert(pin));

export interface FloodZone {
    id: string;
    district: string;
    area: string;
    river: string | null;
    risk: 'critical' | 'high' | 'moderate' | 'low';
    note: string | null;
    source_name: string;
    source_url: string | null;
    source_date: string;
}

export const listFloodZones = (db: Db): Promise<FloodZone[]> =>
    run(db.from('flood_zones')
        .select('id, district, area, river, risk, note, source_name, source_url, source_date')
        .order('district').order('area'));

export interface Notice {
    id: string;
    kind: 'flood' | 'info' | 'maintenance';
    title: string;
    body: string;
    district: string | null;
    source_name: string;
    source_url: string | null;
    starts_at: string;
}

/** Notices that apply now. */
export function listNotices(db: Db): Promise<Notice[]> {
    const now = new Date().toISOString();
    return run(db.from('notices')
        .select('id, kind, title, body, district, source_name, source_url, starts_at')
        .lte('starts_at', now).or(`ends_at.is.null,ends_at.gt.${now}`)
        .order('starts_at', { ascending: false }).limit(20));
}
