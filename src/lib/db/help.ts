/**
 * Neighbour help: ask, accept, talk, finish. Not a rescue channel: danger to life goes to 999.
 * The phone number reaches only the asker and the volunteer who accepted.
 */
import { changed, run, type Db } from '@/src/lib/db/query';

const PUBLIC = 'id, display_name, need, area, tools_needed, people_needed, priority, status, created_at';

export interface HelpRequest {
    id: string;
    display_name: string;
    need: string;
    area: string;
    tools_needed: string | null;
    people_needed: number | null;
    priority: 'low' | 'medium' | 'high' | 'critical';
    status: 'open' | 'accepted' | 'completed';
    created_at: string;
    /** This person's part in it; null for everyone else's requests. */
    my_role: 'asker' | 'volunteer' | null;
    /** Only for the two people involved. */
    phone: string | null;
}

/** Open and accepted requests, with this person's own marked. */
export async function listHelpRequests(db: Db, userId: string): Promise<HelpRequest[]> {
    const [all, mine] = await Promise.all([
        run(db.from('help_requests').select(PUBLIC).neq('status', 'completed')
            .order('created_at', { ascending: false }).limit(100)),
        run(db.rpc('my_help_requests').select(`${PUBLIC}, phone, posted_by`).neq('status', 'completed')),
    ]);
    const own = new Map((mine as (HelpRequest & { posted_by: string })[]).map(({ posted_by, ...r }) =>
        [r.id, { ...r, my_role: posted_by === userId ? 'asker' as const : 'volunteer' as const }]));
    const others = (all as HelpRequest[]).filter(r => !own.has(r.id)).map(r => ({ ...r, my_role: null, phone: null }));
    return [...own.values(), ...others];
}

export interface NewHelpRequest {
    display_name: string;
    need: string;
    area: string;
    phone: string;
    tools_needed: string | null;
    people_needed: number | null;
    priority: HelpRequest['priority'];
}
export const askForHelp = (db: Db, request: NewHelpRequest) => run(db.from('help_requests').insert(request));

export const acceptHelpRequest = (db: Db, id: string) => run(db.rpc('accept_help_request', { p_id: id }));
export const completeHelpRequest = (db: Db, id: string) => run(db.rpc('complete_help_request', { p_id: id }));
export const releaseHelpRequest = (db: Db, id: string) => run(db.rpc('release_help_request', { p_id: id }));
export const cancelHelpRequest = (db: Db, id: string) => changed(db.from('help_requests').delete().eq('id', id).select('id'));

export interface HelpMessage { id: string; sender_id: string; body: string; created_at: string }

export const listHelpMessages = (db: Db, requestId: string): Promise<HelpMessage[]> =>
    run(db.from('help_messages').select('id, sender_id, body, created_at').eq('request_id', requestId).order('created_at'));

export const sendHelpMessage = (db: Db, requestId: string, body: string): Promise<HelpMessage> =>
    run(db.from('help_messages').insert({ request_id: requestId, body }).select('id, sender_id, body, created_at').single());
