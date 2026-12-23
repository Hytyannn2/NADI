/**
 * Runs the app's own database files (src/lib/db) against the v2 database as different people.
 * supabase/v2/access.test.mjs proves the rules; this proves the app lives within them and
 * never hides a failure. Run: node scripts/db.check.mjs
 */
import assert from 'node:assert/strict';
import './ts-paths.mjs';
import { createClient } from '@supabase/supabase-js';
import { demoSensorSql, PEOPLE, PUBLIC_KEY, SERVER_KEY, startSupabase, tokenFor } from './local-supabase.mjs';

const flood = await import('../src/lib/db/flood.ts');
const help = await import('../src/lib/db/help.ts');
const aid = await import('../src/lib/db/aid.ts');
const reports = await import('../src/lib/db/reports.ts');
const dialect = await import('../src/lib/db/dialect.ts');
const officer = await import('../src/lib/db/officer.ts');
const { explain } = await import('../src/lib/db/query.ts');

const { db: pg, url, close } = await startSupabase(54398);
await pg.exec(demoSensorSql);
const client = (key, token) => createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(token && { global: { headers: { Authorization: `Bearer ${token}` } } }),
});
const visitor = client(PUBLIC_KEY);
const server = client(SERVER_KEY);
const [ali, siti, abu, floodOfficer, infraOfficer, boss] = PEOPLE.map(p => client(PUBLIC_KEY, tokenFor(p.id)));
const [aliId, sitiId] = PEOPLE.map(p => p.id);

const quiet = console.error;
/** The call must throw, with this message for the resident. */
async function fails(call, message) {
    console.error = () => {};
    try { await assert.rejects(call, e => { assert.match(e.message, message); return true; }); } finally { console.error = quiet; }
}
const NOT_ALLOWED = /tiada kebenaran/;

