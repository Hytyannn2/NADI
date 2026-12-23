/** The Groq client, and one place that turns its failures into honest answers. */
import Groq from 'groq-sdk';
import { ApiError } from '@/src/lib/server/api';

export function groq(): Groq {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
        console.error('[ai] GROQ_API_KEY is not set');
        throw new ApiError(503, 'AI belum disediakan pada pelayan.');
    }
    return new Groq({ apiKey, timeout: 12_000, maxRetries: 0 });
}

/** Tries each model in turn, because Groq retires models without much notice. */
export async function firstThatWorks<T>(models: string[], ask: (model: string) => Promise<T>): Promise<T> {
    for (const model of models) {
        try {
            return await ask(model);
        } catch (e) {
            console.error(`[ai] ${model}:`, e instanceof Error ? e.message : e);
            if (e instanceof Groq.APIError && e.status === 429) throw new ApiError(429, 'AI sedang sibuk. Cuba lagi sebentar.', { 'Retry-After': '30' });
        }
    }
    throw new ApiError(502, 'AI tidak memberi jawapan. Cuba lagi sebentar.');
}

/** The JSON object in a model's answer. Throws when there is none. */
export function jsonFrom(answer: string | null | undefined): Record<string, unknown> {
    return JSON.parse(answer?.match(/\{[\s\S]*\}/)?.[0] ?? 'no JSON in the answer');
}

/** Model output is untrusted: a trimmed string within bounds, or undefined. */
export const bounded = (value: unknown, max: number): string | undefined =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
