/**
 * Sends river sensor alerts to a Telegram chat. Setup: make a bot with @BotFather, add it to the
 * group, then set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.
 */
import type { SensorStatus } from '@/src/lib/db/flood';
import { hoursToDanger, PROTOTYPE_NOTE } from '@/src/lib/flood';

export type AlertRisk = 'fault' | 'warning' | 'danger';
const TITLE: Record<AlertRisk, string> = { fault: 'SENSOR ROSAK', warning: 'AMARAN AWAL', danger: 'BAHAYA' };

export function alertText(sensor: SensorStatus, risk: AlertRisk): string {
    const isDemo = sensor.mode !== 'river';
    const eta = hoursToDanger(sensor.level_m, sensor.rise_cm_hr, sensor.danger_level_m);
    return [
        `[NADI] ${TITLE[risk]}`,
        isDemo && PROTOTYPE_NOTE,
        '',
        `Sensor: ${sensor.name}`,
        `Tempat: ${sensor.place}`,
        sensor.level_m !== null && `Paras air: ${Math.round(sensor.level_m * 100)} cm (dikira oleh sensor)`,
        sensor.rise_cm_hr && `Kadar naik: ${sensor.rise_cm_hr.toFixed(1)} cm/jam`,
        eta !== null && `Anggaran ${Math.max(1, Math.round(eta))} jam ke paras bahaya${isDemo ? ' demo' : ''}`,
        risk === 'fault' && 'Tiada bacaan paras air. Ini tidak bermaksud selamat.',
        `Diterima: ${new Date(sensor.received_at ?? Date.now()).toLocaleString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur' })}`,
        '',
        // Only the authorities may tell people to evacuate, so point to them instead
        'Ikut arahan JPS, APM atau polis. Bahaya nyawa: telefon 999.',
    ].filter(line => typeof line === 'string').join('\n');
}

/** False when Telegram is not set up or did not accept the message. */
export async function sendSensorAlert(sensor: SensorStatus, risk: AlertRisk): Promise<boolean> {
    const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat_id } = process.env;
    if (!token || !chat_id) return false;
    try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id, text: alertText(sensor, risk) }),
            signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) console.error('[telegram] refused:', res.status, await res.text());
        return res.ok;
    } catch (e) {
        // The address holds the bot token, so log only the kind of failure
        console.error('[telegram] no answer:', e instanceof Error ? e.name : 'unknown');
        return false;
    }
}
