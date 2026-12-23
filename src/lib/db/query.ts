/**
 * How NADI talks to the database.
 *
 * Every call goes through run() or changed(), so a failure is always thrown with a message a
 * resident can read. It can never be mistaken for "nothing there".
 *
 * Who may do what is decided by the database (supabase/v2), not here. Screens call these files
 * directly; an API route exists only when a secret key or an outside service is needed.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type Db = SupabaseClient;

export interface QueryError { message: string; code?: string }

// Messages raised by the database functions and triggers in supabase/v2
const KNOWN: Record<string, string> = {
    daily_limit_reached: 'Had harian sudah dicapai. Cuba lagi esok.',
    too_many_active: 'Anda sedang membantu 3 permohonan. Siapkan atau lepaskan satu dahulu.',
    not_available: 'Permohonan ini sudah diambil, selesai atau dibatalkan.',
    not_allowed: 'Akaun anda tiada kebenaran untuk tindakan ini.',
    not_found: 'Rekod tidak dijumpai, atau sudah disemak.',
};

export function explain(error: QueryError): string {
    const code = error.code ?? '';
    if (KNOWN[error.message]) return KNOWN[error.message];
    if (code === '42501') return KNOWN.not_allowed;
    if (/^PGRST30\d$/.test(code)) return 'Sesi anda sudah tamat. Log masuk semula.';
    // 22xxx: wrong format. 23502 and 23514: missing, or outside what the table accepts.
    if (/^22/.test(code) || code === '23502' || code === '23514') return 'Maklumat tidak lengkap atau tidak sah. Semak borang dan cuba lagi.';
    if (/fetch|network|load failed/i.test(error.message)) return 'Tiada sambungan. Semak internet dan cuba lagi.';
    return 'Pangkalan data tidak dapat dihubungi. Cuba lagi sebentar.';
}

export class DbError extends Error {
    constructor(cause: QueryError) {
        super(explain(cause), { cause });
        this.name = 'DbError';
    }
}

/** Runs a query and returns its data, or throws a DbError. */
export async function run<T>(query: PromiseLike<{ data: T; error: QueryError | null }>): Promise<NonNullable<T>> {
    const { data, error } = await query;
    if (error) {
        console.error('[db]', error.code || 'no answer', error.message);
        throw new DbError(error);
    }
    return data as NonNullable<T>;
}

/** For updates and deletes ending in .select('id'): a rule that hides the row gives 0 rows, not an error. */
export async function changed(query: PromiseLike<{ data: { id: string }[] | null; error: QueryError | null }>): Promise<void> {
    const rows = await run(query);
    if (!rows.length) throw new DbError({ message: 'not_found' });
}

/** The message to show for any thrown error. */
export const messageOf = (error: unknown): string =>
    error instanceof Error && error.message ? error.message : 'Ralat tidak diketahui. Cuba lagi.';
