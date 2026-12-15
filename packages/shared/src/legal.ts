import { z } from 'zod';
import { cleanText } from './schemas';

/** Customer-facing policy pages. Texts live in settings/legal (editable by Super Admin), never in code paths that decide policy. */
export const LEGAL_PAGES = ['terms', 'privacy', 'refund', 'prohibited'] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

export const LEGAL_SLUGS: Record<LegalPage, string> = {
  terms: 'syarat-layanan',
  privacy: 'kebijakan-privasi',
  refund: 'refund-dan-pembatalan',
  prohibited: 'barang-terlarang',
};

export const LEGAL_LABELS: Record<LegalPage, string> = {
  terms: 'Syarat layanan',
  privacy: 'Kebijakan privasi',
  refund: 'Refund & pembatalan',
  prohibited: 'Barang terlarang',
};

export function legalPageFromSlug(slug: string): LegalPage | null {
  return (Object.entries(LEGAL_SLUGS).find(([, s]) => s === slug)?.[0] as LegalPage | undefined) ?? null;
}

const body = z.string().max(40_000).transform(cleanText).pipe(z.string().min(20, 'Isi halaman terlalu pendek').max(20_000));

const page = z.object({ title: z.string().max(200).transform(cleanText).pipe(z.string().min(3).max(100)), body });

export const legalSettingsSchema = z.object({
  pages: z.object({ terms: page, privacy: page, refund: page, prohibited: page }),
});
export type LegalSettings = z.output<typeof legalSettingsSchema>;

/**
 * Text format (kept tiny on purpose, rendered as React elements, never as HTML):
 *   "## Judul"   heading
 *   "- item"     bullet
 *   blank line   new paragraph
 *   {{businessName}} {{whatsapp}} {{email}} {{website}}  filled from Setting Umum
 *   [[...]]      marks text the owner still has to fill in (shown highlighted)
 */
export type LegalBlock = { type: 'h'; text: string } | { type: 'p'; text: string } | { type: 'ul'; items: string[] };

export function parseLegal(text: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let para: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') });
    para = [];
    if (list) blocks.push({ type: 'ul', items: list });
    list = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
    } else if (line.startsWith('## ')) {
      flush();
      blocks.push({ type: 'h', text: line.slice(3).trim() });
    } else if (line.startsWith('- ')) {
      if (para.length) {
        blocks.push({ type: 'p', text: para.join(' ') });
        para = [];
      }
      (list ??= []).push(line.slice(2).trim());
    } else {
      if (list) {
        blocks.push({ type: 'ul', items: list });
        list = null;
      }
      para.push(line);
    }
  }
  flush();
  return blocks;
}

export function fillLegalPlaceholders(text: string, v: { businessName: string; whatsapp: string; email: string; website: string }): string {
  return text
    .replaceAll('{{businessName}}', v.businessName || '[[nama usaha]]')
    .replaceAll('{{whatsapp}}', v.whatsapp || '[[nomor WhatsApp]]')
    .replaceAll('{{email}}', v.email || '[[email]]')
    .replaceAll('{{website}}', v.website || '[[alamat website]]');
}

/** Splits "a [[b]] c" into segments so the UI can highlight what still needs filling in. */
export function splitTodo(text: string): { text: string; todo: boolean }[] {
  return text
    .split(/(\[\[[^\]]*\]\])/)
    .filter(Boolean)
    .map((s) => (s.startsWith('[[') && s.endsWith(']]') ? { text: s.slice(2, -2), todo: true } : { text: s, todo: false }));
}

