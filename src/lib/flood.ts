/**
 * Flood wording and small calculations.
 *
 * The risk level itself comes from the database (view sensor_status), which compares a reading
 * with the levels of that one site. Levels are always metres, rise is always cm per hour.
 */
import type { SensorRisk } from '@/src/lib/db/flood';

/**
 * Longest time a reading is shown as current.
 * ponytail: same as the default stale_after_seconds in the database. When a real river node sleeps
 * longer than this between readings, add that column to sensor_status and use it here.
 */
export const SENSOR_STALE_MS = 60_000;

// Shown wherever a NADI sensor reading or alert appears
export const PROTOTYPE_NOTE = 'Sensor prototaip, paras demo. Bukan amaran rasmi.';

// Words shown for each risk. A low level is "BIASA", never "SELAMAT": one prototype
// reading can't tell a resident they are safe. No reading always says so.
export const SENSOR_RISK_TEXT: Record<SensorRisk, string> = {
    normal: 'BIASA',
    warning: 'AMARAN',
    danger: 'BAHAYA',
    not_rated: 'BELUM DINILAI',
    no_data: 'TIADA DATA',
    stale: 'TIADA DATA',
    fault: 'SENSOR ROSAK',
};

// True when a reading can't be trusted as current. answeredAt (when this device got it) covers a
// phone clock that runs behind the server, where the reading's own time alone would look fresh for too long.
export function isReadingStale(readingTime: string | null | undefined, answeredAt: number, now: number): boolean {
    const takenAt = readingTime ? Date.parse(readingTime) : NaN;
    return !(now - takenAt <= SENSOR_STALE_MS) || now - answeredAt > SENSOR_STALE_MS;
}

// Open-Meteo's minutely_15 list runs days into the future, so take the slot for "now", not the last one.
// Returns mm/hour; 0 when there is no slot for now (the caller also has the current rainfall value).
export function rainRateNowMmHr(times: string[] | undefined, mm: (number | null)[] | undefined, now: string): number {
    return (mm?.[times?.indexOf(now) ?? -1] ?? 0) * 4;
}

// Hours until the danger level at the current rise rate; null if unknown, not rising, already there, or > 48 h away.
export function hoursToDanger(levelM: number | null, riseCmHr: number | null, dangerM: number | null): number | null {
    if (levelM === null || riseCmHr === null || dangerM === null) return null;
    if (!(riseCmHr > 0) || levelM >= dangerM) return null;
    const hours = ((dangerM - levelM) * 100) / riseCmHr;
    return hours < 48 ? hours : null;
}
