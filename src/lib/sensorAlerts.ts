/**
 * Decides which river sensor alert is due and sends it to Telegram.
 *
 * Readings arrive every 5 seconds and one send can take 10, so several servers may be here at once.
 * One sends at a time, and looks again when it is done, so nobody has to wait and nothing is missed.
 * scripts/alerts.model.mjs tries every order of these steps, and scripts/alerts.check.mjs runs them
 * for real. Change the steps here and the model together.
 */
import type { SensorRisk, SensorStatus } from '@/src/lib/db/flood';
import { run, type Db } from '@/src/lib/db/query';
import { sendSensorAlert, type AlertRisk } from '@/src/lib/telegram';

/** The same alert is not repeated within this time. */
export const ALERT_COOLDOWN_MS = 30 * 60_000;
/**
 * A send that failed, or whose server died, is tried again after this time. It must stay longer than
 * a send can take (10 s in telegram.ts), or two servers could send at once.
 */
export const SENDING_MS = 45_000;
/** A danger reading that no alert covered yet is still sent when it is at most this old. */
export const MISSED_DANGER_MS = 5 * 60_000;

/** When each alert was last accepted by Telegram, and until when somebody is sending one now. */
export type AlertState = Partial<Record<AlertRisk | 'sendingUntil', number>>;

/** The one alert to send now, or null. lastDangerAt: time of the newest reading at danger level. */
export function nextAlert(state: AlertState, newest: SensorRisk, lastDangerAt: number | null, now: number): AlertRisk | null {
    const quietUntil = (risk: AlertRisk) => (state[risk] ?? -Infinity) + ALERT_COOLDOWN_MS;
    if (now < (state.sendingUntil ?? 0)) return null;
    // Never later than now: a database clock that runs ahead must not make every alert look overdue
    const dangerAt = lastDangerAt === null ? -Infinity : Math.min(lastDangerAt, now);
    if (dangerAt >= Math.max(now - MISSED_DANGER_MS, quietUntil('danger'))) return 'danger';
    // Always sent, also right after a danger alert: water too close to the sensor reads as a fault
    if (newest === 'fault' && now >= quietUntil('fault')) return 'fault';
    // A milder message under a danger one would look as if the water is going down
    if (newest === 'warning' && now >= quietUntil('warning') && now >= quietUntil('danger')) return 'warning';
    return null;
}

/** Call after storing a reading, whatever it says: it also picks up what an earlier send left behind. */
export async function sendDueAlerts(db: Db, sensorId: string): Promise<void> {
    if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) return;
    // Two or three rounds are normal: one for each alert sent, or when another server was faster
    for (let round = 0; round < 10; round++) {
        const now = Date.now();
        // This order matters: state first, readings second. If an alert went out in between, claiming fails.
        const { last_alert_risk: saved }: { last_alert_risk: string | null } =
            await run(db.from('sensors').select('last_alert_risk').eq('id', sensorId).single());
        const state = parseState(saved);
        const sensor: SensorStatus = await run(db.from('sensor_status').select('*').eq('id', sensorId).single());
        // Not only the newest reading: a danger one may already have another behind it
        const danger: Partial<SensorStatus> | null = sensor.danger_level_m === null ? null : await run(db.from('sensor_readings')
            .select('distance_cm, level_m, rise_cm_hr, battery_pct, rssi_dbm, temperature_c, humidity_pct, pressure_hpa, received_at')
            .eq('sensor_id', sensorId).gte('level_m', sensor.danger_level_m)
            .order('received_at', { ascending: false }).limit(1).maybeSingle());

        const risk = nextAlert(state, sensor.risk, danger?.received_at ? Date.parse(danger.received_at) : null, now);
        if (!risk) return;
        const claim = JSON.stringify({ ...state, sendingUntil: now + SENDING_MS });
        if (!await replaceState(db, sensorId, saved, { last_alert_risk: claim })) continue;
        // The database was so slow that the claim could run out during the send: leave it to the next reading
        if (Date.now() - now > SENDING_MS / 2) return;
        if (!await sendSensorAlert(risk === 'danger' ? { ...sensor, ...danger } : sensor, risk)) return;
        const sentAt = Date.now();
        await replaceState(db, sensorId, claim, {
            last_alert_risk: JSON.stringify({ ...state, sendingUntil: undefined, [risk]: sentAt }),
            last_alert_at: new Date(sentAt).toISOString(),
        });
    }
}

// ponytail: the whole state is JSON in the text column last_alert_risk, because one column can be
// swapped in one step and it needs no database change. Make it a table once alerts need a history.
function parseState(saved: string | null): AlertState {
    try { return JSON.parse(saved ?? '{}') ?? {}; }
    catch { return {}; } // written by version 4.12.0: a repeated alert is better than none
}

/** False when somebody changed the state since `saved` was read. */
async function replaceState(db: Db, sensorId: string, saved: string | null, values: { last_alert_risk: string; last_alert_at?: string }) {
    const update = db.from('sensors').update(values).eq('id', sensorId);
    const rows = await run((saved === null ? update.is('last_alert_risk', null) : update.eq('last_alert_risk', saved)).select('id'));
    return rows.length > 0;
}
