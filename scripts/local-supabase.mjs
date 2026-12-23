/**
 * A local stand-in for the Supabase project, so NADI can be tested without touching a real one.
 *
 * The database is real: Postgres with every rule in supabase/v2. Only the HTTP part is stood in
 * for, and only the pieces NADI uses (filters, order, limit, functions, "who am I").
 * Not covered: sign-in itself, Realtime, storage. Tokens are not checked, so never expose this port.
 *
 *   node scripts/local-supabase.mjs    starts it and the app on http://localhost:3100
 *
 * On that page, /__sign-in?as=1 to 6 on port 54399 returns the cookie for a person:
 * 1 Ali, 2 Siti, 3 Abu (members), 4 flood officer, 5 complaints officer, 6 super admin.
 */
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { actAs, openDb, personId } from '../supabase/v2/local-db.mjs';

export const PEOPLE = [
    { id: personId(1), name: 'Ali Ujian', role: null },
    { id: personId(2), name: 'Siti Ujian', role: null },
    { id: personId(3), name: 'Abu Ujian', role: null },
    { id: personId(4), name: 'Pegawai Banjir', role: 'bencana_officer' },
    { id: personId(5), name: 'Pegawai Aduan', role: 'infra_officer' },
    { id: personId(6), name: 'Super Admin', role: 'super_admin' },
];
export const PUBLIC_KEY = 'local-publishable';
export const SERVER_KEY = 'local-secret';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
export const tokenFor = userId => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    sub: userId, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 86400,
})}.local`;

const userJson = p => ({
    id: p.id, aud: 'authenticated', role: 'authenticated', email: `${p.id.slice(-1)}@contoh.test`,
    user_metadata: { full_name: p.name }, app_metadata: p.role ? { role: p.role } : {},
    identities: [], created_at: '2026-01-01T00:00:00Z',
});

// ---- The small part of PostgREST that supabase-js talks to ----

const q = name => `"${name.replace(/"/g, '""')}"`;
const lit = v => `'${String(v).replace(/'/g, "''")}'`;
const columns = select => {
    if (!select || select === '*') return '*';
    if (/[():]/.test(select)) throw new Error(`local-supabase: embedded select is not supported: ${select}`);
    return select.split(',').map(q).join(', ');
};
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };

function condition(column, expression) {
    const [, not, op, value] = expression.match(/^(not\.)?([a-z]+)\.(.*)$/s) ?? [];
    let sql;
    if (OPS[op]) sql = `${q(column)} ${OPS[op]} ${lit(value)}`;
    else if (op === 'is' && ['null', 'true', 'false'].includes(value)) sql = `${q(column)} is ${value}`;
    else if (op === 'in') sql = `${q(column)} in (${splitList(value.slice(1, -1)).map(lit).join(', ')})`;
    else throw new Error(`local-supabase: filter is not supported: ${column}=${expression}`);
    return not ? `not (${sql})` : sql;
}
const splitList = text => (text.match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? []).map(v => v.replace(/^"|"$/g, '').replace(/\\(.)/g, '$1'));

function where(params) {
    const parts = [];
    for (const [key, value] of params) {
        if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue;
        if (key === 'or') {
            const inner = value.slice(1, -1).match(/[^,(]+(?:\([^)]*\))?/g) ?? [];
            parts.push(`(${inner.map(p => condition(p.slice(0, p.indexOf('.')), p.slice(p.indexOf('.') + 1))).join(' or ')})`);
        } else parts.push(condition(key, value));
    }
    return parts.length ? ` where ${parts.join(' and ')}` : '';
}
function tail(params) {
    const order = params.get('order')?.split(',').map(o => {
        const [column, ...flags] = o.split('.');
        return q(column) + (flags.includes('desc') ? ' desc' : '') + (flags.includes('nullsfirst') ? ' nulls first' : flags.includes('nullslast') ? ' nulls last' : '');
    });
    return (order ? ` order by ${order.join(', ')}` : '')
        // Supabase never returns more than 1,000 rows at a time
        + ` limit ${Math.min(Number(params.get('limit') ?? 1000), 1000)} offset ${Number(params.get('offset') ?? 0)}`;
}

