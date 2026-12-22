/**
 * Telegram Alert Notification Service
 *
 * Dispatches flood alert messages to a configured Telegram chat or channel.
 *
 * Setup:
 * 1. Create a bot via @BotFather and copy the API token.
 * 2. Add the bot to your channel/group and send a test message.
 * 3. Fetch your chat_id via https://api.telegram.org/bot<TOKEN>/getUpdates.
 * 4. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to .env.local.
 */

import { hoursToDanger, PROTOTYPE_NOTE } from './flood';

const TELEGRAM_API = 'https://api.telegram.org/bot';

interface TelegramAlertData {
    sensorName: string;
    location: string;
    waterLevelM: number; // metres
    status: 'warning' | 'danger';
    riseRate?: number; // cm/hour
    batteryPct?: number | null;
    temperatureC?: number | null;
    rssiDbm?: number | null;
}

/**
 * Sends a flood alert message to the configured Telegram chat.
 * Returns false if credentials are not configured or if delivery fails.
 */
export async function sendTelegramAlert(data: TelegramAlertData): Promise<boolean> {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;

    if (!token || !chatId) {
        console.log('[Telegram] Skipped — TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set');
        return false;
    }

    const isDanger = data.status === 'danger';
    const icon = isDanger ? '' : '';
    const statusLabel = isDanger ? 'BAHAYA' : 'AMARAN AWAL';

    const eta = hoursToDanger(data.waterLevelM, data.riseRate ?? 0);
    const timeEstimate = eta !== null
        ? ` Anggaran ${Math.max(1, Math.round(eta))} jam ke paras bahaya demo`
        : null;

    // Formats alert message in Malay for local community readability
    const lines: string[] = [
        `${icon} [PROTOTAIP NADI] ${statusLabel}`,
        PROTOTYPE_NOTE,
        ``,
        ` ${data.sensorName}`,
        ` ${data.location}`,
        ` Paras air: ${Math.round(data.waterLevelM * 100)} cm`,
    ];

    if (data.riseRate !== undefined && data.riseRate !== 0) {
        lines.push(` Kadar naik: ${data.riseRate.toFixed(1)} cm/jam`);
    }

    if (data.batteryPct !== null && data.batteryPct !== undefined) {
        lines.push(` Bateri: ${data.batteryPct}%`);
    }

    if (data.temperatureC !== null && data.temperatureC !== undefined) {
        lines.push(` Suhu: ${data.temperatureC}°C`);
    }

    if (data.rssiDbm !== null && data.rssiDbm !== undefined) {
        lines.push(` Isyarat: ${data.rssiDbm} dBm`);
    }

    lines.push(``);

    if (timeEstimate) lines.push(timeEstimate);
    // Only the authorities may tell people to evacuate, so point to them instead
    lines.push(` Ikut arahan JPS, APM atau polis. Bahaya nyawa: telefon 999.`);

    lines.push(``, ` ${new Date().toLocaleString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur' })}`);

    const text = lines.join('\n');

    try {
        const res = await fetch(`${TELEGRAM_API}${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text,
                parse_mode: 'HTML',
            }),
        });

        if (!res.ok) {
            const errBody = await res.text();
            console.error('[Telegram] Failed to send:', res.status, errBody);
            return false;
        }

        console.log(`[Telegram] Alert sent: ${statusLabel} for ${data.sensorName}`);
        return true;
    } catch (err) {
        console.error('[Telegram] Network error:', err);
        return false;
    }
}
