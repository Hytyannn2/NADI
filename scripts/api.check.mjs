/**
 * Calls the real API routes and the public status page, on the v2 database with all its rules.
 * No AI or Telegram key is given, and weather and place names are only asked with a missing
 * position, so nothing leaves this machine. Run: node scripts/api.check.mjs (about a minute)
 */
import assert from 'node:assert/strict';
import { actAs } from '../supabase/v2/local-db.mjs';
import { demoSensorSql, PEOPLE, startApp, startSupabase, stopApp, tokenFor } from './local-supabase.mjs';

const { db, url, close } = await startSupabase(54397);
await db.exec(demoSensorSql);
const base = 'http://localhost:3101';
const app = startApp(url, 3101);

const NODE = { 'x-node-key': 'local-node-key' };
const [ali, siti] = PEOPLE;
const as = person => ({ authorization: `Bearer ${tokenFor(person.id)}` });

async function call(method, path, headers = {}, body) {
    const isForm = body instanceof FormData;
    const res = await fetch(base + path, {
        method, headers: { ...(body && !isForm && { 'content-type': 'application/json' }), ...headers },
        body: body === undefined || isForm || typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* a page, not an API answer */ }
    return { status: res.status, json, text, headers: res.headers };
}
/** A refusal has the right status, says why, and never claims success. */
async function refused(status, ...request) {
    const r = await call(...request);
    assert.equal(r.status, status, `${request[0]} ${request[1]}: ${r.status} ${r.text.slice(0, 200)}`);
    assert.equal(r.json.success, false);
    assert.ok(r.json.error.length > 5);
    return r;
}
const reading = body => call('POST', '/api/bencana/sensors', NODE, { name: 'Sungai Kelantan Node A', ...body });
const isDown = on => fetch(`${url}/__down?on=${on ? 1 : 0}`);

const tests = {
    // First on purpose: a 503 here proves the empty keys reached the app, so no later test can send a real alert
    async 'AI: needs login, a real question, and says when it is not set up'() {
        const sentence = { inputText: 'Jalan berlubang depan sekolah' };
        await refused(503, 'POST', '/api/suara/parse', as(ali), sentence);
        await refused(401, 'POST', '/api/suara/parse', {}, sentence);
        await refused(400, 'POST', '/api/suara/parse', as(ali), { inputText: 'x' });
        await refused(400, 'POST', '/api/suara/parse', as(ali), 'not json');
        await refused(401, 'POST', '/api/infra/vision', {}, { imageBase64: 'aGVsbG8=' });
        await refused(400, 'POST', '/api/infra/vision', as(ali), { imageBase64: '<script>' });
        await refused(503, 'POST', '/api/infra/vision', as(ali), { imageBase64: 'aGVsbG8=' });
        await refused(401, 'POST', '/api/suara/transcribe', {}, new FormData());
        await refused(400, 'POST', '/api/suara/transcribe', as(ali), new FormData());
    },
    async 'sensor: only the hardware key, a known sensor and a possible level'() {
        await refused(401, 'POST', '/api/bencana/sensors', {}, { name: 'Sungai Kelantan Node A', water_level: 1 });
        await refused(401, 'POST', '/api/bencana/sensors', { 'x-node-key': 'salah' }, { name: 'Sungai Kelantan Node A', water_level: 1 });
        await refused(404, 'POST', '/api/bencana/sensors', NODE, { name: 'Sungai Rekaan', water_level: 1 });
        for (const water_level of [undefined, null, '1.2', -1, 51]) {
            await refused(400, 'POST', '/api/bencana/sensors', NODE, { name: 'Sungai Kelantan Node A', water_level });
        }
        const { rows } = await db.query('select count(*)::int as n from public.sensor_readings');
        assert.equal(rows[0].n, 0, 'a refused reading must not be stored');
    },
    async 'sensor: the level decides the risk, and a fault is never "normal"'() {
        assert.equal((await reading({ water_level: 0.4 })).json.risk, 'normal');
        assert.equal((await reading({ water_level: 1.2 })).json.risk, 'warning');
        assert.equal((await reading({ water_level: 1.7 })).json.risk, 'danger');
        assert.equal((await reading({ status: 'sensor_fault', water_level: 0.4 })).json.risk, 'fault');
        const odd = await reading({ water_level: 0.5, humidity_pct: 400, rise_rate_cm_hr: 250 });
        assert.deepEqual(odd.json.ignored, ['humidity_pct']);
        const { rows } = await db.query('select level_m, is_fault, rise_cm_hr, humidity_pct from public.sensor_readings order by id desc limit 2');
        assert.deepEqual([rows[1].level_m, rows[1].is_fault], [null, true]);
        assert.deepEqual([Number(rows[0].rise_cm_hr), rows[0].humidity_pct], [250, null]);
    },
    async 'weather and place names: no position, no guess'() {
        for (const path of ['/api/weather', '/api/places', '/api/weather?lat=abc&lng=102', '/api/places?lat=95&lng=102']) {
            await refused(400, 'GET', path);
        }
    },
    async 'jobs and shops: login, sensible values, and a limit'() {
        const job = {
            itemType: 'job', category: 'Lain-lain', description: 'Bantu kedai', location: 'Kota Bharu', lat: 6.123456, lng: 102.234567,
            title: 'Pembantu', employer: 'Kedai Ujian', wageMYR: 50, wageType: 'daily',
        };
        await refused(401, 'POST', '/api/komuniti', {}, job);
        await refused(400, 'POST', '/api/komuniti', as(ali), { ...job, wageMYR: -5 });
        await refused(400, 'POST', '/api/komuniti', as(ali), { ...job, applyUrl: 'javascript:alert(1)' });
        await refused(400, 'POST', '/api/komuniti', as(ali), { ...job, title: '' });
        const made = await call('POST', '/api/komuniti', as(ali), job);
        assert.deepEqual([made.status, made.json.job.lat, made.json.job.isFairWage], [200, 6.123, false]);
        await call('POST', '/api/komuniti', as(ali), job);
        const limited = await refused(429, 'POST', '/api/komuniti', as(ali), job);
        assert.ok(Number(limited.headers.get('retry-after')) > 0);
        const list = await call('GET', '/api/komuniti');
        assert.equal(list.json.jobs.length, 2);
        assert.ok(!list.text.includes(ali.id), 'the list must not say who posted');
    },
    async 'status page: the public summary only, and a missing report is not an error'() {
        const [report] = await actAs(db, 'authenticated', ali.id, async tx => (await tx.query(
            `insert into public.reports (category, lat, lng, area_name, title, original_text)
             values ('jalan', 6.123456, 102.234567, 'Kampung Ujian', 'Tajuk sulit', 'Ayat sulit') returning id`)).rows);
        const page = await call('GET', `/verify/${report.id}`);
        assert.match(page.text, /Aduan ini ada dalam rekod NADI/);
        assert.match(page.text, /Kampung Ujian/);
        assert.doesNotMatch(page.text, /sulit|6\.123456/);
        for (const id of ['bukan-id', '00000000-0000-0000-0000-000000000000']) {
            assert.match((await call('GET', `/verify/${id}`)).text, /Tiada rekod aduan ini/);
        }
        await isDown(true);
        const failed = await call('GET', `/verify/${report.id}`);
        await isDown(false);
        assert.match(failed.text, /tidak dapat disemak sekarang/);
        assert.doesNotMatch(failed.text, /Tiada rekod/);
    },
    async 'database down: every route says so'() {
        await isDown(true);
        try {
            await refused(500, 'GET', '/api/komuniti');
            await refused(500, 'POST', '/api/bencana/sensors', NODE, { name: 'Sungai Kelantan Node A', water_level: 0.4 });
            await refused(503, 'POST', '/api/auth/delete-account', as(siti));
        } finally { await isDown(false); }
    },
    async 'deleting an account takes everything with it'() {
        await refused(401, 'POST', '/api/auth/delete-account');
        await refused(401, 'POST', '/api/auth/delete-account', { authorization: 'Bearer palsu' });
        await actAs(db, 'authenticated', siti.id, async tx => {
            await tx.query("insert into public.help_requests (display_name, need, area, phone) values ('Siti', 'Cuci lumpur', 'Tumpat', '012-3456789')");
            await tx.query("insert into public.aid_posts (kind, display_name, title, description, area, category) values ('offer', 'Siti', 'Beras', '5 kg', 'Tumpat', 'Makanan Asas')");
            await tx.query("insert into public.reports (category, lat, lng, title) values ('jalan', 6.1, 102.2, 'Lubang')");
            await tx.query("insert into public.dialect_corrections (dialect_text, meaning) values ('gapo', 'apa')");
        });
        assert.equal((await call('POST', '/api/auth/delete-account', as(siti))).status, 200);
        const { rows: [left] } = await db.query(`select
            (select count(*) from public.help_requests where posted_by = $1) + (select count(*) from public.aid_posts where user_id = $1) +
            (select count(*) from public.reports where user_id = $1) + (select count(*) from public.dialect_corrections where user_id = $1) as n`, [siti.id]);
        assert.equal(Number(left.n), 0);
        await refused(401, 'POST', '/api/auth/delete-account', as(siti));
    },
};

let passed = 0;
try {
    for (let i = 0; ; i++) {
        if (await fetch(`${base}/api/weather`).then(() => true, () => false)) break;
        assert.ok(i < 90 && app.exitCode === null, 'the app did not start');
        await new Promise(done => setTimeout(done, 500));
    }
    for (const [name, test] of Object.entries(tests)) {
        try { await test(); passed++; console.log(`ok   ${name}`); }
        catch (e) {
            console.error(`FAIL ${name}\n${e.message}`);
            if (passed === 0) break; // the app may hold real keys: stop before anything is sent
        }
    }
} finally {
    stopApp(app);
    await close();
}
console.log(`${passed}/${Object.keys(tests).length} passed`);
process.exit(passed === Object.keys(tests).length ? 0 : 1);
