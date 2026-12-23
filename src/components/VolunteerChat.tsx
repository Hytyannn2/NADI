/**
 * Messages between the person who asked for help and the volunteer who accepted.
 * The database lets only those two read or send (supabase/v2/003_help.sql).
 */
'use client';
import { useState, useRef, useEffect, useMemo } from 'react';
import useSWR from 'swr';
import { Send, X } from 'lucide-react';
import { motion } from 'motion/react';
import { createClient } from '@/src/lib/supabase/client';
import { useAuth } from '@/src/context/AuthContext';
import { useTheme } from '@/src/context/ThemeContext';
import { listHelpMessages, sendHelpMessage } from '@/src/lib/db/help';
import { messageOf } from '@/src/lib/db/query';

export default function VolunteerChat({ requestId, title, onClose }: { requestId: string; title: string; onClose: () => void }) {
    const supabase = useMemo(() => createClient(), []);
    const { user } = useAuth();
    const { formatTime } = useTheme();
    const [input, setInput] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [sendError, setSendError] = useState('');
    const scrollRef = useRef<HTMLDivElement>(null);

    // Realtime makes new messages quick; asking every 15 seconds keeps the chat right when it drops
    const { data: messages, error, mutate } = useSWR(['help-chat', requestId], () => listHelpMessages(supabase, requestId), { refreshInterval: 15_000 });

    useEffect(() => {
        const channel = supabase.channel(`help_${requestId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'help_messages', filter: `request_id=eq.${requestId}` }, () => mutate())
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [requestId, supabase, mutate]);

    useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages]);

    const send = async () => {
        const text = input.trim();
        if (!text || isSending) return;
        setIsSending(true);
        setSendError('');
        try {
            await sendHelpMessage(supabase, requestId, text);
            setInput('');
            mutate();
        } catch (e) {
            // The text stays in the box, so nothing is lost
            setSendError(`Mesej tidak dihantar. ${messageOf(e)}`);
        } finally {
            setIsSending(false);
        }
    };

    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-black/90 backdrop-blur-xl flex items-end justify-center"
        >
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                className="w-full max-w-md h-[70vh] bg-[#0A0A0C] border-t border-x border-zinc-800 rounded-t-3xl flex flex-col"
            >
                <div className="flex items-center justify-between p-4 border-b border-zinc-800">
                    <div>
                        <h3 className="text-sm font-bold text-white">{title}</h3>
                        <p className="text-[8px] font-bold uppercase tracking-widest text-[#10B981]">● Sembang Sukarelawan</p>
                    </div>
                    <button onClick={onClose} aria-label="Tutup sembang" className="p-2 text-zinc-500 hover:text-white"><X className="w-5 h-5" /></button>
                </div>

                <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
                    {error && <p role="alert" className="text-xs text-red-300 text-center">Mesej tidak dapat dimuatkan. {messageOf(error)}</p>}
                    {!error && !messages && <p className="text-xs text-zinc-400 text-center">Memuatkan mesej...</p>}
                    {messages?.length === 0 && <p className="text-xs text-zinc-400 text-center">Belum ada mesej.</p>}
                    {messages?.map(m => {
                        const mine = m.sender_id === user?.id;
                        return (
                            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                                <div className={`max-w-[80%] px-4 py-3 rounded-2xl text-sm break-words ${
                                    mine ? 'bg-[#C5A367]/15 text-zinc-200 border border-[#C5A367]/20 rounded-br-md'
                                        : 'bg-[#121214] text-zinc-300 border border-zinc-800 rounded-bl-md'
                                }`}>
                                    {m.body}
                                    <span className="block text-[10px] text-zinc-400 mt-1">{formatTime(m.created_at)}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {sendError && <p role="alert" className="px-4 pb-2 text-xs text-red-300">{sendError}</p>}
                <form onSubmit={e => { e.preventDefault(); send(); }} className="p-3 border-t border-zinc-800 flex gap-2">
                    <input value={input} onChange={e => setInput(e.target.value)} placeholder="Tulis mesej di sini..." aria-label="Mesej" maxLength={2000}
                        className="flex-1 bg-[#121214] border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-600 outline-none" />
                    <button type="submit" disabled={!input.trim() || isSending} aria-label="Hantar"
                        className="px-4 bg-gradient-to-r from-[#C5A367] to-[#B8860B] text-[#0A0A0C] rounded-xl disabled:opacity-30"
                    ><Send className="w-4 h-4" /></button>
                </form>
            </motion.div>
        </motion.div>
    );
}
