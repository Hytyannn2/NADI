/**
 * Weather and air quality now, from Open-Meteo's model: GET /api/weather?lat=..&lng=..
 * Not a measurement, and not a river level. The rain level is worked out here from rain,
 * humidity and air pressure. No answer from Open-Meteo is a 502, never a normal-looking day.
 */
import { NextResponse } from 'next/server';
import { rainRateNowMmHr } from '@/src/lib/flood';
import { ApiError, position, route } from '@/src/lib/server/api';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const NEEDED = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'precipitation', 'weather_code', 'wind_speed_10m', 'surface_pressure'];

const ask = async (url: string, seconds: number, timeoutMs: number) => {
    const res = await fetch(url, { next: { revalidate: seconds }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    return res.json();
};

function conditionOf(code: number, rainMm: number): string {
    if (code >= 95) return 'Ribut Petir';
    if (code >= 80 || code === 65) return 'Hujan Lebat';
    if (code >= 61) return 'Hujan';
    if (code >= 51 || rainMm > 0) return 'Hujan Renyai';
    if (code === 3) return 'Mendung';
    if (code === 1 || code === 2) return 'Sebahagian Berawan';
    return 'Cerah';
}

// Malaysia's air pollutant index (IPU): [highest value, index there], joined by straight lines
const PM25_STEPS = [[0, 0], [12, 50], [75.5, 100], [150.4, 200], [250.4, 300], [350.4, 400], [500.4, 500]];
const PM10_STEPS = [[0, 0], [50, 50], [150, 100], [350, 200], [420, 300], [500, 400], [600, 500]];
function airIndex(value: number, steps: number[][]): number {
    const i = steps.findIndex(([top]) => value <= top);
    if (i === -1) return 500;
    if (i === 0) return 0;
    const [[from, low], [to, high]] = [steps[i - 1], steps[i]];
    return low + ((value - from) / (to - from)) * (high - low);
}

export const GET = route(async request => {
    const { lat, lng } = position(request);
    const at = `latitude=${lat}&longitude=${lng}&timezone=auto`;
    const [forecast, air] = await Promise.allSettled([
        ask(`${FORECAST}?${at}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,showers,weather_code,wind_speed_10m,surface_pressure&minutely_15=precipitation`, 30, 5000),
        ask(`${AIR}?${at}&current=pm10,pm2_5`, 60, 4000),
    ]);

    const now = forecast.status === 'fulfilled' ? forecast.value.current : null;
    // A missing value must fail the request, not turn into a normal-looking 30°C and low rain
    if (!now || NEEDED.some(key => typeof now[key] !== 'number')) {
        console.error('[weather]', forecast.status === 'rejected' ? forecast.reason : 'answer has missing values');
        throw new ApiError(502, 'Data cuaca tidak dapat dimuatkan.');
    }

    const slots = forecast.status === 'fulfilled' ? forecast.value.minutely_15 : undefined;
    const rainMm = Math.max(now.precipitation, now.rain || 0, now.showers || 0, rainRateNowMmHr(slots?.time, slots?.precipitation, now.time));
    const humidity = now.relative_humidity_2m;
    const score = rainMm * 4 + (humidity / 100) * 8 + Math.max(0, 1013 - now.surface_pressure) * 1.5;
    const floodRisk = rainMm >= 20 || (score >= 60 && rainMm >= 10) ? 'High'
        : rainMm >= 5 || (score >= 35 && rainMm >= 2) ? 'Moderate' : 'Low';

    const { pm2_5: pm25, pm10 } = (air.status === 'fulfilled' && air.value.current) || {};
    const hasAir = typeof pm25 === 'number' && typeof pm10 === 'number';

    return NextResponse.json({
        success: true,
        weather: {
            temp: Math.round(now.temperature_2m),
            feelsLike: Math.round(now.apparent_temperature),
            humidity,
            windSpeed: Math.round(now.wind_speed_10m),
            rainMm: Number(rainMm.toFixed(1)),
            condition: conditionOf(now.weather_code, rainMm),
            floodRisk,
            weatherCode: now.weather_code,
            aqi: hasAir ? Math.round(Math.max(airIndex(pm25, PM25_STEPS), airIndex(pm10, PM10_STEPS))) : null,
            pm25: hasAir ? Number(pm25.toFixed(1)) : null,
            pm10: hasAir ? Number(pm10.toFixed(1)) : null,
        },
    }, { headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' } });
});