const tests = {
    async 'a visitor reads flood information, and nothing private'() {
        const [sensor] = await flood.listSensors(visitor);
        assert.equal(sensor.risk, 'no_data');
        assert.equal(sensor.lat, null);
        const shelters = await flood.listShelters(visitor);
        assert.equal(shelters.length, 902);
        assert.deepEqual(await flood.listFloodZones(visitor), []);
        assert.deepEqual(await flood.listNotices(visitor), []);
        await fails(help.listHelpRequests(visitor, aliId), NOT_ALLOWED);
        await fails(reports.listMyReports(visitor), NOT_ALLOWED);
        await fails(flood.suggestShelterPin(visitor, { shelter_id: shelters[0].id, lat: 6, lng: 102.3, notes: null }), NOT_ALLOWED);
    },

    async 'readings: newest decides, history is oldest first and skips faults'() {
        const [{ id }] = await flood.listSensors(visitor);
        const at = s => new Date(Date.now() - s * 1000).toISOString();
        const { error } = await server.from('sensor_readings').insert([
            { sensor_id: id, level_m: 0.4, is_fault: false, received_at: at(30) },
            { sensor_id: id, level_m: null, is_fault: true, received_at: at(20) },
            { sensor_id: id, level_m: 1.7, is_fault: false, received_at: at(10) },
        ]);
        assert.equal(error, null);
        const [now] = await flood.listSensors(visitor);
        assert.equal(now.risk, 'danger'); assert.equal(now.level_m, 1.7);
        const history = await flood.sensorHistory(visitor, id, new Date(Date.now() - 60_000));
        assert.deepEqual(history.map(r => r.level_m), [0.4, 1.7]);
    },

    async 'notices: only the ones that apply now'() {
        const day = d => new Date(Date.now() + d * 86400e3).toISOString();
        const notice = (title, starts_at, ends_at) => ({ kind: 'flood', title, body: 'x', source_name: 'Ujian', starts_at, ends_at });
        const { error } = await floodOfficer.from('notices').insert([
            notice('Kini', day(-1), null), notice('Kini tamat esok', day(-2), day(1)),
            notice('Sudah tamat', day(-3), day(-1)), notice('Belum mula', day(1), null),
        ]);
        assert.equal(error, null);
        assert.deepEqual((await flood.listNotices(visitor)).map(n => n.title), ['Kini', 'Kini tamat esok']);
    },

    async 'help: ask, accept, talk, finish'() {
        const ask = { display_name: 'Ali', need: 'Cuci lumpur', area: 'Pasir Mas', phone: '012-345 6789', tools_needed: null, people_needed: 2, priority: 'medium' };
        await help.askForHelp(ali, ask);
        const [mine] = await help.listHelpRequests(ali, aliId);
        assert.equal(mine.my_role, 'asker'); assert.equal(mine.phone, ask.phone);
        const [seen] = await help.listHelpRequests(siti, sitiId);
        assert.equal(seen.my_role, null); assert.equal(seen.phone, null);

        await fails(help.askForHelp(ali, { ...ask, phone: 'tiada' }), /tidak lengkap atau tidak sah/);
        await fails(help.acceptHelpRequest(ali, mine.id), /sudah diambil/);
        await fails(help.cancelHelpRequest(siti, mine.id), /tidak dijumpai/);
        await help.acceptHelpRequest(siti, mine.id);
        await fails(help.acceptHelpRequest(abu, mine.id), /sudah diambil/);
        const [accepted] = await help.listHelpRequests(siti, sitiId);
        assert.equal(accepted.my_role, 'volunteer'); assert.equal(accepted.phone, ask.phone);

        const sent = await help.sendHelpMessage(siti, mine.id, 'Saya sampai pukul 3');
        assert.equal(sent.sender_id, sitiId);
        assert.deepEqual((await help.listHelpMessages(ali, mine.id)).map(m => m.body), ['Saya sampai pukul 3']);
        assert.deepEqual(await help.listHelpMessages(abu, mine.id), []);
        await fails(help.sendHelpMessage(abu, mine.id, 'hai'), NOT_ALLOWED);

        await help.releaseHelpRequest(siti, mine.id);
        assert.equal((await help.listHelpRequests(abu, 'x'))[0].status, 'open');
        await help.acceptHelpRequest(siti, mine.id);
        await help.completeHelpRequest(ali, mine.id);
        assert.deepEqual(await help.listHelpRequests(ali, aliId), []);
    },

    async 'help: three at a time, ten requests a day'() {
        const ask = { display_name: 'Abu', need: 'Angkat barang', area: 'Tumpat', phone: '0123456789', tools_needed: null, people_needed: null, priority: 'low' };
        for (let i = 0; i < 10; i++) await help.askForHelp(abu, ask);
        await fails(help.askForHelp(abu, ask), /Had harian/);
        const open = await help.listHelpRequests(siti, sitiId);
        for (const r of open.slice(0, 3)) await help.acceptHelpRequest(siti, r.id);
        await fails(help.acceptHelpRequest(siti, open[3].id), /3 permohonan/);
    },

    async 'aid: the contact is for members, only the owner closes a post'() {
        const post = { kind: 'offer', display_name: 'Ali', title: 'Beras 5kg', description: 'Ambil di rumah & <percuma>', area: 'Machang', category: 'Makanan Asas', contact: '0123456789' };
        await aid.postAid(ali, post);
        const [public_] = await aid.listAidPosts(visitor, false);
        assert.equal(public_.contact, null); assert.equal(public_.is_mine, false);
        assert.equal(public_.description, post.description); // kept as typed, not "&amp;"
        const [seen] = await aid.listAidPosts(siti, true);
        assert.equal(seen.contact, post.contact); assert.equal(seen.is_mine, false);
        await fails(aid.markAidFulfilled(siti, seen.id), /tidak dijumpai/);
        await fails(aid.postAid(visitor, post), NOT_ALLOWED);
        assert.equal((await aid.listAidPosts(ali, true))[0].is_mine, true);
        await aid.markAidFulfilled(ali, seen.id);
        assert.equal((await aid.listAidPosts(visitor, false))[0].is_fulfilled, true);
        await fails(aid.deleteAidPost(siti, seen.id), /tidak dijumpai/);
        await aid.deleteAidPost(ali, seen.id);
        assert.deepEqual(await aid.listAidPosts(visitor, false), []);
    },

    async 'reports: the sender sees all, the public a summary'() {
        await reports.sendReport(ali, {
            source: 'form', category: 'jalan', lat: 6.123456, lng: 102.234567, title: 'Jalan Berlubang', severity: null,
            urgency: 'high', agency: 'JKR', area_name: 'Kg. Ujian', original_text: 'depan rumah saya', photo: 'data:image/jpeg;base64,AAAA', ai_analysis: { has_photo: true },
        });
        const [mine] = await reports.listMyReports(ali);
        assert.equal(mine.original_text, 'depan rumah saya'); assert.equal('photo' in mine, false);
        assert.equal(await reports.getMyReportPhoto(ali, mine.id), 'data:image/jpeg;base64,AAAA');
        assert.equal(await reports.getMyReportPhoto(siti, mine.id), null);
        assert.deepEqual(await reports.listMyReports(siti), []);

        const [seen] = await reports.listPublicReports(visitor, ['pending', 'verified', 'resolved']);
        assert.equal(seen.lat_approx, 6.123); assert.equal(seen.area_name, 'Kg. Ujian');
        for (const secret of ['lat', 'title', 'original_text', 'user_id', 'photo']) assert.equal(secret in seen, false, secret);
        assert.equal((await reports.getPublicReport(visitor, mine.id)).status, 'pending');

        await reports.correctReport(ali, mine.id, 'lubang di simpang');
        assert.equal((await reports.listMyReports(ali))[0].user_correction, 'lubang di simpang');
        await fails(reports.correctReport(siti, mine.id, 'x'), /tidak dijumpai/);
        await fails(reports.deleteReport(siti, mine.id), /tidak dijumpai/);
        await fails(reports.sendReport(visitor, { source: 'form', category: 'jalan', lat: 6, lng: 102, title: 'x' }), NOT_ALLOWED);
    },

    async 'officers: each role gets its own queues, and every decision counts'() {
        const [shelter] = await flood.listShelters(visitor);
        await flood.suggestShelterPin(ali, { shelter_id: shelter.id, lat: 6.01, lng: 102.31, notes: 'pintu depan' });
        await dialect.suggestMeaning(ali, 'Gapo  tu', 'apa itu');

        const forFlood = await officer.loadOfficerData(floodOfficer, 'bencana_officer');
        assert.equal(forFlood.reports, null); assert.equal(forFlood.words, null);
        assert.equal(forFlood.pins[0].shelter.name, shelter.name);
        assert.ok(forFlood.posts.some(p => p.queue === 'help_requests'));
        const forInfra = await officer.loadOfficerData(infraOfficer, 'infra_officer');
        assert.equal(forInfra.pins, null); assert.equal(forInfra.posts, null);
        assert.equal(forInfra.reports[0].original_text, 'depan rumah saya');
        assert.equal(forInfra.reports[0].photo, 'data:image/jpeg;base64,AAAA');
        assert.deepEqual(forInfra.words.map(w => w.dialect_text).sort(), ['gapo', 'gapo tu', 'tu']);

        await fails(officer.decide(ali, 'reports', forInfra.reports[0].id, 'verify', null), NOT_ALLOWED);
        await fails(officer.decide(infraOfficer, 'shelter_corrections', forFlood.pins[0].id, 'approve', null), NOT_ALLOWED);
        await officer.decide(floodOfficer, 'shelter_corrections', forFlood.pins[0].id, 'approve', null);
        await fails(officer.decide(floodOfficer, 'shelter_corrections', forFlood.pins[0].id, 'approve', null), /sudah disemak/);
        assert.equal((await flood.listShelters(visitor)).find(s => s.id === shelter.id).lat, 6.01);

        assert.deepEqual(await dialect.listApprovedWords(visitor), []);
        await officer.decide(infraOfficer, 'dialect_corrections', forInfra.words.find(w => w.dialect_text === 'gapo').id, 'approve', null);
        assert.deepEqual(await dialect.listApprovedWords(visitor), [{ dialect_text: 'gapo', meaning: 'apa' }]);

        const post = forFlood.posts.find(p => p.queue === 'help_requests');
        await officer.decide(boss, 'help_requests', post.id, 'hide', 'kasar');
        assert.equal((await help.listHelpRequests(ali, aliId)).some(r => r.id === post.id), false);
        assert.equal((await officer.loadOfficerData(boss, 'super_admin')).audit[0].details.note, 'kasar');
    },

    async 'no answer from the database is an error, never an empty list'() {
        await fetch(`${url}/__down?on=1`);
        await fails(flood.listShelters(visitor), /tidak dapat dihubungi/);
        await fetch(`${url}/__down?on=0`);
        const nowhere = createClient('http://127.0.0.1:9', PUBLIC_KEY, { auth: { persistSession: false } });
        await fails(flood.listSensors(nowhere), /Tiada sambungan/);
        assert.match(explain({ code: 'PGRST303', message: 'JWT expired' }), /Sesi anda sudah tamat/);
    },
};

let failed = 0;
for (const [name, test] of Object.entries(tests)) {
    try { await test(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.stack}`); }
}
console.log(`${Object.keys(tests).length - failed}/${Object.keys(tests).length} passed`);
await close();
process.exit(failed ? 1 : 0);
