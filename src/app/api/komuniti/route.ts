/**
 * Jobs and local shops. Frozen: kept working, no new features.
 * Goes through the secret key because these two tables have no public access rules yet.
 */
import { NextResponse } from 'next/server';
import { run } from '@/src/lib/db/query';
import { ApiError, limit, optionalText, readJson, requiredText, requireUser, route, serverDb } from '@/src/lib/server/api';

// The lowest pay shown as fair, in RM
const FAIR_WAGE = { hourly: 7.5, daily: 60, monthly: 1700 };
type WageType = keyof typeof FAIR_WAGE;

const JOB = 'id, title, employer, category, description, place, district, state, lat, lng, wage_myr, wage_type, apply_url, whatsapp, created_at';
const VENDOR = 'id, name, category, description, place, district, state, lat, lng, operating_hours, whatsapp, created_at';

interface Row { [column: string]: unknown; place: string; created_at: string }
const toJob = ({ place, wage_myr, wage_type, apply_url, created_at, ...r }: Row) => ({
    ...r, location: place, wageMYR: Number(wage_myr), wageType: wage_type, applyUrl: apply_url, postedAt: Date.parse(created_at),
    isFairWage: Number(wage_myr) >= FAIR_WAGE[wage_type as WageType],
});
const toVendor = ({ place, operating_hours, created_at, ...r }: Row) => ({
    ...r, location: place, operatingHours: operating_hours, postedAt: Date.parse(created_at),
});

export const GET = route(async () => {
    const db = serverDb();
    const [jobs, vendors] = await Promise.all([
        run(db.from('job_posts').select(JOB).eq('is_hidden', false).order('created_at', { ascending: false }).limit(200)),
        run(db.from('vendors').select(VENDOR).eq('is_hidden', false).order('created_at', { ascending: false }).limit(200)),
    ]);
    return NextResponse.json({ success: true, jobs: jobs.map(toJob), vendors: vendors.map(toVendor) });
});

/** About 100 m, because this position is public. Null when missing: 0,0 is a place in the sea. */
const roughly = (value: unknown, max: number) =>
    typeof value === 'number' && value !== 0 && Math.abs(value) <= max ? Number(value.toFixed(3)) : null;

function phone(value: unknown): string | null {
    const text = optionalText(value, 'Nombor WhatsApp', 20);
    if (text && !/^\+?[0-9][0-9 -]{6,18}$/.test(text)) throw new ApiError(400, 'Nombor WhatsApp tidak sah.');
    return text;
}

function webLink(value: unknown): string | null {
    const text = optionalText(value, 'Pautan permohonan', 500);
    if (text && !(URL.canParse(text) && /^https?:$/.test(new URL(text).protocol))) {
        throw new ApiError(400, 'Pautan permohonan mesti bermula dengan https://');
    }
    return text;
}

export const POST = route(async request => {
    const user = await requireUser(request);
    limit('komuniti', user.id, 5);
    const body = await readJson(request);
    const common = {
        user_id: user.id,
        category: requiredText(body.category, 'Kategori', 40),
        description: requiredText(body.description, 'Keterangan', 2000),
        place: requiredText(body.location, 'Lokasi', 120),
        lat: roughly(body.lat, 90),
        lng: roughly(body.lng, 180),
        whatsapp: phone(body.whatsapp),
    };

    if (body.itemType === 'job') {
        const wage = Number(body.wageMYR);
        if (!(wage > 0 && wage < 100_000)) throw new ApiError(400, 'Gaji mesti nombor lebih besar daripada 0.');
        if (!Object.hasOwn(FAIR_WAGE, String(body.wageType))) throw new ApiError(400, 'Jenis gaji tidak sah.');
        const job = await run(serverDb().from('job_posts').insert({
            ...common,
            title: requiredText(body.title, 'Jawatan', 120),
            employer: requiredText(body.employer, 'Majikan', 120),
            wage_myr: wage,
            wage_type: body.wageType,
            apply_url: webLink(body.applyUrl),
        }).select(JOB).single());
        return NextResponse.json({ success: true, job: toJob(job) });
    }
    if (body.itemType === 'vendor') {
        const vendor = await run(serverDb().from('vendors').insert({
            ...common,
            name: requiredText(body.name, 'Nama perniagaan', 120),
            operating_hours: optionalText(body.operatingHours, 'Waktu operasi', 60),
        }).select(VENDOR).single());
        return NextResponse.json({ success: true, vendor: toVendor(vendor) });
    }
    throw new ApiError(400, 'Jenis item tidak sah.');
});
