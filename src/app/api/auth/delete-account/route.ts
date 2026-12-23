/**
 * Deletes the signed-in person's account. Needs the secret key: only Supabase's admin API can do it.
 * Everything they posted goes with it, because every table points to auth.users with "on delete cascade".
 */
import { NextResponse } from 'next/server';
import { requireUser, route, serverDb } from '@/src/lib/server/api';

export const POST = route(async request => {
    const user = await requireUser(request);
    const { error } = await serverDb().auth.admin.deleteUser(user.id);
    if (error) throw error;
    return NextResponse.json({ success: true });
});
