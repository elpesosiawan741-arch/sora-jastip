import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cx, WhatsAppIcon } from '@sora/client';
import { whatsappLink } from '@sora/shared';
import { Journey } from '../components/journey/Journey';
import { PriceEstimator } from '../components/PriceEstimator';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { WhatsAppFloat } from '../components/WhatsAppFloat';
import { usePublicSettings } from '../usePublicSettings';
import { ProductCard, useCatalog } from './Store';

const btnBase = 'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-900';
const btnOutline = cx(btnBase, 'bg-white/70 px-6 py-3.5 text-base text-ink-900 ring-1 ring-inset ring-ink-300 hover:bg-white hover:ring-ink-900');

const heading = 'font-serif text-3xl font-bold leading-tight text-ink-900 text-balance sm:text-5xl sm:leading-[1.1]';

const sources = ['Amazon Japan', 'Rakuten', 'Mercari', 'Yahoo! Shopping', 'Daiso', 'Mode Off', 'Toko resmi merek'];

const services: { title: string; body: string; icon: ReactNode }[] = [
  {
    title: 'Pembelian atas nama Anda',
    body: 'Untuk toko yang tidak mengirim ke luar Jepang atau tidak menerima kartu dari Indonesia.',
    icon: <path d="M4 7h16l-1.5 11a2 2 0 0 1-2 1.7h-9a2 2 0 0 1-2-1.7L4 7Zm4 0a4 4 0 0 1 8 0" />,
  },
  {
    title: 'Pemeriksaan kondisi',
    body: 'Setiap barang yang tiba di gudang dicek kondisi fisiknya dan difoto. Jika ada masalah, kami hubungi Anda dulu.',
    icon: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5M8.5 11l1.8 1.8L13.8 9.3" /></>,
  },
  {
    title: 'Konsolidasi paket',
    body: 'Produk dari toko berbeda bisa digabung dalam satu kiriman supaya ongkos kirim lebih efisien.',
    icon: <><path d="M3.5 8 12 4l8.5 4v8L12 20l-8.5-4V8Z" /><path d="m3.5 8 8.5 4 8.5-4M12 12v8" /></>,
  },
  {
    title: 'Harga yang dirinci',
    body: 'Penawaran memisahkan harga produk, biaya jasa, dan ongkos kirim, jadi Anda tahu untuk apa Anda membayar.',
    icon: <><path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2v-17Z" /><path d="M9 8.5h6M9 12h6M9 15.5h3" /></>,
  },
];

const shippingFacts = [
  ['Hemat atau Langsung', 'Hemat dikemas ulang dan dihitung dari berat asli. Langsung dikirim dengan kardus aslinya, lebih cepat, dan memakai yang lebih besar antara berat asli dan berat volume.'],
  ['Selisih berat', 'Jika berat aktual jauh melebihi estimasi, kami minta persetujuan Anda dulu sebelum ada tambahan biaya.'],
  ['Pantau dari akun', 'Status pesanan dan nomor resi pengiriman di Indonesia bisa dilihat kapan saja.'],
];

const faqs: { q: string; a: string; link?: { to: string; label: string } }[] = [
  {
    q: 'Dari toko mana saja saya bisa titip beli?',
    a: 'Dari toko online dan marketplace Jepang, misalnya Amazon Japan, Rakuten, Mercari, dan toko resmi merek. Setiap link kami tinjau dulu sebelum memberi penawaran, karena tidak semua penjual atau barang bisa kami proses.',
  },
  {
    q: 'Bagaimana harga dihitung?',
    a: 'Harga produk dalam yen dikonversi ke rupiah dengan kurs yang tercantum di penawaran, ditambah biaya jasa, ditambah estimasi ongkos kargo berdasarkan berat. Semua komponen dirinci di penawaran sebelum Anda membayar.',
  },
  {
    q: 'Apa beda pengiriman Hemat dan Langsung?',
    a: 'Hemat: barang yang bisa dikeluarkan dari kardusnya (misalnya tas atau jam tanpa box) kami kemas ulang dengan rapat, jadi ongkir dihitung dari berat asli, bukan ukuran kardus. Waktunya lebih lama karena ikut jadwal batch. Langsung: barang dikirim apa adanya dengan kardus toko dan lebih cepat, tapi ongkir memakai berat volume bila kardusnya besar. Figure dan barang yang kardusnya harus utuh selalu dikirim Langsung. Pilihan dan estimasi waktunya tampil di penawaran dan keranjang.',
  },
  {
    q: 'Berapa lama penawaran berlaku?',
    a: 'Penawaran berlaku dalam batas waktu yang tertulis di penawaran, karena kurs yen bisa berubah. Kalau lewat, Anda bisa meminta penawaran baru.',
  },
  {
    q: 'Berapa lama sampai barang tiba?',
    a: 'Tergantung kecepatan penjual mengirim ke gudang, jadwal kargo, dan proses di Indonesia. Kami memberi estimasi per pesanan, tapi tidak menjanjikan tanggal tiba yang pasti. Status terbaru selalu bisa Anda lihat di akun.',
  },
  {
    q: 'Apakah barang dijamin asli?',
    a: 'Kami membeli dari penjual yang Anda pilih dan memeriksa kondisi fisik barang saat tiba di gudang. Kami tidak bisa menjamin keaslian barang dari penjual pihak ketiga, jadi pilih penjual yang Anda percaya.',
  },
  {
    q: 'Barang apa yang tidak bisa dikirim?',
    a: 'Barang berbahaya dan barang yang dibatasi aturan pengiriman atau impor tidak bisa kami proses. Kalau ada produk yang termasuk, kami beri tahu saat meninjau request Anda. Daftar lengkapnya ada di halaman berikut.',
    link: { to: '/kebijakan/barang-terlarang', label: 'Lihat daftar barang terlarang' },
  },
  {
    q: 'Bagaimana cara membayar?',
    a: 'Lewat transfer ke rekening yang tercantum di penawaran, lalu unggah bukti transfer di akun Anda. Tim kami memverifikasi setiap pembayaran secara manual.',
  },
  {
    q: 'Bisakah saya membatalkan request?',
    a: 'Selama belum ada penawaran, Anda bisa membatalkan sendiri dari halaman pesanan. Setelah itu, hubungi kami lewat WhatsApp. Aturan lengkapnya ada di halaman berikut.',
    link: { to: '/kebijakan/refund-dan-pembatalan', label: 'Baca aturan refund & pembatalan' },
  },
];

