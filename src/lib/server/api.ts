/**
 * Shared by every API route: who is asking, how often, and honest errors.
 *
 * A route exists only when a secret key or an outside service is needed (sensor key, AI, weather,
 * account deletion, frozen jobs). Everything else goes to the database directly: src/lib/db.
 */
import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

/** Throw this inside a route to answer with that status and message. Anything else becomes a 500. */
export class ApiError extends Error {
    readonly status: number;
    readonly headers: Record<string, string>;
    constructor(status: number, message: string, headers: Record<string, string> = {}) {
        super(message);
        this.status = status;
        this.headers = headers;
    }
}

/** Wraps a route so that every failure has the same shape and none is hidden behind a 200. */
export function route(handler: (request: Request) => Promise<Response>) {
    return async (request: Request): Promise<Response> => {
        try {
            return await handler(request);
        } catch (e) {
            const known = e instanceof ApiError ? e : new ApiError(500, 'Pelayan bermasalah. Cuba lagi sebentar.');
            if (known !== e) console.error(`[${request.method} ${new URL(request.url).pathname}]`, e);
            return NextResponse.json({ success: false, error: known.message }, {
                status: known.status, headers: { 'Cache-Control': 'no-store', ...known.headers },
            });
        }
    };
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
    const body = await request.json().catch(() => null);
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new ApiError(400, 'Permintaan tidak sah.');
    return body;
}

/** A trimmed string, or an error when it is missing or too long. */
export function requiredText(value: unknown, label: string, max: number): string {
    const text = optionalText(value, label, max);
    if (!text) throw new ApiError(400, `${label} diperlukan.`);
    return text;
}
export function optionalText(value: unknown, label: string, max: number): string | null {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') throw new ApiError(400, `${label} tidak sah.`);
    const text = value.trim();
    if (text.length > max) throw new ApiError(400, `${label} terlalu panjang (maksimum ${max} aksara).`);
    return text || null;
}

/** lat and lng from the address. Never guessed: a wrong place would look like a right one. */
export function position(request: Request): { lat: number; lng: number } {
    const params = new URL(request.url).searchParams;
    const [lat, lng] = ['lat', 'lng'].map(k => params.get(k) ? Number(params.get(k)) : NaN);
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new ApiError(400, 'lat dan lng diperlukan.');
    return { lat, lng };
}

const project = () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set');
    return url;
};
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Reads what a visitor may read. */
export function publicDb(): SupabaseClient {
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!key) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set');
    return createClient(project(), key, noSession);
}

/**
 * The secret key skips row rules. Only three jobs need it: storing sensor readings, deleting an
 * account, and the frozen jobs and marketplace. The database refuses it on private tables.
 */
export function serverDb(): SupabaseClient {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
    return createClient(project(), key, noSession);
}

export async function requireUser(request: Request): Promise<User> {
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new ApiError(401, 'Sila log masuk dahulu.');
    const { data, error } = await publicDb().auth.getUser(token);
    if (error && !(error.status && error.status < 500)) throw new ApiError(503, 'Log masuk tidak dapat disemak sekarang. Cuba lagi sebentar.');
    if (error || !data.user) throw new ApiError(401, 'Sesi anda sudah tamat. Log masuk semula.');
    return data.user;
}

// Vercel sets both headers itself, so a client cannot fake them.
export const clientIp = (request: Request): string =>
    (request.headers.get('x-vercel-forwarded-for') ?? request.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();

const calls = new Map<string, number[]>();

/**
 * Allows `max` calls per `seconds` for one person or address, then answers 429.
 * ponytail: counted in this server's memory, so the real limit is higher when Vercel runs several
 * copies. Use a shared store if AI costs ever become a problem.
 */
export function limit(job: string, who: string, max: number, seconds = 60): void {
    const now = Date.now();
    const key = `${job}:${who}`;
    const recent = (calls.get(key) ?? []).filter(t => now - t < seconds * 1000);
    if (recent.length >= max) {
        const wait = Math.max(1, Math.ceil((recent[0] + seconds * 1000 - now) / 1000));
        throw new ApiError(429, `Terlalu banyak permintaan. Cuba lagi dalam ${wait} saat.`, { 'Retry-After': String(wait) });
    }
    calls.set(key, [...recent, now]);
    if (calls.size > 5000) for (const [k, times] of calls) if (now - times[times.length - 1] > 300_000) calls.delete(k);
}
