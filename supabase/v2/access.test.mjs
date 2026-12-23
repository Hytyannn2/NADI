/**
 * Runs the v2 migrations on an empty Postgres (PGlite: the real engine, in memory) and checks
 * what each kind of person can and cannot do. Run with: npm run test:db
 *
 * Only Supabase's own parts are stood in for: the auth schema, the API roles and the Realtime
 * publication. Table grants start wide open, as on a Supabase project, so a missing revoke fails here.
 * Not covered: Realtime itself, and two requests at the same instant (PGlite has one connection).
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = new URL('./', import.meta.url);
const db = new PGlite();

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create role service_role nologin bypassrls;
  create role migrator nologin bypassrls;          -- like Supabase's "postgres": not a superuser
  create role supabase_auth_admin nologin;
  create schema auth authorization supabase_auth_admin;
  set role supabase_auth_admin;
  create table auth.users (id uuid primary key, raw_app_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role, migrator;
  grant select, references on auth.users to migrator;
  reset role;
  grant create on database postgres to migrator;
  grant usage, create on schema public to migrator;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges for role migrator in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges for role migrator in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges for role migrator in schema public grant all on functions to anon, authenticated, service_role;
  create publication supabase_realtime;
  alter publication supabase_realtime owner to migrator;
`);
await db.exec('set role migrator');
for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, dir), 'utf8')).catch(e => { throw new Error(`${file}: ${e.message}`); });
}
await db.exec('reset role');

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ali, siti, abu, flood, infra, boss] = [1, 2, 3, 4, 5, 6].map(id);
await db.query(
    `insert into auth.users select * from unnest($1::uuid[], $2::jsonb[])`,
    [[ali, siti, abu, flood, infra, boss],
        ['{}', '{}', '{}', '{"role":"bencana_officer"}', '{"role":"infra_officer"}', '{"role":"super_admin"}']],
);

// Runs one statement the way the API would: as that role, with that person's token
async function as(who, sql, params = []) {
    const role = who === null ? 'anon' : who === 'server' ? 'service_role' : 'authenticated';
    const claims = role === 'authenticated' ? JSON.stringify({ sub: who, role }) : '{}';
    return db.transaction(async tx => {
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
        await tx.exec(`set local role ${role}`);
        const r = await tx.query(sql, params);
        return r.fields.length ? r.rows : r.affectedRows;
    });
}
const count = async (who, sql, params) => (await as(who, sql, params)).length;
const denied = (who, sql, params, why = /permission denied|row-level security|not_allowed/) =>
    assert.rejects(as(who, sql, params), why, `should be refused: ${sql}`);
const refused = (who, sql, params, why) => denied(who, sql, params, why);

const tests = {
    async 'every table has RLS, and no table or function is open by accident'() {
        const off = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
        assert.deepEqual(off.rows, []);
        const views = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'v' and not coalesce(reloptions::text like '%security_invoker=true%', false)`);
        assert.deepEqual(views.rows, []);
        const anonWrites = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v')
            and (has_table_privilege('anon', oid, 'insert,update,delete,truncate') or has_any_column_privilege('anon', oid, 'insert,update'))`);
        assert.deepEqual(anonWrites.rows, []);
        const truncate = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
            and (has_table_privilege('authenticated', oid, 'truncate') or has_table_privilege('service_role', oid, 'truncate'))`);
        assert.deepEqual(truncate.rows, []);
        const anonFunctions = await db.query(`select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege('anon', oid, 'execute')`);
        assert.deepEqual(anonFunctions.rows, []);
        const unsafe = await db.query(`select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosecdef and not coalesce(proconfig::text like '%search_path%', false)`);
        assert.deepEqual(unsafe.rows, []);
        const names = await db.query(`select table_name, column_name from information_schema.columns where table_schema = 'public' and (table_name || column_name) !~ '^[a-z0-9_]+$'`);
        assert.deepEqual(names.rows, []);
        const live = await db.query(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`);
        assert.deepEqual(live.rows.map(r => r.tablename), ['help_messages', 'sensor_readings']);
    },

    async 'sensors: everyone reads, only the server adds readings, nobody edits them'() {
        const [s] = await as(flood, `insert into sensors (name, mode, place, warning_level_m, danger_level_m) values ('Demo A', 'demo', 'Pentas', 1.0, 1.6) returning id`);
        const risk = async () => (await as(null, `select risk, level_m from sensor_status where id = $1`, [s.id]))[0].risk;
        assert.equal(await risk(), 'no_data');

        const read = (extra) => as('server', `insert into sensor_readings (sensor_id, level_m, is_fault, received_at) values ($1, $2, $3, now() - $4::interval)`, [s.id, ...extra]);
        await read([0.4, false, '50 seconds']); assert.equal(await risk(), 'normal');
        await read([1.0, false, '40 seconds']); assert.equal(await risk(), 'warning');
        await read([1.6, false, '30 seconds']); assert.equal(await risk(), 'danger');
        await read([null, true, '20 seconds']); assert.equal(await risk(), 'fault');
        await db.query(`update sensor_readings set received_at = received_at - interval '1 hour'`);
        assert.equal(await risk(), 'stale');

        await refused('server', `insert into sensor_readings (sensor_id) values ($1)`, [s.id], /fault_has_no_level/);
        await refused(flood, `insert into sensors (name, mode, place) values ('Sungai X', 'river', 'Jambatan')`, [], /river_site_needs_its_own_levels/);
        for (const who of [null, ali, flood]) await denied(who, `insert into sensor_readings (sensor_id, level_m) values ($1, 0.1)`, [s.id]);
        for (const who of [null, ali, flood, 'server']) await denied(who, `update sensor_readings set level_m = 0`);
        for (const who of [null, ali, flood, 'server']) await denied(who, `delete from sensor_readings`);
        for (const who of [ali, infra]) {
            await denied(who, `insert into sensors (name, mode, place) values ('Palsu', 'demo', 'x')`);
            assert.equal(await as(who, `update sensors set danger_level_m = 99`), 0);
        }
        await denied(flood, `delete from sensors`);
    },

    async 'shelters: a resident suggests, a flood officer decides, and only that shelter moves'() {
        assert.equal(await count(null, `select 1 from shelters`), 902);
        assert.equal(await count(null, `select 1 from shelters where capacity is not null`), 0);
        const twins = await as(null, `select id, district from shelters where name = 'SK Bakong' order by district`);
        assert.equal(twins.length, 2);
        const [fix] = await as(ali, `insert into shelter_corrections (shelter_id, lat, lng) values ($1, 6.0, 102.4) returning id`, [twins[0].id]);

        await denied(null, `insert into shelter_corrections (shelter_id, lat, lng) values ($1, 6, 102.4)`, [twins[0].id]);
        await denied(ali, `insert into shelter_corrections (shelter_id, lat, lng, status) values ($1, 6, 102.4, 'approved')`, [twins[0].id]);
        await denied(ali, `insert into shelter_corrections (shelter_id, lat, lng, user_id) values ($1, 6, 102.4, $2)`, [twins[0].id, siti]);
        await denied(null, `select 1 from shelter_corrections`);
        assert.equal(await count(ali, `select 1 from shelter_corrections`), 1);
        assert.equal(await count(siti, `select 1 from shelter_corrections`), 0);
        assert.equal(await count(flood, `select 1 from shelter_corrections`), 1);
        for (const who of [ali, infra]) await denied(who, `select officer_review('shelter_corrections', $1, 'approve')`, [fix.id]);
        for (const who of [ali, infra]) assert.equal(await as(who, `update shelters set lat = 5`), 0);
        await denied(null, `update shelters set lat = 5`);
        await refused(flood, `update shelters set capacity = 500 where id = $1`, [twins[0].id], /capacity_needs_a_source/);

        await as(flood, `select officer_review('shelter_corrections', $1, 'approve', 'disemak')`, [fix.id]);
        const after = await as(null, `select lat, is_exact from shelters where name = 'SK Bakong' order by district`);
        assert.equal(after[0].lat, 6); assert.equal(after[0].is_exact, true);
        assert.notEqual(after[1].lat, 6);
        await refused(flood, `select officer_review('shelter_corrections', $1, 'reject')`, [fix.id], /not_found/);
    },

    async 'zones and notices: public, officer-written, never without a source'() {
        assert.equal(await count(null, `select 1 from flood_zones`), 0);
        const zone = `insert into flood_zones (district, area, risk, source_name, source_date) values ('Jeli', 'Ayer Lanas', 'high', $1, '2026-01-01')`;
        await refused(flood, zone, [null], /not-null/);
        await denied(ali, zone, ['JPS']); await denied(null, zone, ['JPS']);
        await as(flood, zone, ['JPS']);
        assert.equal(await count(null, `select 1 from flood_zones`), 1);
        assert.equal(await as(ali, `delete from flood_zones`), 0);
        assert.equal(await as(flood, `delete from flood_zones`), 1);
        const notice = `insert into notices (kind, title, body, source_name) values ('info', 'Ujian', 'Teks', 'NADI')`;
        await denied(ali, notice); await denied(infra, notice);
        await as(flood, notice);
        assert.equal(await count(null, `select 1 from notices`), 1);
        assert.equal(await as(ali, `update notices set title = 'Palsu'`), 0);
    },

    async 'help requests: the phone goes only to the volunteer who accepted'() {
        const ask = (who, phone = '012-345 6789') => as(who, `insert into help_requests (display_name, need, area, phone) values ('Rumah Ali', 'Angkat perabot', 'Kg Laut', $1) returning id`, [phone]);
        const [{ id: job }] = await ask(ali);
        await denied(null, `select id from help_requests`);
        assert.equal(await count(siti, `select id, need, area, status from help_requests`), 1);
        for (const col of ['phone', 'posted_by', 'accepted_by', '*'])
            for (const who of [siti, ali, flood]) await denied(who, `select ${col} from help_requests`);
        await denied(ali, `insert into help_requests (display_name, need, area, posted_by) values ('x', 'xxx', 'xx', $1)`, [siti]);
        await denied(ali, `update help_requests set status = 'completed'`);
        await denied(null, `select accept_help_request($1)`, [job]);
        await refused(ali, `select accept_help_request($1)`, [job], /not_available/);
        assert.equal(await count(siti, `select 1 from my_help_requests()`), 0);

        const [taken] = await as(siti, `select * from accept_help_request($1)`, [job]);
        assert.equal(taken.phone, '012-345 6789');
        await refused(abu, `select accept_help_request($1)`, [job], /not_available/);
        assert.equal((await as(siti, `select phone from my_help_requests()`))[0].phone, '012-345 6789');
        assert.equal(await count(abu, `select phone from my_help_requests()`), 0);

        await as(ali, `insert into help_messages (request_id, body) values ($1, 'Rumah biru')`, [job]);
        await as(siti, `insert into help_messages (request_id, body) values ($1, 'Ok')`, [job]);
        for (const who of [ali, siti]) assert.equal(await count(who, `select body from help_messages`), 2);
        for (const who of [abu, flood, boss]) assert.equal(await count(who, `select body from help_messages`), 0);
        await denied(abu, `insert into help_messages (request_id, body) values ($1, 'x')`, [job]);
        await denied(siti, `insert into help_messages (request_id, body, sender_id) values ($1, 'x', $2)`, [job, ali]);
        await denied(null, `select 1 from help_messages`);

        await as(siti, `select release_help_request($1)`, [job]);
        assert.equal(await count(siti, `select 1 from my_help_requests()`), 0);
        assert.equal(await count(siti, `select 1 from help_messages`), 0);
        await as(abu, `select accept_help_request($1)`, [job]);
        assert.equal(await count(abu, `select 1 from help_messages`), 0, 'a new volunteer must not see the old chat');
        assert.equal(await count(ali, `select 1 from help_messages`), 2);

        await refused(siti, `select complete_help_request($1)`, [job], /not_available/);
        await as(ali, `select complete_help_request($1)`, [job]);
        assert.equal((await as(abu, `select phone from my_help_requests()`))[0].phone, null, 'phone is wiped when done');

        const jobs = []; for (let i = 0; i < 4; i++) jobs.push((await ask(ali))[0].id);
        for (const j of jobs.slice(0, 3)) await as(siti, `select accept_help_request($1)`, [j]);
        await refused(siti, `select accept_help_request($1)`, [jobs[3]], /too_many_active/);

        await denied(infra, `select officer_review('help_requests', $1, 'hide')`, [jobs[3]]);
        await as(flood, `select officer_review('help_requests', $1, 'hide')`, [jobs[3]]);
        assert.equal(await count(abu, `select id from help_requests where id = $1`, [jobs[3]]), 0);
        await refused(abu, `select accept_help_request($1)`, [jobs[3]], /not_available/);
        await as(flood, `select officer_review('help_requests', $1, 'show')`, [jobs[3]]);
        assert.equal(await count(abu, `select id from help_requests where id = $1`, [jobs[3]]), 1);

        assert.equal(await as(siti, `delete from help_requests where id = $1`, [jobs[3]]), 0);
        assert.equal(await as(ali, `delete from help_requests where id = $1`, [jobs[3]]), 1);
        await refused(ali, `insert into help_requests (display_name, need, area, phone) values ('x', 'xxx', 'xx', 'bukan nombor')`, [], /phone/);
        for (let i = 0; i < 6; i++) await ask(ali);
        await refused(ali, `insert into help_requests (display_name, need, area) values ('x', 'xxx', 'xx')`, [], /daily_limit_reached/);
    },

    async 'aid posts: visitors read without the contact, only the owner changes them'() {
        const [{ id: post }] = await as(ali, `insert into aid_posts (kind, display_name, title, description, area, category, contact) values ('offer', 'Ali', 'Beras', 'Sepuluh kampit', 'Tumpat', 'Makanan', '0123') returning id`);
        assert.equal(await count(null, `select title from aid_posts`), 1);
        await denied(null, `select contact from aid_posts`);
        assert.equal((await as(siti, `select contact from aid_posts`))[0].contact, '0123');
        await denied(siti, `select user_id from aid_posts`);
        await denied(null, `insert into aid_posts (kind, display_name, title, description, area, category) values ('need', 'x', 'xxx', 'xxx', 'xx', 'x')`);
        assert.equal(await as(siti, `update aid_posts set is_fulfilled = true`), 0);
        assert.equal(await as(siti, `delete from aid_posts`), 0);
        await denied(ali, `update aid_posts set title = 'Lain'`);
        await denied(ali, `update aid_posts set is_hidden = false`);
        assert.equal(await as(ali, `update aid_posts set is_fulfilled = true where id = $1`, [post]), 1);
        assert.equal(await count(ali, `select 1 from my_aid_posts()`), 1);
        assert.equal(await count(siti, `select 1 from my_aid_posts()`), 0);
        await as(flood, `select officer_review('aid_posts', $1, 'hide')`, [post]);
        assert.equal(await count(null, `select title from aid_posts`), 0);
        assert.equal(await count(ali, `select title from aid_posts`), 1);
        assert.equal(await as(ali, `delete from aid_posts where id = $1`, [post]), 1);
    },

    async 'reports: the public gets a summary, never the house, the words or the sender'() {
        const [{ id: report }] = await as(ali, `insert into reports (category, lat, lng, title, original_text, photo) values ('jalan', 6.123456, 102.234567, 'Lubang depan rumah', 'depe rumoh ambo', 'data:x') returning id`);
        const [seen] = await as(null, `select category, status, lat_approx, lng_approx from reports`);
        assert.deepEqual([seen.category, seen.status, Number(seen.lat_approx), Number(seen.lng_approx)], ['jalan', 'pending', 6.123, 102.235]);
        for (const col of ['lat', 'lng', 'title', 'original_text', 'photo', 'user_id', 'ai_analysis', 'detector_data', 'user_correction', 'cluster_id', '*'])
            for (const who of [null, siti, infra]) await denied(who, `select ${col} from reports`);
        await denied(siti, `select id from reports where lat > 6.1234`);
        assert.equal((await as(ali, `select original_text from my_reports()`))[0].original_text, 'depe rumoh ambo');
        assert.equal(await count(siti, `select 1 from my_reports()`), 0);
        for (const who of [ali, flood]) assert.equal(await count(who, `select 1 from officer_reports()`), 0);
        assert.equal((await as(infra, `select lat from officer_reports()`))[0].lat, 6.123456);
        await denied(null, `select 1 from my_reports()`); await denied(null, `select 1 from officer_reports()`);

        await denied(null, `insert into reports (category, lat, lng, title) values ('jalan', 6, 102, 'x')`);
        for (const [col, value] of [['status', `'verified'`], ['confirmations', '9'], ['user_id', `'${siti}'`], ['created_at', 'now()']])
            await denied(ali, `insert into reports (category, lat, lng, title, ${col}) values ('jalan', 6, 102, 'x', ${value})`);
        await denied(ali, `update reports set status = 'resolved'`);
        assert.equal(await as(siti, `update reports set user_correction = 'x'`), 0);
        assert.equal(await as(ali, `update reports set user_correction = 'betul' where id = $1`, [report]), 1);
        assert.equal(await as(siti, `delete from reports`), 0);

        await denied(ali, `select officer_review('reports', $1, 'verify')`, [report]);
        await denied(flood, `select officer_review('reports', $1, 'verify')`, [report]);
        await refused(infra, `select officer_review('reports', $1, 'delete')`, [report], /unknown_action/);
        await as(infra, `select officer_review('reports', $1, 'reject', 'spam')`, [report]);
        assert.equal(await count(null, `select id from reports`), 0);
        assert.equal(await count(ali, `select id from reports`), 1);
        assert.equal(await as(ali, `delete from reports where id = $1`, [report]), 1);
    },

    async 'pothole detections: different people verify one, the same person twice does not'() {
        const hit = (who, lat, lng) => as(who, `insert into reports (source, category, lat, lng, title) values ('detector', 'jalan', $1, $2, 'Lubang')`, [lat, lng]);
        const state = async () => (await as(null, `select status, confirmations from reports where source = 'detector' order by created_at`)).map(r => `${r.status}:${r.confirmations}`);
        await hit(ali, 5.5, 102.0); await hit(ali, 5.5, 102.0);
        assert.deepEqual(await state(), ['pending:1', 'pending:1']);
        await hit(siti, 5.5002, 102.0);                        // 22 m away: another pothole
        assert.deepEqual(await state(), ['pending:1', 'pending:1', 'pending:1']);
        await hit(siti, 5.5001, 102.0);                        // 11 m from both: joins the older one
        assert.deepEqual(await state(), ['verified:2', 'verified:2', 'pending:1', 'verified:2']);
        await db.exec(`delete from reports`);
        await hit(ali, 6.12, 102.24); await hit(siti, 6.12, 102.24);
        assert.deepEqual(await state(), ['pending:2', 'pending:2']); // town needs three
        await hit(abu, 6.12, 102.24);
        assert.deepEqual(await state(), ['verified:3', 'verified:3', 'verified:3']);
    },

    async 'dialect: a word is public only after an officer approves it'() {
        const [{ id: word }] = await as(ali, `insert into dialect_corrections (dialect_text, meaning) values ('gapo', 'apa') returning id`);
        await denied(null, `insert into dialect_corrections (dialect_text, meaning) values ('x', 'y')`);
        await denied(ali, `insert into dialect_corrections (dialect_text, meaning, status) values ('x', 'y', 'approved')`);
        await denied(siti, `select user_id from dialect_corrections`);
        for (const [who, n] of [[null, 0], [siti, 0], [ali, 1], [flood, 0], [infra, 1], [boss, 1]])
            assert.equal(await count(who, `select dialect_text from dialect_corrections`), n);
        await denied(flood, `select officer_review('dialect_corrections', $1, 'approve')`, [word]);
        await as(infra, `select officer_review('dialect_corrections', $1, 'approve')`, [word]);
        assert.equal(await count(null, `select dialect_text from dialect_corrections`), 1);
    },

    async 'audit log: officers cannot act without a trace, and nobody can edit it'() {
        const all = await as(boss, `select action, target_table, actor_id from audit_log`);
        for (const [action, table, who] of [['approve', 'shelter_corrections', flood], ['insert', 'sensors', flood], ['reject', 'reports', infra], ['accept', 'help_requests', siti]])
            assert.ok(all.some(r => r.action === action && r.target_table === table && r.actor_id === who), `${action} ${table}`);
        const own = await as(flood, `select actor_id from audit_log`);
        assert.ok(own.length > 0 && own.every(r => r.actor_id === flood));
        for (const who of [siti, ali]) assert.equal(await count(who, `select 1 from audit_log`), 0);
        await denied(null, `select 1 from audit_log`);
        for (const who of [boss, flood, 'server']) {
            await denied(who, `insert into audit_log (action, target_table, target_id) values ('x', 'x', 'x')`);
            await denied(who, `update audit_log set action = 'x'`);
            await denied(who, `delete from audit_log`);
        }
    },

    async 'frozen jobs and vendors: server only'() {
        for (const t of ['job_posts', 'vendors']) {
            for (const who of [null, ali, boss]) await denied(who, `select 1 from ${t}`);
            assert.equal(await count('server', `select 1 from ${t}`), 0);
        }
    },

    async 'the server key cannot read private complaints, phones or chats'() {
        for (const t of ['reports', 'help_requests', 'help_messages', 'aid_posts', 'shelter_corrections', 'dialect_corrections'])
            await denied('server', `select 1 from ${t}`);
    },

    async 'removing an officer works at once'() {
        await db.query(`update auth.users set raw_app_meta_data = '{}' where id = $1`, [infra]);
        assert.equal(await count(infra, `select 1 from officer_reports()`), 0);
    },

    async 'deleting an account removes what they sent and frees what they accepted'() {
        const [{ id: job }] = await as(abu, `insert into help_requests (display_name, need, area) values ('Abu', 'Cuci lumpur', 'Tumpat') returning id`);
        await db.query(`update help_requests set status = 'completed' where accepted_by = $1`, [siti]);
        await as(siti, `select accept_help_request($1)`, [job]);
        const remove = who => db.transaction(async tx => {
            await tx.exec('set local role supabase_auth_admin');
            await tx.query('delete from auth.users where id = $1', [who]);
        });
        await remove(siti);
        assert.equal((await as(ali, `select status from help_requests where id = $1`, [job]))[0].status, 'open');
        await remove(ali); await remove(flood);
        const owned = await db.query(`select table_name, column_name from information_schema.columns where table_schema = 'public' and column_name in ('user_id', 'posted_by', 'accepted_by', 'sender_id', 'actor_id', 'reviewed_by')
            and table_name in (select tablename from pg_tables where schemaname = 'public')`);
        assert.ok(owned.rows.length >= 10);
        for (const { table_name: t, column_name: c } of owned.rows) {
            const left = await db.query(`select 1 from ${t} where ${c} = any($1)`, [[ali, siti, flood]]);
            assert.equal(left.rows.length, 0, `${t}.${c}`);
        }
    },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
    try { await run(); console.log(`ok   ${name}`); }
    catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
const { rows: [{ version }] } = await db.query('select version()');
console.log(`${Object.keys(tests).length - failed}/${Object.keys(tests).length} passed on ${version.split(' on ')[0]}`);
process.exit(failed ? 1 : 0);