function FeaturedProducts() {
  const { data } = useCatalog();
  const available = (data?.products ?? []).filter((p) => !p.soldOut);
  const featured = available.filter((p) => p.featured);
  const shown = (featured.length >= 4 ? featured : [...featured, ...available.filter((p) => !p.featured)]).slice(0, 8);
  if (shown.length === 0) return null;
  return (
    <section id="toko" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className={heading}>Produk pilihan minggu ini</h2>
            <p className="mt-3 max-w-xl text-ink-600">Barang Jepang siap dipesan. Harga yang tertera sudah total, termasuk ongkos kirim ke Indonesia.</p>
          </div>
          <Link to="/toko" className="group inline-flex items-center gap-2 text-sm font-semibold text-ink-900">
            Lihat semua di Toko
            <span className="transition group-hover:translate-x-0.5" aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
          {shown.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      </div>
    </section>
  );
}

const fmtKg = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Chargeable-weight calculator. Divisor and rounding are the published example values, not live settings. */
function WeightCalculator() {
  const [dims, setDims] = useState({ p: '40', l: '30', t: '20', kg: '3.2' });
  const num = (s: string) => {
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const volume = (num(dims.p) * num(dims.l) * num(dims.t)) / 5000;
  const actual = num(dims.kg);
  const chargeable = fmtKg(Math.max(1, Math.ceil(Math.round(Math.max(volume, actual) * 1e6) / 1e6)));
  const fields: { key: keyof typeof dims; label: string; unit: string }[] = [
    { key: 'p', label: 'Panjang', unit: 'cm' },
    { key: 'l', label: 'Lebar', unit: 'cm' },
    { key: 't', label: 'Tinggi', unit: 'cm' },
    { key: 'kg', label: 'Berat aktual', unit: 'kg' },
  ];
  return (
    <div className="rounded-3xl bg-white p-6 ring-1 ring-ink-200/70 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">Hitung berat tertagih</p>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {fields.map((f) => (
          <label key={f.key} className="block">
            <span className="text-xs text-ink-500">{f.label}</span>
            <span className="mt-1 flex items-center rounded-xl bg-washi px-3 ring-1 ring-inset ring-ink-200 focus-within:ring-2 focus-within:ring-ink-900">
              <input
                inputMode="decimal"
                value={dims[f.key]}
                onChange={(e) => setDims((d) => ({ ...d, [f.key]: e.target.value }))}
                className="w-full min-w-0 bg-transparent py-2.5 text-base font-medium tabular-nums text-ink-900 outline-none"
                aria-label={`${f.label} (${f.unit})`}
              />
              <span className="text-xs text-ink-400">{f.unit}</span>
            </span>
          </label>
        ))}
      </div>
      <dl className="mt-6 space-y-3 text-sm">
        <div className="flex justify-between gap-4 border-b border-dashed border-ink-200 pb-3">
          <dt className="text-ink-600">Berat volume (P × L × T ÷ 5000)</dt>
          <dd className="font-medium tabular-nums text-ink-900">{fmtKg(volume)} kg</dd>
        </div>
        <div className="flex justify-between gap-4 border-b border-dashed border-ink-200 pb-3">
          <dt className="text-ink-600">Berat aktual</dt>
          <dd className="font-medium tabular-nums text-ink-900">{fmtKg(actual)} kg</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 pt-1">
          <dt className="font-semibold text-ink-900">Berat tertagih</dt>
          <dd className="font-serif text-3xl font-bold tabular-nums text-shu-500">{chargeable} kg</dd>
        </div>
      </dl>
      <p className="mt-5 text-xs leading-relaxed text-ink-400">Contoh pengiriman Langsung: pembagi 5000, dibulatkan ke atas per 1 kg, minimum 1 kg. Pengiriman Hemat dibulatkan per 0,1 kg. Tarif, pembagi, dan aturan pembulatan yang berlaku tercantum di penawaran Anda.</p>
    </div>
  );
}

/**
 * Opens links such as /#faq from other pages at the right section. Runs again once the products have loaded,
 * because they push the sections below them down, unless the visitor has already started scrolling.
 */
function useHashSection() {
  const { data } = useCatalog();
  const loaded = data !== null;
  const moved = useRef(false);
  useEffect(() => {
    const stop = () => (moved.current = true);
    const events = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
    events.forEach((e) => window.addEventListener(e, stop, { passive: true, once: true }));
    return () => events.forEach((e) => window.removeEventListener(e, stop));
  }, []);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id || moved.current) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'instant' }));
    return () => cancelAnimationFrame(frame);
  }, [loaded]);
}

