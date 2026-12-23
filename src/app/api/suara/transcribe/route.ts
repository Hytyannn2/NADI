/**
 * Turns a voice recording into text with Whisper on Groq. The recording is not stored by NADI.
 * Silence is an empty `text` with isSilence; a failure is an error, never "nothing was said".
 */
import { NextResponse } from 'next/server';
import { firstThatWorks, groq } from '@/src/lib/server/ai';
import { ApiError, limit, requireUser, route } from '@/src/lib/server/api';
import { isWhisperHallucination } from '@/src/lib/speech/whisperHallucinations';

// Example sentences in the style we expect, so Whisper keeps Kelantanese words as spoken
const KELANTAN_PRIME =
    'Laporan kerosakan jalan, lubang bahaya, parit longkang tersumbat, lampu padam, pokok tumbang. ' +
    'Kawe nok royak masalah dekat kawase sini.';

export const POST = route(async request => {
    const user = await requireUser(request);
    limit('suara-transcribe', user.id, 5);
    const file = (await request.formData().catch(() => null))?.get('file');
    if (!(file instanceof File)) throw new ApiError(400, 'Fail audio diperlukan.');
    if (file.size > 25 * 1024 * 1024) throw new ApiError(413, 'Saiz audio melebihi 25 MB.');

    const client = groq();
    const result = await firstThatWorks(['whisper-large-v3', 'whisper-large-v3-turbo'], model =>
        client.audio.transcriptions.create({
            file, model, prompt: KELANTAN_PRIME, language: 'ms', response_format: 'verbose_json', temperature: 0,
        // verbose_json adds fields that the SDK's type does not declare
        }) as Promise<{ text?: string; segments?: { no_speech_prob?: number }[] }>);

    const text = result.text?.trim() ?? '';
    const isSilence = !text || isWhisperHallucination(text)
        || Boolean(result.segments?.length && result.segments.every(s => (s.no_speech_prob ?? 0) > 0.6));
    return NextResponse.json({ success: true, text: isSilence ? '' : text, isSilence });
});
