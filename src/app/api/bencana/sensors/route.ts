/**
 * Receives river sensor readings from the hardware. Screens read them straight from the database
 * (src/lib/db/flood.ts); the risk level is worked out there too, in the view sensor_status.
 *
 * POST, header X-NODE-KEY. Body: name, water_level (metres above the reference point) or
 * status "sensor_fault", and optionally distance_cm, rise_rate_cm_hr, battery_pct, rssi_dbm,
 * temperature_c, humidity_pct, pressure_hpa.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, after } from 'next/server';
import type { SensorStatus } from '@/src/lib/db/flood';
import { run } from '@/src/lib/db/query';
import { ApiError, clientIp, limit, readJson, requiredText, route, serverDb } from '@/src/lib/server/api';
import { sendSensorAlert, type AlertRisk } from '@/src/lib/telegram';

// The same alert is not repeated within this time. A worse one always goes out.
const ALERT_COOLDOWN_MS = 30 * 60 * 1000;
const LESS_SERIOUS: Record<AlertRisk, AlertRisk[]> = { fault: [], warning: ['fault'], danger: ['fault', 'warning'] };

// [payload field, column, lowest, highest]
const OPTIONAL_FIELDS = [
    ['distance_cm', 'distance_cm', 0, 2000],
    ['rise_rate_cm_hr', 'rise_cm_hr', -10000, 10000],
    ['battery_pct', 'battery_pct', 0, 100],
    ['rssi_dbm', 'rssi_dbm', -140, 0],
    ['temperature_c', 'temperature_c', -50, 80],
    ['humidity_pct', 'humidity_pct', 0, 100],
    ['pressure_hpa', 'pressure_hpa', 800, 1200],
] as const;

const inRange = (value: unknown, min: number, max: number): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const sameSecret = (a: string, b: string) =>
    timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export const POST = route(async request => {
    const expected = process.env.SENSOR_NODE_KEY;
    if (!expected) {
        console.error('[sensors] SENSOR_NODE_KEY is not set, so every reading is refused');
        throw new ApiError(503, 'SENSOR_NODE_KEY is not configured on the server.');
    }
    const given = request.headers.get('x-node-key');
    if (!given || !sameSecret(given, expected)) {
        limit('sensor-bad-key', clientIp(request), 15);
        throw new ApiError(401, 'Valid X-NODE-KEY required.');
    }

    const body = await readJson(request);
    const name = requiredText(body.name, 'name', 80);
    limit('sensor', name, 120);

    const isFault = body.status === 'sensor_fault';
    if (!isFault && !inRange(body.water_level, 0, 50)) {
        throw new ApiError(400, 'water_level (metres, 0 to 50) or status "sensor_fault" is required.');
    }
    const extra: Record<string, number> = {};
    const ignored: string[] = [];
    for (const [field, column, min, max] of OPTIONAL_FIELDS) {
        if (body[field] === undefined || body[field] === null) continue;
        if (inRange(body[field], min, max)) extra[column] = body[field];
        else ignored.push(field);
    }

    const db = serverDb();
    const sensor = await run(db.from('sensors').select('id').eq('name', name).eq('is_active', true).maybeSingle());
    if (!sensor) throw new ApiError(404, `Sensor "${name}" is not registered. A flood officer must add it first.`);

    await run(db.from('sensor_readings').insert({
        ...extra, sensor_id: sensor.id, is_fault: isFault, level_m: isFault ? null : body.water_level,
    }));
    const now: SensorStatus = await run(db.from('sensor_status').select('*').eq('id', sensor.id).single());

    // Runs after the answer; Vercel keeps the function alive for it
    if (now.risk === 'fault' || now.risk === 'warning' || now.risk === 'danger') {
        const risk = now.risk;
        after(() => alertOnce(now, risk).catch(e => console.error('[sensors] alert failed:', e)));
    }
    return NextResponse.json({ success: true, risk: now.risk, ...(ignored.length && { ignored }) });
});

async function alertOnce(sensor: SensorStatus, risk: AlertRisk) {
    if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) return;
    const db = serverDb();
    // Claim the alert in one update, so two servers cannot both send it
    const allowed = [
        'last_alert_at.is.null',
        `last_alert_at.lt.${new Date(Date.now() - ALERT_COOLDOWN_MS).toISOString()}`,
        ...LESS_SERIOUS[risk].map(r => `last_alert_risk.eq.${r}`),
    ];
    const claimed = await run(db.from('sensors')
        .update({ last_alert_at: new Date().toISOString(), last_alert_risk: risk })
        .eq('id', sensor.id).or(allowed.join(',')).select('id'));
    if (!claimed.length) return;
    // Not delivered: give the claim back, so the next reading tries again
    if (!await sendSensorAlert(sensor, risk)) await run(db.from('sensors').update({ last_alert_at: null }).eq('id', sensor.id));
}
