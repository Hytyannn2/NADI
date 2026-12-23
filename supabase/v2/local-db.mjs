/**
 * The v2 database on an empty Postgres (PGlite: the real engine, in memory), for tests and local work.
 *
 * Only Supabase's own parts are stood in for: the auth schema, the API roles and the Realtime
 * publication. Table grants start wide open, as on a Supabase project, so a missing revoke shows up.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = new URL('./', import.meta.url);

export async function openDb() {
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
        as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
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
    return db;
}

export const personId = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Runs fn(tx) the way the API would: as that role, with that person's token claims. */
export function actAs(db, role, userId, fn) {
    const claims = role === 'authenticated' ? JSON.stringify({ sub: userId, role }) : '{}';
    return db.transaction(async tx => {
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
        await tx.exec(`set local role ${role}`);
        return fn(tx);
    });
}