export function LandingPage() {
  useHashSection();
  const settings = usePublicSettings();
  const wa = settings?.whatsappNumber ? whatsappLink(settings.whatsappNumber, 'Halo Sora Jastip, saya mau tanya tentang titip beli dari Jepang.') : null;

  return (
    <div className="bg-washi text-ink-900">
      <SiteHeader />

      <Journey />

      {/* Where we buy from */}
      <section aria-label="Belanja dari" className="border-y border-ink-200/70 bg-white/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-5 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-400">Belanja dari</p>
          {sources.map((s) => (
            <span key={s} className="font-serif text-base font-medium text-ink-600">{s}</span>
          ))}
        </div>
      </section>

      <FeaturedProducts />

      {/* Price estimate and shipping */}
      <section id="pengiriman" className="scroll-mt-16 bg-white py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl items-start gap-x-16 gap-y-8 px-4 sm:px-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
          <div>
            <h2 className={heading}>Hitung sendiri sebelum titip</h2>
            <p className="mt-4 max-w-md leading-relaxed text-ink-600">Isi harga di toko Jepang dan perkiraan beratnya. Rinciannya langsung berubah.</p>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <PriceEstimator fallback={<WeightCalculator />} />
          </div>
          <dl className="space-y-6">
            {shippingFacts.map(([t, b]) => (
              <div key={t}>
                <dt className="font-semibold text-ink-900">{t}</dt>
                <dd className="mt-1 max-w-md leading-relaxed text-ink-600">{b}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Services */}
      <section id="layanan" className="scroll-mt-16 bg-ai py-16 text-white sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className={cx(heading, 'max-w-2xl text-white')}>Anda pilih produknya. Sisanya kami urus.</h2>
          <div className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {services.map((s) => (
              <div key={s.title} className="flex gap-5">
                <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-white text-ai">
                  <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {s.icon}
                  </svg>
                </span>
                <div>
                  <h3 className="text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1.5 leading-relaxed text-white/85">{s.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-16 bg-kinari py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <h2 className={heading}>Pertanyaan yang sering diajukan</h2>
            <p className="mt-4 max-w-sm leading-relaxed text-ink-600">Tidak menemukan jawabannya? Tim kami siap membantu sebelum Anda memesan.</p>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={cx(btnOutline, 'mt-6 px-5 py-3 text-sm')}>
                <WhatsAppIcon className="h-4 w-4 text-[#1f9d55]" />
                Tanya via WhatsApp
              </a>
            )}
          </div>
          <div className="divide-y divide-ink-900/20 border-y border-ink-900/20">
            {faqs.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-base font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span className="relative mt-1.5 h-3 w-3 flex-none" aria-hidden="true">
                    <span className="absolute left-0 top-1/2 h-px w-3 bg-ink-900" />
                    <span className="absolute left-1/2 top-0 h-3 w-px bg-ink-900 transition group-open:scale-y-0" />
                  </span>
                </summary>
                <p className="mt-3 pr-8 leading-relaxed text-ink-700">
                  {f.a}
                  {f.link && (
                    <>
                      {' '}
                      <Link to={f.link.to} className="font-medium text-ink-900 underline decoration-shu-500 underline-offset-4">{f.link.label}</Link>
                    </>
                  )}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-shu-500 py-16 text-white sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className={cx(heading, 'max-w-xl text-white')}>Sudah punya link barangnya?</h2>
          <p className="mt-4 max-w-md text-lg">Kirim sekarang. Kami tinjau dan kirim penawaran ke akun Anda, gratis.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/akun/request-baru" className={cx(btnBase, 'bg-white px-6 py-3.5 text-base text-ink-900 hover:bg-washi')}>
              Kirim link produk
            </Link>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={cx(btnBase, 'px-6 py-3.5 text-base text-white ring-1 ring-inset ring-white hover:bg-white/10')}>
                <WhatsAppIcon className="h-5 w-5" />
                Tanya via WhatsApp
              </a>
            )}
          </div>
        </div>
      </section>

      <SiteFooter />
      <WhatsAppFloat />
    </div>
  );
}
