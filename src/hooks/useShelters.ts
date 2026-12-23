/**
 * The evacuation centres (PPS). The last good list is kept on the phone, because this list matters
 * most when the line is bad; `savedAt` then says how old that copy is.
 */
'use client';

import useSWR from 'swr';
import { listShelters, type Shelter } from '@/src/lib/db/flood';
import { messageOf } from '@/src/lib/db/query';
import { createClient } from '@/src/lib/supabase/client';

const COPY_KEY = 'nadi_shelters_copy';
const NONE: Shelter[] = [];

interface Loaded { shelters: Shelter[]; savedAt: string | null }

async function load(): Promise<Loaded> {
    try {
        const shelters = await listShelters(createClient());
        try { localStorage.setItem(COPY_KEY, JSON.stringify({ shelters, savedAt: new Date().toISOString() })); } catch {} // storage full
        return { shelters, savedAt: null };
    } catch (e) {
        const copy = JSON.parse(localStorage.getItem(COPY_KEY) ?? 'null') as Loaded | null;
        if (copy?.shelters?.length) return copy;
        throw e;
    }
}

export function useShelters() {
    const { data, error, isLoading, mutate } = useSWR('shelters', load, { revalidateOnFocus: false });
    return {
        shelters: data?.shelters ?? NONE,
        /** Set when this is the copy kept on the phone, not the current list. */
        savedAt: data?.savedAt ?? null,
        error: error ? messageOf(error) : null,
        isLoading,
        reload: () => mutate(),
    };
}
