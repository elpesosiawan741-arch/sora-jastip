import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cx, WhatsAppIcon } from '@sora/client';
import { whatsappLink } from '@sora/shared';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { WhatsAppFloat } from '../components/WhatsAppFloat';
import { usePublicSettings } from '../usePublicSettings';
import { ProductCard, useCatalog } from './Store';

/* Landing-only button styles: sumi (charcoal) primary, quiet outline secondary. */
const btnBase = 'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-900';
const btnPrimary = cx(btnBase, 'bg-ink-900 px-6 py-3.5 text-base text-white hover:bg-ink-800');
const btnOutline = cx(btnBase, 'bg-white/70 px-6 py-3.5 text-base text-ink-900 ring-1 ring-inset ring-ink-300 hover:bg-white hover:ring-ink-900');

const sources = ['Amazon Japan', 'Rakuten', 'Mercari', 'Yahoo! Shopping', 'Daiso', 'Mode Off', 'Toko resmi merek'];

const steps: { title: string; body: string; points: string[] }[] = [
  {
    title: 'Kirim link produk',
    body: 'Tempel link dari toko atau marketplace Jepang, lengkap dengan ukuran, warna, jumlah, dan catatan. Bisa banyak produk sekaligus.',
    points: ['Gratis, tanpa kewajiban membeli', 'Atau pilih langsung dari Toko kami'],
  },
  {
    title: 'Setujui penawaran, lalu bayar',
    body: 'Tim kami mengecek produk dan mengirim penawaran yang merinci harga produk, biaya jasa, dan estimasi ongkos kirim.',
    points: ['Bayar transfer, unggah bukti di akun', 'Pembayaran diverifikasi manual'],
  },
  {
    title: 'Kami belikan, cek, dan kirim',
    body: 'Produk dibeli dari penjual pilihan Anda, diterima di gudang kami di Jepang, diperiksa, difoto, ditimbang, lalu dikirim kargo ke alamat Anda.',
    points: ['Status dan resi bisa dipantau dari akun', 'Beberapa pesanan bisa digabung'],
  },
];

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

const trust = ['Harga dirinci sebelum bayar', 'Barang dicek dan difoto di Jepang', 'Status bisa dipantau dari akun'];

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

function Eyebrow({ jp, children, light = false }: { jp: string; children: ReactNode; light?: boolean }) {
  return (
    <p className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold uppercase tracking-[0.18em]', light ? 'text-ink-300' : 'text-ink-500')}>
      <span className="h-px w-6 bg-shu-500" aria-hidden="true" />
      {children}
      <span lang="ja" className={cx('whitespace-nowrap font-serif text-sm normal-case tracking-normal', light ? 'text-ink-400' : 'text-ink-400')} aria-hidden="true">
        {jp}
      </span>
    </p>
  );
}

function Seal({ className }: { className?: string }) {
  return (
    <span lang="ja" aria-hidden="true" className={cx('inline-flex h-11 w-11 items-center justify-center rounded-md border-2 border-shu-500 font-serif text-xl font-bold text-shu-500', className)}>
      空
    </span>
  );
}

