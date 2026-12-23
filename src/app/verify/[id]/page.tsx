/**
 * Public status of one complaint: the page a printed ticket links to.
 * Shows only the public summary. It says what NADI has on record, not that a document is genuine.
 */
import Link from 'next/link';
import { AlertOctagon, ArrowLeft, CheckCircle2, MapPin, SearchX } from 'lucide-react';
import { CIVIC_CATEGORIES, ticketNumber } from '@/src/lib/aduan';
import { getPublicReport, type PublicReport } from '@/src/lib/db/reports';
import { formatReportExact } from '@/src/lib/format';
import { publicDb } from '@/src/lib/server/api';

const STATUS = {
  pending: 'Belum disemak', verified: 'Sudah disemak pegawai NADI', resolved: 'Selesai', rejected: 'Ditolak',
};

async function find(id: string): Promise<PublicReport | null | 'failed'> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  // "Could not look" must not read as "there is no such report"
  return getPublicReport(publicDb(), id).catch(() => 'failed' as const);
}

export default async function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const report = await find((await params).id);

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-xl bg-zinc-900/90 border border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-60 h-60 bg-[#C5A367]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center justify-between mb-6 pb-4 border-b border-zinc-800">
          <Link href="/" className="flex items-center gap-2 text-xs text-zinc-400 hover:text-white transition-colors">
            <ArrowLeft className="w-4 h-4" /> Kembali ke Utama
          </Link>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#C5A367]/15 text-[#C5A367] border border-[#C5A367]/30 uppercase tracking-widest">
            Status Aduan
          </span>
        </div>

        {report === 'failed' ? (
          <div role="alert" className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-start gap-3">
            <AlertOctagon className="w-6 h-6 text-red-500 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-sm font-bold text-red-300">Rekod tidak dapat disemak sekarang</h1>
              <p className="text-xs text-red-200 mt-1 leading-relaxed">Pangkalan data NADI tidak menjawab. Cuba lagi sebentar.</p>
            </div>
          </div>
        ) : !report ? (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
            <SearchX className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-sm font-bold text-amber-300">Tiada rekod aduan ini</h1>
              <p className="text-xs text-amber-100 mt-1 leading-relaxed">Pautan mungkin salah, atau aduan sudah dipadam atau ditolak.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-sm font-bold text-emerald-300">Aduan ini ada dalam rekod NADI</h1>
                <p className="text-xs text-emerald-100 mt-1 leading-relaxed">Bandingkan butiran di bawah dengan tiket. Halaman ini tidak mengesahkan bahawa salinan bercetak itu tulen.</p>
              </div>
            </div>
            <dl className="space-y-3 bg-zinc-950/60 p-5 rounded-2xl border border-zinc-800/80 text-xs">
              {[
                ['Tiket', ticketNumber(report)],
                ['Jenis', CIVIC_CATEGORIES.find(c => c.id === report.category)?.label],
                ['Status', STATUS[report.status]],
                ['Dilaporkan', formatReportExact(report.created_at)],
                ['Kawasan', report.area_name ?? `Sekitar ${report.lat_approx}, ${report.lng_approx}`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4">
                  <dt className="text-zinc-400 flex items-center gap-1">{label === 'Kawasan' && <MapPin className="w-3.5 h-3.5" />}{label}</dt>
                  <dd className="font-bold text-right text-zinc-100">{value}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
    </div>
  );
}