function toSql(method, path, params, body, prefer) {
    const returning = prefer.includes('return=representation') ? columns(params.get('select')) : null;
    const wrap = sql => returning
        ? `with r as (${sql} returning ${returning}) select coalesce(json_agg(r), '[]')::text as body from r`
        : sql;

    if (path.startsWith('rpc/')) {
        const args = Object.entries(body ?? {}).map(([k, v]) => `${q(k)} => ${v === null ? 'null' : lit(v)}`).join(', ');
        return { rpc: `select ${columns(params.get('select'))} from public.${q(path.slice(4))}(${args}) as t${where(params)}${tail(params)}`, name: path.slice(4) };
    }
    const table = `public.${q(path)}`;
    if (method === 'GET') return { read: `select ${columns(params.get('select'))} from ${table}${where(params)}${tail(params)}` };
    if (method === 'DELETE') return { write: wrap(`delete from ${table}${where(params)}`) };
    const rows = Array.isArray(body) ? body : [body];
    const names = [...new Set(rows.flatMap(Object.keys))];
    const source = `json_populate_recordset(null::${table}, ${lit(JSON.stringify(rows))}::json)`;
    if (method === 'POST') return { write: wrap(`insert into ${table} (${names.map(q).join(', ')}) select ${names.map(q).join(', ')} from ${source}`) };
    if (method === 'PATCH') return { write: wrap(`update ${table} set ${names.map(n => `${q(n)} = (select ${q(n)} from ${source})`).join(', ')}${where(params)}`) };
    throw new Error(`local-supabase: ${method} is not supported`);
}