function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={cx('h-4 w-4 flex-none', className)} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m5 10.5 3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Illustrative quotation: shows what a customer receives, not live prices. */
function QuotePreview() {
  const rows = [
    { label: 'Harga produk', note: '¥4.200 × 1', value: 'Rp 449.400' },
    { label: 'Biaya jasa', note: 'tertulis per produk', value: 'Rp 45.000' },
    { label: 'Estimasi ongkos kargo', note: 'berat tertagih 1 kg', value: 'Rp 120.000' },
  ];
  return (
    <div className="relative">
      <div className="absolute -inset-3 -z-10 rounded-[2rem] bg-gradient-to-br from-shu-50 via-white to-brand-50 blur-xl" aria-hidden="true" />
      <div className="relative rounded-3xl bg-white p-6 shadow-[0_24px_60px_-28px_rgba(23,27,38,0.35)] ring-1 ring-ink-200/70 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">Contoh penawaran</p>
            <p className="mt-1.5 font-serif text-xl font-semibold text-ink-900">Tumbler stainless 500 ml</p>
            <p className="mt-0.5 text-sm text-ink-500">dari toko online di Jepang</p>
          </div>
          <Seal className="rotate-[-8deg]" />
        </div>
        <dl className="mt-6 space-y-3.5 text-sm">
          {rows.map((r) => (
            <div key={r.label} className="flex items-baseline justify-between gap-4 border-b border-dashed border-ink-200 pb-3.5">
              <dt>
                <span className="text-ink-800">{r.label}</span>
                <span className="block text-xs text-ink-400">{r.note}</span>
              </dt>
              <dd className="font-medium tabular-nums text-ink-900">{r.value}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 pt-1">
            <dt className="font-semibold text-ink-900">Total dibayar</dt>
            <dd className="font-serif text-2xl font-bold tabular-nums text-ink-900">Rp 614.400</dd>
          </div>
        </dl>
        <div className="mt-5 flex items-center gap-2 rounded-xl bg-washi px-3.5 py-2.5 text-xs text-ink-600">
          <Check className="text-shu-500" />
          Anda setujui dulu, baru bayar.
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-400">Ilustrasi tampilan. Kurs, biaya jasa, dan tarif kargo yang berlaku tercantum di penawaran Anda.</p>
      </div>
    </div>
  );
}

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
            <Eyebrow jp="店">Toko</Eyebrow>
            <h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Produk pilihan minggu ini</h2>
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

export function LandingPage() {
  const settings = usePublicSettings();
  const wa = settings?.whatsappNumber ? whatsappLink(settings.whatsappNumber, 'Halo Sora Jastip, saya mau tanya tentang titip beli dari Jepang.') : null;

  return (
    <div className="bg-washi text-ink-900">
      <SiteHeader />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="bg-seigaiha pointer-events-none absolute inset-0 opacity-[0.045] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(closest-side,rgba(200,64,46,0.10),transparent)]" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-40 top-24 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(closest-side,rgba(51,125,249,0.08),transparent)]" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pb-24 sm:pt-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div>
            <Eyebrow jp="日本から">Jasa titip Jepang ke Indonesia</Eyebrow>
            <h1 className="mt-6 font-serif text-[2.6rem] font-semibold leading-[1.12] tracking-tight text-ink-900 sm:text-6xl">
              Belanja di Jepang,
              <br />
              terima di <span className="relative whitespace-nowrap">Indonesia<span className="absolute -bottom-1 left-0 h-[3px] w-full rounded-full bg-shu-500" aria-hidden="true" /></span>.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink-600">
              Kirim link produk dari toko Jepang mana pun. Kami kirim penawaran yang dirinci, membelikannya untuk Anda, lalu mengirimnya sampai ke rumah.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link to="/akun/request-baru" className={btnPrimary}>
                Kirim Request Produk
                <span aria-hidden="true">→</span>
              </Link>
              <Link to="/toko" className={btnOutline}>
                Belanja di Toko
              </Link>
            </div>
            <p className="mt-4 text-sm text-ink-500">
              Gratis mengirim request. Anda baru membayar setelah menyetujui penawaran.
              {wa && (
                <>
                  {' '}
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-ink-800 underline decoration-ink-300 underline-offset-4 hover:decoration-ink-900">
                    <WhatsAppIcon className="h-4 w-4 text-[#1f9d55]" />
                    Tanya via WhatsApp
                  </a>
                </>
              )}
            </p>
            <ul className="mt-10 grid gap-3 border-t border-ink-200/80 pt-6 text-sm text-ink-700 sm:grid-cols-3">
              {trust.map((t) => (
                <li key={t} className="flex items-start gap-2">
                  <Check className="mt-0.5 text-shu-500" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <QuotePreview />
        </div>
      </section>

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

      {/* How it works */}
      <section id="cara-kerja" className="scroll-mt-20 border-t border-ink-200/70 bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Eyebrow jp="流れ">Cara kerja</Eyebrow>
          <h2 className="mt-4 max-w-2xl font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Tiga langkah dari link produk sampai barang di tangan Anda</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {steps.map((s, i) => (
              <li key={s.title} className="relative md:pt-2">
                <div className="flex items-center gap-4">
                  <span className="font-serif text-5xl font-semibold leading-none text-ink-200">{String(i + 1).padStart(2, '0')}</span>
                  {i < steps.length - 1 && <span className="hidden h-px flex-1 bg-ink-200 md:block" aria-hidden="true" />}
                </div>
                <h3 className="mt-5 text-xl font-semibold text-ink-900">{s.title}</h3>
                <p className="mt-2.5 leading-relaxed text-ink-600">{s.body}</p>
                <ul className="mt-4 space-y-2 text-sm text-ink-700">
                  {s.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <Check className="mt-0.5 text-shu-500" />
                      {pt}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <div className="mt-12">
            <Link to="/akun/request-baru" className={btnPrimary}>
              Mulai dengan satu link
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Services */}
      <section id="layanan" className="scroll-mt-20 py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <Eyebrow jp="安心">Layanan</Eyebrow>
            <h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Anda pilih produknya. Sisanya kami urus.</h2>
            <p className="mt-4 max-w-md leading-relaxed text-ink-600">Pembelian, pemeriksaan, pengemasan, dan pengiriman dikerjakan tim kami di Jepang dan Indonesia.</p>
          </div>
          <div className="grid overflow-hidden rounded-3xl bg-ink-200/70 ring-1 ring-ink-200/70 sm:grid-cols-2" style={{ gap: '1px' }}>
            {services.map((s) => (
              <div key={s.title} className="bg-white p-6 sm:p-7">
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-ink-900" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {s.icon}
                </svg>
                <h3 className="mt-5 text-lg font-semibold text-ink-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Shipping */}
      <section id="pengiriman" className="scroll-mt-20 border-t border-ink-200/70 py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl items-start gap-12 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <Eyebrow jp="配送">Pengiriman</Eyebrow>
            <h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Ongkos kirim yang bisa Anda hitung sendiri</h2>
            <p className="mt-4 leading-relaxed text-ink-600">Ongkos kargo dihitung dari berat tertagih paket, yaitu yang lebih besar antara berat aktual dan berat volume.</p>
            <dl className="mt-8 space-y-5">
              {[
                ['Estimasi di penawaran', 'Ongkos kargo di penawaran adalah estimasi sebelum barang ditimbang di gudang Jepang.'],
                ['Selisih berat', 'Jika berat aktual jauh melebihi estimasi, kami minta persetujuan Anda dulu sebelum ada tambahan biaya.'],
                ['Pantau dari akun', 'Status pesanan dan nomor resi pengiriman di Indonesia bisa dilihat kapan saja.'],
              ].map(([t, b]) => (
                <div key={t} className="border-l-2 border-ink-200 pl-4">
                  <dt className="font-semibold text-ink-900">{t}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-ink-600">{b}</dd>
                </div>
              ))}
            </dl>
          </div>
          <WeightCalculator />
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-ink-200/70 bg-white py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <Eyebrow jp="質問">FAQ</Eyebrow>
            <h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Pertanyaan yang sering diajukan</h2>
            <p className="mt-4 max-w-sm leading-relaxed text-ink-600">Tidak menemukan jawabannya? Tim kami siap membantu sebelum Anda memesan.</p>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={cx(btnOutline, 'mt-6 px-5 py-3 text-sm')}>
                <WhatsAppIcon className="h-4 w-4 text-[#1f9d55]" />
                Tanya via WhatsApp
              </a>
            )}
          </div>
          <div className="divide-y divide-ink-200 border-y border-ink-200">
            {faqs.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-base font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span className="relative mt-1.5 h-3 w-3 flex-none" aria-hidden="true">
                    <span className="absolute left-0 top-1/2 h-px w-3 bg-ink-900" />
                    <span className="absolute left-1/2 top-0 h-3 w-px bg-ink-900 transition group-open:scale-y-0" />
                  </span>
                </summary>
                <p className="mt-3 pr-8 text-sm leading-relaxed text-ink-600">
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
      <section className="px-4 py-16 sm:px-6 sm:py-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-ink-900 px-6 py-14 text-center sm:px-12 sm:py-20">
          <div className="bg-seigaiha pointer-events-none absolute inset-0 opacity-[0.07] invert" aria-hidden="true" />
          <div className="relative">
            <Seal className="mx-auto border-shu-500 bg-ink-900" />
            <h2 className="mx-auto mt-6 max-w-xl font-serif text-3xl font-semibold tracking-tight text-white sm:text-4xl">Sudah punya produk incaran?</h2>
            <p className="mx-auto mt-4 max-w-md text-ink-300">Kirim link-nya sekarang. Kami tinjau dan kirim penawaran ke akun Anda, gratis.</p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link to="/akun/request-baru" className={cx(btnBase, 'bg-shu-500 px-6 py-3.5 text-base text-white hover:bg-shu-600')}>
                Kirim Request Produk
                <span aria-hidden="true">→</span>
              </Link>
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className={cx(btnBase, 'px-6 py-3.5 text-base text-white ring-1 ring-inset ring-white/30 hover:bg-white/10')}>
                  <WhatsAppIcon className="h-5 w-5" />
                  Chat WhatsApp
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
      <WhatsAppFloat />
    </div>
  );
}
