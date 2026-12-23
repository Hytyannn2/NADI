/**
 * Picks the dialect words that appear in one report, to help the AI translate it.
 * Words come from src/data/seed_lexicon.json plus the ones an officer approved.
 */
import seed from '@/src/data/seed_lexicon.json' with { type: 'json' };

const SEED: [string, string][] = Object.values(seed.dialect_map).flatMap(words => Object.entries(words as Record<string, string>));

// Residents can suggest words, so nothing that reads like an instruction may reach the AI
const PLAIN_WORDS = /^[\p{L}\p{N}\s',.!?()"-]{1,100}$/u;
const INSTRUCTIONS = /\b(ignore|system|instruction|prompt|bypass|jailbreak|assistant|user|rule|override|json)\b/i;
const isPlain = (text: string) => PLAIN_WORDS.test(text) && !INSTRUCTIONS.test(text);

const spaced = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim()} `;

/** Approved words win over the seed. Whole words only, so "tok" does not match "doktor". */
export function dialectWordsIn(text: string, approved: { dialect_text: string; meaning: string }[] = [], max = 60): Record<string, string> {
    const report = spaced(text);
    const found = new Map<string, string>();
    for (const [word, meaning] of [...SEED, ...approved.map(a => [a.dialect_text, a.meaning] as const)]) {
        if (word !== meaning && isPlain(word) && isPlain(meaning) && report.includes(spaced(word))) found.set(word.toLowerCase(), meaning.toLowerCase());
    }
    return Object.fromEntries([...found].slice(0, max));
}
