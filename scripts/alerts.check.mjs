/**
 * One test for each flood alert bug that scripts/alerts.model.mjs found in version 4.12.0, on the
 * real route, the real supabase-js and the v2 database in memory. Run: node scripts/alerts.check.mjs
 *
 * Only Telegram is played by this file. Any other address is refused, so nothing leaves the machine.
 * Not covered: Vercel itself, and a real Telegram answer.
 */
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { registerHooks } from 'node:module';
import './ts-paths.mjs';
import { demoSensorSql, SERVER_KEY, startSupabase } from './local-supabase.mjs';

const { db, url, close } = await startSupabase(54396);
await db.exec(demoSensorSql);
Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: SERVER_KEY, SENSOR_NODE_KEY: 'local-node-key',
    TELEGRAM_BOT_TOKEN: 'local-test', TELEGRAM_CHAT_ID: 'local-test',
});
// Next resolves this name itself; plain Node wants the file
registerHooks({ resolve: (name, context, next) => next(name === 'next/server' ? 'next/server.js' : name, context) });
globalThis.AsyncLocalStorage = AsyncLocalStorage; // as Next does when it starts
const { workAsyncStorage } = (await import('next/dist/server/app-render/work-async-storage.external.js')).default;
const { workUnitAsyncStorage } = (await import('next/dist/server/app-render/work-unit-async-storage.external.js')).default;
const { POST } = await import('../src/app/api/bencana/sensors/route.ts');

// ---- Telegram, the network and the clock ----

const sleep = ms => new Promise(done => setTimeout(done, ms));
const realFetch = fetch, RealDate = Date;
let telegram, busy, pause, skippedMs = 0;
globalThis.fetch = async (input, init) => {
    const address = String(input.url ?? input);
    if (address.startsWith('https://api.telegram.org/')) {
        const title = JSON.parse(init.body).text.match(/\[NADI\] (.+)/)[1];
        return new Promise(answer => telegram.push({
            title,
            accept() { this.accepted = arrived.push(title); answer(Response.json({ ok: true })); },
            refuse() { this.refused = true; answer(new Response('{}', { status: 502 })); },
        }));
    }
    assert.ok(address.startsWith(url), `not allowed: ${address}`);
    if (pause?.matches(address)) { const p = pause; pause = null; p.reached(); await p.released; }
    busy++;
    try { return await realFetch(input, init); } finally { busy--; }
};
globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [RealDate.now() + skippedMs])); }
    static now() { return RealDate.now() + skippedMs; }
};
let arrived; // titles in the order the group sees them

/** Time passes for the app, and for the database in memory: it takes its clock from Date. */
const minutesPass = minutes => { skippedMs += minutes * 60_000; };
/** The database clock runs this many minutes ahead of the server that sends the alerts. */
const databaseAhead = minutes => db.exec(`alter table public.sensor_readings alter received_at set default now() + interval '${minutes} minutes'`);
/** The next call to that address waits until release() is called. */
function pauseAt(text) {
    let release, reached;
    const at = { released: new Promise(done => { release = done; }), isReached: new Promise(done => { reached = done; }) };
    pause = { matches: address => address.includes(text), released: at.released, reached };
    return { ...at, release };
}
/** Waits until nobody talks to the database; what is left waits for this test. */
async function quiet() {
    for (let calm = 0; calm < 8; calm++) { await sleep(5); if (busy) calm = -1; }
}
/** Sends a reading the way the receiver does. Next's own after() runs, on a request made here. */
async function reading(body) {
    const request = new Request('http://localhost/api/bencana/sensors', {
        method: 'POST', headers: { 'x-node-key': 'local-node-key' }, body: JSON.stringify({ name: 'Sungai Kelantan Node A', ...body }),
    });
    const later = [];
    const res = await workAsyncStorage.run({ afterContext: { after: task => { later.push(task); } } },
        () => workUnitAsyncStorage.run({ type: 'request' }, () => POST(request)));
    assert.equal(res.status, 200, await res.clone().text());
    for (const task of later) task();
    await quiet();
}
const WARNING = { water_level: 1.2 }, DANGER = { water_level: 1.7 }, FAULT = { status: 'sensor_fault' }, NORMAL = { water_level: 0.4 };
const waiting = title => telegram.find(m => m.title === title && !m.accepted && !m.refused);
/** Telegram accepts everything, until nothing more comes. */
async function acceptAll() {
    for (let m; (m = telegram.find(x => !x.accepted && !x.refused));) { m.accept(); await quiet(); }
}

