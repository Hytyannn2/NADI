/**
 * Goods that residents need or offer. Anyone may read the list; only signed-in members see the contact.
 */
import { changed, run, type Db } from '@/src/lib/db/query';

const PUBLIC = 'id, kind, display_name, title, description, area, category, is_fulfilled, created_at';

export interface AidPost {
    id: string;
    kind: 'need' | 'offer';
    display_name: string;
    title: string;
    description: string;
    area: string;
    category: string;
    contact: string | null;
    is_fulfilled: boolean;
    created_at: string;
    is_mine: boolean;
}

export async function listAidPosts(db: Db, isSignedIn: boolean): Promise<AidPost[]> {
    const [posts, mine] = await Promise.all([
        run(db.from('aid_posts').select(isSignedIn ? `${PUBLIC}, contact` : PUBLIC)
            .order('created_at', { ascending: false }).limit(60)),
        isSignedIn ? run(db.rpc('my_aid_posts').select('id')) : [],
    ]);
    const own = new Set((mine as { id: string }[]).map(p => p.id));
    return (posts as unknown as AidPost[]).map(p => ({ ...p, contact: p.contact ?? null, is_mine: own.has(p.id) }));
}

export type NewAidPost = Pick<AidPost, 'kind' | 'display_name' | 'title' | 'description' | 'area' | 'category' | 'contact'>;

export const postAid = (db: Db, post: NewAidPost) => run(db.from('aid_posts').insert(post));
export const markAidFulfilled = (db: Db, id: string) =>
    changed(db.from('aid_posts').update({ is_fulfilled: true }).eq('id', id).select('id'));
export const deleteAidPost = (db: Db, id: string) => changed(db.from('aid_posts').delete().eq('id', id).select('id'));
