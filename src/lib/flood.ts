/**
 * Flood Thresholds — single source of truth
 *
 * Water level is always metres (`water_level` column), rise rate is always cm/hour
 * (`rise_rate_cm_hr` column). Used by the sensor API, Telegram alerts and the UI.
 *
 * Calibration knob: these must match WARNING_THRESHOLD_M / DANGER_THRESHOLD_M in
 * firmware/NADI_ESP32_Sonar/NADI_ESP32_Sonar.ino. They are the stage-demo values for
 * the 200 cm sonar rig; set them per site before a real river deployment.
 */

export const FLOOD_WARNING_M = 1.0;
export const FLOOD_DANGER_M = 1.6;

// A sensor silent for this long is shown as offline (firmware pings every 3 s).
export const SENSOR_STALE_MS = 60_000;

export type FloodStatus = 'safe' | 'warning' | 'danger';

// Shown wherever a NADI sensor reading or alert appears
export const PROTOTYPE_NOTE = 'Sensor prototaip, paras demo. Bukan amaran rasmi.';

// Words shown for each sensor status. A low level is "BIASA", never "SELAMAT": one prototype
// reading can't tell a resident they are safe. No reading always says so.
export const SENSOR_STATUS_TEXT: Record<string, string> = {
    safe: 'BIASA',
    warning: 'AMARAN',
    danger: 'BAHAYA',
    offline: 'TIADA DATA',
    sensor_fault: 'SENSOR ROSAK',
};

// True when a reading can't be trusted as current. receivedAt (when this device got it) covers a
// phone clock that runs behind the server, where last_reading alone would look fresh for too long.
export function isReadingStale(lastReading: string | null | undefined, receivedAt: number, now: number): boolean {
    const takenAt = lastReading ? Date.parse(lastReading) : NaN;
    return !(now - takenAt <= SENSOR_STALE_MS) || now - receivedAt > SENSOR_STALE_MS;
}

export function floodStatus(levelM: number): FloodStatus {
    if (levelM >= FLOOD_DANGER_M) return 'danger';
    if (levelM >= FLOOD_WARNING_M) return 'warning';
    return 'safe';
}

// Open-Meteo's minutely_15 list runs days into the future, so take the slot for "now", not the last one.
// Returns mm/hour; 0 when there is no slot for now (the caller also has the current rainfall value).
export function rainRateNowMmHr(times: string[] | undefined, mm: (number | null)[] | undefined, now: string): number {
    return (mm?.[times?.indexOf(now) ?? -1] ?? 0) * 4;
}

// Hours until the danger level at the current rise rate; null if not rising, already there, or > 48 h away.
export function hoursToDanger(levelM: number, riseCmHr: number): number | null {
    if (!(riseCmHr > 0) || levelM >= FLOOD_DANGER_M) return null;
    const hours = ((FLOOD_DANGER_M - levelM) * 100) / riseCmHr;
    return hours < 48 ? hours : null;
}
