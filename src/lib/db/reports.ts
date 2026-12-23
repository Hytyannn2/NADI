/**
 * Complaints (Aduan) and pothole detections.
 *
 * Everyone sees a summary: category, status, area and a position rounded to about 100 m. The words,
 * photo and exact position go only to the sender and the complaints officers.
 */
import type { CivicCategory } from '@/src/lib/aduan';
import { changed, run, type Db } from '@/src/lib/db/query';

export type ReportStatus = 'pending' | 'verified' | 'resolved' | 'rejected';
export type Urgency = 'low' | 'medium' | 'high';

/** What the AI said about the text or the photo. Every field is missing when the AI did not answer. */
export interface ReportAi {
    meaning?: string;
    translation?: string;
    dialect?: string;
    damage?: string;
    photo_description?: string;
    repair_advice?: string;
    has_photo?: boolean;
}

export interface PublicReport {
    id: string;
    source: 'form' | 'detector';
    category: CivicCategory;
    status: ReportStatus;
    severity: number | null;
    urgency: Urgency | null;
    agency: string | null;
    area_name: string | null;
    lat_approx: number;
    lng_approx: number;
    confirmations: number;
    created_at: string;
}
export interface FullReport extends PublicReport {
    lat: number;
    lng: number;
    title: string;
    original_text: string | null;
    user_correction: string | null;
    ai_analysis: ReportAi | null;
    ai_confidence: number | null;
    detector_data: { z_drop_g?: number } | null;
}

const PUBLIC = 'id, source, category, status, severity, urgency, agency, area_name, lat_approx, lng_approx, confirmations, created_at';
// No photo: it can be megabytes, so it is loaded for one report at a time
const FULL = `${PUBLIC}, lat, lng, title, original_text, user_correction, ai_analysis, ai_confidence, detector_data`;

export const listPublicReports = (db: Db, statuses: ReportStatus[], limit = 100): Promise<PublicReport[]> =>
    run(db.from('reports').select(PUBLIC).in('status', statuses).order('created_at', { ascending: false }).limit(limit)) as Promise<PublicReport[]>;

export const listMyReports = (db: Db): Promise<FullReport[]> =>
    run(db.rpc('my_reports').select(FULL).order('created_at', { ascending: false })) as unknown as Promise<FullReport[]>;

/** Null when there is no such report, or it was rejected. */
export const getPublicReport = (db: Db, id: string): Promise<PublicReport | null> =>
    run(db.from('reports').select(PUBLIC).eq('id', id).maybeSingle()) as Promise<PublicReport | null>;

export async function getMyReportPhoto(db: Db, id: string): Promise<string | null> {
    const rows = await run(db.rpc('my_reports').select('photo').eq('id', id));
    return (rows as { photo: string | null }[])[0]?.photo ?? null;
}

export interface NewReport {
    source: PublicReport['source'];
    category: CivicCategory;
    lat: number;
    lng: number;
    title: string;
    severity?: number | null;
    urgency?: Urgency | null;
    agency?: string | null;
    /** PUBLIC: village or sub-district only, never a street or a house. */
    area_name?: string | null;
    original_text?: string | null;
    photo?: string | null;
    ai_analysis?: ReportAi | null;
    ai_confidence?: number | null;
    detector_data?: Record<string, number> | null;
}
export const sendReport = (db: Db, report: NewReport) => run(db.from('reports').insert(report));

export const correctReport = (db: Db, id: string, text: string) =>
    changed(db.from('reports').update({ user_correction: text }).eq('id', id).select('id'));
export const deleteReport = (db: Db, id: string) => changed(db.from('reports').delete().eq('id', id).select('id'));
