/**
 * Opens a printable copy of the user's own report, for them to send to an agency.
 * It holds only what the user typed, what the phone measured and what the AI answered. No sizes,
 * costs or repair methods are filled in, and it does not claim to be an official document.
 */
import { CIVIC_CATEGORIES, ticketNumber } from '@/src/lib/aduan';
import type { FullReport } from '@/src/lib/db/reports';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const URGENCY = { high: 'Tinggi', medium: 'Sederhana', low: 'Biasa' };
const time = (value: string | number) => new Date(value).toLocaleString('ms-MY', { dateStyle: 'long', timeStyle: 'short' });

export function aduanHtml(report: FullReport, baseUrl: string): string {
  const ai = report.ai_analysis;
  const ticket = ticketNumber(report);
  const link = `${baseUrl}/verify/${report.id}`;
  const box = (title: string, rows: [string, string | null | undefined][]) => {
    const filled = rows.filter(([, value]) => value);
    return filled.length ? `
    <div class="section-box">
        <div class="section-header">${escapeHtml(title)}</div>
        ${filled.map(([label, value]) => `<p><span class="meta-label">${escapeHtml(label)}</span><br>${escapeHtml(value!)}</p>`).join('\n        ')}
    </div>` : '';
  };

  return `<!DOCTYPE html>
<html lang="ms">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>Aduan ${ticket}</title>
    <style>
        @page { size: A4; margin: 15mm; }
        body {
            font-family: 'Helvetica Neue', Arial, sans-serif;
            color: #111827;
            background: #ffffff;
            margin: 0;
            padding: 20px;
            font-size: 12px;
            line-height: 1.5;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 3px solid #C5A367;
            padding-bottom: 12px;
            margin-bottom: 20px;
        }
        .logo-box {
            font-size: 24px;
            font-weight: 900;
            letter-spacing: -1px;
            color: #050507;
        }
        .logo-badge {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 1.5px;
            color: #C5A367;
            display: block;
        }
        .doc-title {
            text-align: right;
        }
        .doc-title h1 {
            font-size: 13px;
            margin: 0;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #111827;
        }
        .ticket-id {
            font-family: monospace;
            font-size: 13px;
            font-weight: bold;
            color: #B91C1C;
        }
        .meta-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 12px;
            background: #F9FAFB;
            border: 1px solid #E5E7EB;
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 20px;
        }
        .meta-item {
            display: flex;
            flex-direction: column;
        }
        .meta-label {
            font-size: 9px;
            font-weight: 700;
            text-transform: uppercase;
            color: #6B7280;
            letter-spacing: 0.5px;
        }
        .meta-value {
            font-size: 12px;
            font-weight: 700;
            color: #111827;
        }
        .section-box {
            border: 1px solid #D1D5DB;
            border-radius: 8px;
            padding: 14px;
            margin-bottom: 16px;
        }
        .section-header {
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #374151;
            border-bottom: 1px solid #E5E7EB;
            padding-bottom: 6px;
            margin-bottom: 10px;
        }
        .quote-box {
            background: #FEF3C7;
            border-left: 4px solid #D97706;
            padding: 10px 12px;
            font-style: italic;
            font-weight: 600;
            margin-bottom: 8px;
            border-radius: 0 6px 6px 0;
        }
        .analysis-box {
            background: #ECFDF5;
            border-left: 4px solid #059669;
            padding: 10px 12px;
            color: #065F46;
            font-weight: 600;
            border-radius: 0 6px 6px 0;
        }
        .check-box {
            border: 1px solid #C5A367;
            border-radius: 8px;
            padding: 12px 16px;
            margin-top: 24px;
            background: #FFFDF5;
        }
        .signature-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 40px;
            margin-top: 35px;
            padding-top: 15px;
        }
        .signature-line {
            border-top: 1px solid #9CA3AF;
            margin-top: 45px;
            text-align: center;
            font-size: 10px;
            font-weight: bold;
            color: #4B5563;
        }
        .footer-note {
            margin-top: 30px;
            text-align: center;
            font-size: 9px;
            color: #9CA3AF;
            border-top: 1px solid #F3F4F6;
            padding-top: 10px;
        }
        @media print {
            body { padding: 0; }
            .no-print { display: none; }
        }
    </style>
</head>
<body>
    <div class="header">
        <div>
            <div class="logo-box">NADI</div>
            <span class="logo-badge">Salinan aduan warga</span>
        </div>
        <div class="doc-title">
            <h1>Borang Aduan</h1>
            <div class="ticket-id">${ticket}</div>
        </div>
    </div>
    ${box('Aduan', [
      ['Tajuk', report.title],
      ['Kategori', CIVIC_CATEGORIES.find(c => c.id === report.category)?.label],
      ['Tarikh lapor', time(report.created_at)],
      ['Lokasi', `${report.area_name ? `${report.area_name}, ` : ''}${report.lat.toFixed(5)}, ${report.lng.toFixed(5)} (GPS telefon)`],
      ['Keutamaan', report.urgency && URGENCY[report.urgency]],
      ['Agensi berkaitan', report.agency],
    ])}
    ${box('Kenyataan pelapor', [
      ['Kata-kata asal', report.original_text],
      ['Pembetulan pelapor', report.user_correction],
      ['Hentakan dikesan telefon', report.detector_data?.z_drop_g !== undefined ? `${report.detector_data.z_drop_g.toFixed(1)} g` : null],
    ])}
    ${box('Bacaan AI, belum disahkan manusia', [
      ['Maksud', ai?.meaning],
      ['Terjemahan', ai?.translation],
      ['Apa yang nampak dalam gambar', ai?.photo_description],
      ['Tahap kerosakan', report.severity !== null ? `${report.severity} daripada 5` : null],
      ['Cadangan', ai?.repair_advice],
    ])}
    <div class="check-box">
        Status terkini: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a>
    </div>
    <div class="signature-grid">
        <div><div class="signature-line">Nama dan tandatangan pelapor</div></div>
        <div><div class="signature-line">Diterima oleh (agensi)</div></div>
    </div>
    <div class="footer-note">
        Dicetak dari NADI pada ${time(Date.now())}. NADI ialah projek pelajar, bukan agensi kerajaan. Dokumen ini bukan dokumen rasmi.
    </div>
</body>
</html>`;
}

/** False when the browser blocked the window. */
export function generateAduanPdf(report: FullReport): boolean {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.write(aduanHtml(report, window.location.origin));
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => printWindow.print(), 250);
  return true;
}
