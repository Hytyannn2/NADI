/**
 * The officer page. The database checks the role on every call and writes the audit log itself,
 * so an action without a trace is not possible.
 */
import { listShelters, type Shelter } from '@/src/lib/db/flood';
import { run, type Db } from '@/src/lib/db/query';
import type { FullReport } from '@/src/lib/db/reports';

export type OfficerRole = 'super_admin' | 'bencana_officer' | 'infra_officer';
export type Queue = 'shelter_corrections' | 'help_requests' | 'aid_posts' | 'reports' | 'dialect_corrections';
export type ReviewAction = 'approve' | 'reject' | 'verify' | 'resolve' | 'hide' | 'show';

export const decide = (db: Db, queue: Queue, id: string, action: ReviewAction, note: string | null) =>
    run(db.rpc('officer_review', { p_queue: queue, p_id: id, p_action: action, p_note: note }));

export interface PinSuggestion {
    id: string; shelter_id: string; lat: number; lng: number; notes: string | null; created_at: string;
    shelter: Shelter | undefined;
}
export type OfficerReport = FullReport & { photo: string | null };
export interface WordSuggestion { id: string; dialect_text: string; meaning: string; region: string; created_at: string }
export interface Post { id: string; queue: 'help_requests' | 'aid_posts'; name: string; text: string; area: string; created_at: string }
export interface AuditEntry { id: number; action: string; target_table: string; target_id: string; details: { note?: string } | null; created_at: string }

/** Null means this role does not handle that queue. */
export interface OfficerData {
    pins: PinSuggestion[] | null;
    posts: Post[] | null;
    reports: OfficerReport[] | null;
    words: WordSuggestion[] | null;
    audit: AuditEntry[];
}

export async function loadOfficerData(db: Db, role: OfficerRole): Promise<OfficerData> {
    const forFlood = role !== 'infra_officer';
    const forReports = role !== 'bencana_officer';
    const [pins, shelters, help, aid, reports, words, audit] = await Promise.all([
        forFlood ? run(db.from('shelter_corrections').select('id, shelter_id, lat, lng, notes, created_at')
            .eq('status', 'pending').order('created_at').limit(100)) : null,
        forFlood ? listShelters(db) : [],
        forFlood ? run(db.from('help_requests').select('id, display_name, need, area, created_at')
            .neq('status', 'completed').order('created_at', { ascending: false }).limit(50)) : [],
        forFlood ? run(db.from('aid_posts').select('id, display_name, title, description, area, created_at')
            .eq('is_fulfilled', false).order('created_at', { ascending: false }).limit(50)) : [],
        forReports ? run(db.rpc('officer_reports')
            .select('id, source, category, status, severity, urgency, agency, area_name, lat, lng, title, original_text, user_correction, ai_analysis, ai_confidence, detector_data, confirmations, created_at, photo')
            .in('status', ['pending', 'verified']).order('created_at', { ascending: false }).limit(50)) : null,
        forReports ? run(db.from('dialect_corrections').select('id, dialect_text, meaning, region, created_at')
            .eq('status', 'pending').order('created_at').limit(100)) : null,
        run(db.from('audit_log').select('id, action, target_table, target_id, details, created_at')
            .order('created_at', { ascending: false }).limit(20)),
    ]);
    const byId = new Map(shelters.map(s => [s.id, s]));
    return {
        pins: pins && (pins as Omit<PinSuggestion, 'shelter'>[]).map(p => ({ ...p, shelter: byId.get(p.shelter_id) })),
        posts: forFlood ? [
            ...help.map(r => ({ id: r.id, queue: 'help_requests' as const, name: r.display_name, text: r.need, area: r.area, created_at: r.created_at })),
            ...aid.map(r => ({ id: r.id, queue: 'aid_posts' as const, name: r.display_name, text: `${r.title}. ${r.description}`, area: r.area, created_at: r.created_at })),
        ] : null,
        reports: reports as OfficerReport[] | null,
        words: words as WordSuggestion[] | null,
        audit: audit as AuditEntry[],
    };
}