/** First drafts, written from the decisions Awan approved (docs/DECISIONS.md). Not legal advice: review before launch. */
export const DEFAULT_LEGAL: LegalSettings = {
  pages: {
    terms: {
      title: 'Syarat layanan',
      body: `{{businessName}} adalah jasa titip beli (jastip) produk dari Jepang ke Indonesia. Dengan mendaftar dan mengirim request, Anda menyetujui syarat berikut.

## Cara kerja layanan
- Anda mengirim link dan detail produk. Kami meninjau request lalu mengirim penawaran harga.
- Penawaran merinci harga produk, kurs, biaya jasa, ongkir domestik Jepang, dan estimasi ongkos kargo sampai Indonesia.
- Kami baru membeli produk setelah Anda menyetujui penawaran dan pembayaran Anda terverifikasi.

## Harga dan pembayaran
- Pembayaran dilakukan lunas di depan: harga produk ditambah estimasi ongkos kargo.
- Penawaran berlaku sampai batas waktu yang tertulis di penawaran, karena kurs yen bisa berubah. Penawaran yang lewat batas waktu tidak berlaku lagi; kami bisa mengirim penawaran baru dengan kurs terbaru.
- Pembayaran diverifikasi manual oleh tim kami. Bukti transfer yang Anda unggah belum berarti pembayaran diterima.
- Ongkos kargo sudah termasuk bea masuk dan pajak impor Indonesia.
- Ongkir kurir dari kota kedatangan ke alamat Anda dibayar langsung ke kurir atau COD, tidak lewat kami.

## Berat aktual dan selisih ongkos kargo
- Ongkos kargo di penawaran dihitung dari estimasi berat. Setiap pesanan dikemas dan ditimbang sendiri, berat tertagih dibulatkan ke atas per 0,1 kg dengan minimum 1 kg per pesanan.
- Pengiriman Hemat (bila ditawarkan): barang dikeluarkan dari kardus toko dan dikemas ulang. Ongkos kargo dihitung dari berat asli paket setelah dikemas ulang, termasuk bahan packing, dibulatkan ke atas per 0,1 kg dengan minimum 0,5 kg per pesanan. Barang yang kardusnya harus utuh, seperti figure, tidak bisa dikirim Hemat.
- Jika ongkos kargo aktual lebih mahal lebih dari 5% dari estimasi, Anda akan diminta menyetujui dan membayar seluruh selisihnya sebelum paket dikirim.
- Jika lebih murah, harga tetap sesuai penawaran.

## Pemeriksaan barang
Barang diperiksa kondisi fisiknya saat tiba di gudang Jepang. Jika ada masalah, kami mengirim foto lewat WhatsApp dan Anda memilih: kirim apa adanya, retur ke toko, atau refund. Kami tidak menjamin keaslian barang dari penjual pihak ketiga yang Anda pilih.

## Estimasi waktu
Waktu tiba tergantung penjual, jadwal kargo, dan proses di Indonesia. Kami memberi estimasi, bukan tanggal pasti.

## Barang terlarang
Kami tidak memproses barang yang ada di daftar barang terlarang. Lihat halaman Barang terlarang.

## Refund dan pembatalan
Lihat halaman Refund & pembatalan.

## Kontak
WhatsApp {{whatsapp}}, email {{email}}.

[[Tambahkan nama badan usaha, alamat, dan hukum yang berlaku bila perlu.]]`,
    },
    privacy: {
      title: 'Kebijakan privasi',
      body: `Kebijakan ini menjelaskan data apa yang dikumpulkan {{businessName}} dan bagaimana data itu dipakai.

## Data yang kami kumpulkan
- Data akun: nama, email, nomor WhatsApp, dan alamat pengiriman.
- Data pesanan: link dan detail produk, foto yang Anda unggah, penawaran, dan riwayat status.
- Data pembayaran: bukti transfer, nama pengirim, dan jumlah. Kami tidak menyimpan PIN, password bank, atau data kartu.
- Data teknis: alamat IP dan catatan akses untuk keamanan.

## Untuk apa data dipakai
- Memproses pesanan: membeli, mengirim, dan menghubungi Anda soal pesanan.
- Memverifikasi pembayaran dan mengembalikan dana bila ada refund.
- Mencegah penyalahgunaan dan menjaga keamanan akun.
- Memenuhi kewajiban pencatatan keuangan dan hukum.

## Dengan siapa data dibagikan
- Mitra kargo dan kurir: nama, nomor telepon, dan alamat untuk pengiriman.
- Penyedia layanan teknologi yang kami pakai untuk menjalankan website (hosting dan database).
Kami tidak menjual data Anda.

## Penyimpanan
Data pesanan dan pembayaran disimpan selama diperlukan untuk layanan dan pencatatan keuangan. [[Tentukan lama penyimpanan, misalnya 5 tahun untuk catatan keuangan.]]

## Hak Anda
Anda bisa meminta salinan, perbaikan, atau penghapusan data akun dengan menghubungi kami. Catatan transaksi yang wajib disimpan untuk keperluan keuangan tidak bisa dihapus.

## Kontak
WhatsApp {{whatsapp}}, email {{email}}.`,
    },
    refund: {
      title: 'Refund & pembatalan',
      body: `## Pembatalan
- Sebelum ada penawaran, Anda bisa membatalkan request sendiri dari halaman pesanan.
- Setelah penawaran dikirim, Anda bisa menolak penawaran tanpa biaya selama belum membayar.
- Setelah membayar tetapi sebelum produk dibeli, hubungi kami lewat WhatsApp; dana dikembalikan penuh.
- Setelah produk dibeli, pesanan tidak bisa dibatalkan, kecuali barang bermasalah (lihat di bawah).

## Kapan dana dikembalikan
- Produk habis di toko: harga produk itu dikembalikan penuh.
- Barang bermasalah saat diperiksa di gudang dan Anda memilih retur atau refund: harga produk itu dikembalikan.
- Pembayaran lebih dari tagihan: kelebihannya dikembalikan.

## Cara refund
- Refund dibayar dalam Rupiah sebesar dana yang tercatat diterima, tanpa potongan.
- Refund ditransfer manual oleh tim keuangan ke rekening atas nama Anda. Bukti transfer bisa dilihat di halaman pesanan.
- Refund boleh sebagian, misalnya hanya untuk satu produk dalam pesanan.
- [[Tentukan target waktu refund, misalnya maksimal 7 hari kerja setelah disetujui.]]

## Pertanyaan
Hubungi kami lewat WhatsApp {{whatsapp}}.`,
    },
    prohibited: {
      title: 'Barang terlarang',
      body: `Barang berikut tidak bisa kami proses, karena dilarang atau dibatasi aturan penerbangan, kargo, atau impor Indonesia. Kalau produk dalam request Anda termasuk di sini, kami beri tahu saat meninjau request.

[[Draf umum. Sesuaikan dengan daftar resmi dari mitra kargo.]]

## Dilarang
- Senjata, replika senjata, amunisi, dan bahan peledak, termasuk kembang api.
- Narkotika, obat keras, dan obat resep.
- Barang palsu atau tiruan merek.
- Cairan dan gas mudah terbakar: parfum dalam jumlah besar, aerosol, korek api, bensin.
- Baterai lithium lepas atau power bank.
- Makanan segar, daging, tanaman, benih, dan hewan.
- Uang tunai, emas batangan, dan barang berharga sejenis.
- Barang pornografi dan barang lain yang dilarang hukum Indonesia.

## Dibatasi (perlu dicek dulu)
- Elektronik dengan baterai terpasang.
- Kosmetik, skincare, dan suplemen.
- Makanan kemasan.
- Barang dalam jumlah banyak yang terlihat seperti untuk dijual kembali.`,
    },
  },
};
