import { LegalText } from '@sora/client';
import { GA_ID, META_PIXEL_ID, analyticsConfigured } from '../analytics';

/**
 * Tracking section of the privacy policy. It lives here, not in the admin-editable text, so it always
 * matches the tools that are really switched on in this build.
 */
export function AnalyticsPolicy() {
  if (!analyticsConfigured) return null;
  const tools = [
    GA_ID && '- Google Analytics (Google): menghitung kunjungan dan melihat halaman mana yang berguna.',
    META_PIXEL_ID && '- Meta Pixel (Meta: Facebook dan Instagram): mengukur hasil iklan kami dan menampilkan iklan yang lebih sesuai.',
  ].filter(Boolean);
  return (
    <div className="mt-4">
      <LegalText
        body={`## Cookie dan statistik kunjungan
Hanya bila Anda menekan "Setuju" pada pemberitahuan cookie, kami memakai:
${tools.join('\n')}

Yang dikirim: halaman yang dibuka, asal kunjungan (misalnya iklan atau media sosial), jenis perangkat dan browser, perkiraan lokasi, serta tindakan seperti mendaftar, mengirim request, menambah ke keranjang, membuat pesanan (termasuk nilainya), dan membuka WhatsApp. Penyedia layanan ini juga menerima alamat IP Anda, dan datanya dapat diproses di luar Indonesia.

Kami tidak mengirim nama, email, nomor WhatsApp, alamat, nomor pesanan, atau bukti pembayaran Anda ke layanan ini.

Anda bisa mengubah pilihan kapan saja lewat "Pengaturan cookie" di bagian bawah website.`}
      />
    </div>
  );
}