const tests = {
    async '1 silent danger: the server dies while sending, the next reading a minute later tries again'() {
        await reading(DANGER);
        assert.ok(waiting('BAHAYA'));
        telegram = []; // never answered: this server is gone
        minutesPass(1);
        await reading(DANGER);
        await acceptAll();
        assert.deepEqual(arrived, ['BAHAYA']);
    },
    async '2 repeated: a warning that fails late does not make the danger alert go out twice'() {
        await reading(WARNING);
        const warning = waiting('AMARAN AWAL');
        await reading(DANGER);
        waiting('BAHAYA')?.accept();
        await quiet();
        warning.refuse();
        await quiet();
        for (let i = 0; i < 2; i++) { minutesPass(1); await reading(DANGER); await acceptAll(); }
        assert.deepEqual(arrived, ['BAHAYA']);
    },
    async '3 mild on top: a slow warning never lands under the danger alert'() {
        await reading(WARNING);
        const warning = waiting('AMARAN AWAL');
        await reading(DANGER);
        waiting('BAHAYA')?.accept();
        await quiet();
        warning.accept();
        await quiet();
        await acceptAll();
        assert.deepEqual(arrived, ['AMARAN AWAL', 'BAHAYA']);
    },
    async '4 hidden fault: a sensor that breaks after a danger alert is reported at once, and only once'() {
        await reading(DANGER);
        await acceptAll();
        await reading(FAULT);
        await acceptAll();
        assert.deepEqual(arrived, ['BAHAYA', 'SENSOR ROSAK']);
        for (const body of [DANGER, FAULT, WARNING, DANGER, FAULT]) { await reading(body); await acceptAll(); }
        assert.deepEqual(arrived, ['BAHAYA', 'SENSOR ROSAK'], 'going back and forth must not repeat them');
        minutesPass(31);
        await reading(DANGER);
        await acceptAll();
        assert.deepEqual(arrived, ['BAHAYA', 'SENSOR ROSAK', 'BAHAYA']);
    },
    async '5 skipped danger: a fault stored right after a danger reading does not swallow it'() {
        const at = pauseAt('/sensor_status'); // the danger reading is stored, its risk not yet looked up
        const danger = reading(DANGER);
        await at.isReached;
        await reading(FAULT);
        at.release();
        await danger;
        await acceptAll();
        assert.ok(arrived.includes('BAHAYA'), `arrived: ${arrived}`);
    },
    // Not in 4.12.0: found while fixing the five
    async 'a database clock that runs ahead does not repeat the alert'() {
        await databaseAhead(40);
        try { for (let i = 0; i < 3; i++) { await reading(DANGER); await acceptAll(); } } finally { await databaseAhead(0); }
        assert.deepEqual(arrived, ['BAHAYA']);
    },
    async 'a normal reading sends nothing'() {
        await reading(NORMAL);
        assert.deepEqual(telegram, []);
    },
};

const hush = console.error;
let passed = 0;
for (const [name, test] of Object.entries(tests)) {
    telegram = []; arrived = []; busy = 0; pause = null;
    await db.exec('delete from public.sensor_readings; update public.sensors set last_alert_at = null, last_alert_risk = null');
    try { console.error = () => {}; await test(); passed++; console.log(`ok   ${name}`); }
    catch (e) { console.log(`FAIL ${name}\n     ${e.message.replaceAll('\n', '\n     ')}`); }
    finally { console.error = hush; }
}
await close();
console.log(`${passed}/${Object.keys(tests).length} passed`);
process.exit(passed === Object.keys(tests).length ? 0 : 1);