export async function startSupabase(port = 54399) {
    const db = await openDb();
    for (const p of PEOPLE) {
        await db.query('insert into auth.users (id, raw_app_meta_data) values ($1, $2)', [p.id, p.role ? { role: p.role } : {}]);
    }

    async function rest(req, url, body) {
        const token = (req.headers.authorization ?? '').replace('Bearer ', '');
        const claims = token.split('.').length === 3 ? JSON.parse(Buffer.from(token.split('.')[1], 'base64url')) : null;
        const role = claims?.sub ? 'authenticated' : token === SERVER_KEY ? 'service_role' : 'anon';
        const prefer = req.headers.prefer ?? '';
        const plan = toSql(req.method, url.pathname.replace('/rest/v1/', ''), url.searchParams, body, prefer);
        try {
            const text = await actAs(db, role, claims?.sub, async tx => {
                if (plan.write) return (await tx.query(plan.write)).rows?.[0]?.body ?? null;
                if (plan.read) return (await tx.query(`select coalesce(json_agg(t), '[]')::text as body from (${plan.read}) t`)).rows[0].body;
                const kind = (await tx.query(`select proretset as many, prorettype = 'void'::regtype as nothing from pg_proc where proname = ${lit(plan.name)} and pronamespace = 'public'::regnamespace`)).rows[0];
                if (!kind) throw Object.assign(new Error(`Could not find the function public.${plan.name}`), { code: 'PGRST202' });
                const out = (await tx.query(`select coalesce(json_agg(t), '[]')::text as body from (${plan.rpc}) t`)).rows[0].body;
                return kind.nothing ? null : kind.many ? out : JSON.stringify(JSON.parse(out)[0]);
            });
            if (text === null) return [204, null];
            if ((req.headers.accept ?? '').includes('vnd.pgrst.object') && text.startsWith('[')) {
                const list = JSON.parse(text);
                if (list.length !== 1) return [406, { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${list.length} rows`, hint: null }];
                return [200, list[0]];
            }
            return [200, JSON.parse(text)];
        } catch (e) {
            const status = e.code === '42501' ? (role === 'anon' ? 401 : 403) : e.code === '23505' ? 409 : e.code === 'PGRST202' ? 404 : 400;
            return [status, { code: e.code ?? 'XX000', message: e.message, details: e.detail ?? null, hint: e.hint ?? null }];
        }
    }

    let isDown = false; // /__down?on=1 makes every call fail, to see what the screens say
    const server = http.createServer(async (req, res) => {
        let raw = ''; for await (const c of req) raw += c;
        const url = new URL(req.url, 'http://x');
        const send = (status, data) => {
            res.writeHead(status, {
                'content-type': 'application/json', 'access-control-allow-origin': '*',
                'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*',
            });
            res.end(data === null ? undefined : JSON.stringify(data));
        };
        try {
            if (req.method === 'OPTIONS') return send(200, {});
            if (url.pathname === '/__down') { isDown = url.searchParams.get('on') === '1'; return send(200, { isDown }); }
            if (url.pathname === '/__sql') { const r = await db.query(raw); return send(200, r.rows); }
            if (url.pathname === '/__sign-in') {
                const p = PEOPLE[Number(url.searchParams.get('as') ?? 1) - 1];
                const exp = Math.floor(Date.now() / 1000) + 86400;
                return send(200, { cookie: `sb-localhost-auth-token=base64-${b64({ access_token: tokenFor(p.id), refresh_token: 'local', expires_in: 86400, expires_at: exp, token_type: 'bearer', user: userJson(p) })}; path=/; max-age=86400` });
            }
            if (isDown) return send(500, { message: 'local-supabase is switched off' });
            if (url.pathname === '/auth/v1/user') {
                const token = (req.headers.authorization ?? '').replace('Bearer ', '');
                const sub = token.split('.').length === 3 ? JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub : null;
                const { rows } = await db.query('select 1 from auth.users where id::text = $1', [sub]);
                const person = rows.length && PEOPLE.find(p => p.id === sub);
                return person ? send(200, userJson(person)) : send(401, { code: 'bad_jwt', message: 'invalid JWT' });
            }
            if (url.pathname.startsWith('/auth/v1/admin/users/') && req.method === 'DELETE') {
                if (req.headers.apikey !== SERVER_KEY) return send(403, { message: 'not_admin' });
                await db.query('delete from auth.users where id = $1', [url.pathname.split('/').pop()]);
                return send(200, {});
            }
            if (url.pathname.startsWith('/rest/v1/')) return send(...await rest(req, url, raw ? JSON.parse(raw) : null));
            send(404, { message: `local-supabase has no ${url.pathname}` });
        } catch (e) {
            console.error(e.message);
            send(500, { message: e.message });
        }
    });
    await new Promise(done => server.listen(port, '127.0.0.1', done));
    return { db, url: `http://localhost:${port}`, close: () => { server.closeAllConnections(); server.close(); return db.close(); } };
}

/** The app on a port of its own, connected to the stand-in. AI and Telegram get no key, so nothing leaves the machine. */
export function startApp(supabaseUrl, port = 3100, extraEnv = {}) {
    return spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(port)], {
        stdio: 'inherit',
        env: {
            ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabaseUrl, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLIC_KEY,
            SUPABASE_SERVICE_ROLE_KEY: SERVER_KEY, SENSOR_NODE_KEY: 'local-node-key', GROQ_API_KEY: '',
            TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', NEXT_PUBLIC_TURNSTILE_SITE_KEY: '', NEXT_TELEMETRY_DISABLED: '1', ...extraEnv,
        },
    });
}

/** Next starts helpers of its own; on Windows they outlive a plain kill(). */
export const stopApp = app => process.platform === 'win32'
    ? spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f']) : app.kill();

export const demoSensorSql = readFileSync(new URL('../supabase/v2/setup/demo_sensor.sql', import.meta.url), 'utf8');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const { db, url } = await startSupabase();
    await db.exec(demoSensorSql);
    const app = startApp(url);
    app.on('exit', code => process.exit(code ?? 0));
}
