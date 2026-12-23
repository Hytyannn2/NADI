/**
 * Dialect words that residents teach NADI. The AI sees a word only after an officer approves it.
 */
import { run, type Db } from '@/src/lib/db/query';

export const listApprovedWords = (db: Db): Promise<{ dialect_text: string; meaning: string }[]> =>
    run(db.from('dialect_corrections').select('dialect_text, meaning').eq('status', 'approved')
        .order('created_at', { ascending: false }).limit(1000));

/** Sends the whole sentence, plus each word pair when both sentences have the same number of words. */
export function suggestMeaning(db: Db, dialectText: string, meaning: string, region = 'kelantan') {
    const clean = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
    const [from, to] = [clean(dialectText), clean(meaning)];
    const pairs = new Map([[from, to]]);
    const [a, b] = [from.split(' '), to.split(' ')];
    if (a.length === b.length) a.forEach((word, i) => { if (word !== b[i]) pairs.set(word, b[i]); });
    return run(db.from('dialect_corrections').insert(
        [...pairs].map(([dialect_text, meaningText]) => ({ dialect_text, meaning: meaningText, region: region.slice(0, 20) }))
    ));
}
