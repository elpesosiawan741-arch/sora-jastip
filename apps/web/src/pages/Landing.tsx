import { Link } from 'react-router';
import { buttonClass, WhatsAppIcon } from '@sora/client';
import { whatsappLink } from '@sora/shared';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { WhatsAppFloat } from '../components/WhatsAppFloat';
import { usePublicSettings } from '../usePublicSettings';
import { ProductCard, useCatalog } from './Store';

const steps = [
  { title: 'Kirim link produk', body: 'Tempel link dari toko atau marketplace Jepang. Tambahkan ukuran, warna, jumlah, dan catatan. Bisa banyak produk sekaligus.' },
  { title: 'Terima penawaran', body: 'Tim kami mengecek produk dan mengirim penawaran berisi harga produk, biaya jasa, dan estimasi ongkos kirim.' },
  { title: 'Setujui dan bayar', body: 'Kalau cocok, setujui penawaran lalu unggah bukti transfer. Pembayaran diverifikasi manual oleh tim kami.' },
  { title: 'Kami belikan di Jepang', body: 'Produk dibeli dari penjual yang Anda pilih dan dikirim ke gudang penerimaan kami di Jepang.' },
  { title: 'Dicek dan dikemas', body: 'Barang diperiksa kondisi fisiknya, difoto, ditimbang, lalu dikemas bersama pesanan Anda yang lain.' },
  { title: 'Dikirim ke Indonesia', body: 'Paket dikirim lewat kargo ke Indonesia lalu diantar ke alamat Anda. Status bisa dipantau dari akun.' },
];

const services = [
  { title: 'Pembelian atas nama Anda', body: 'Cocok untuk toko yang tidak mengirim ke luar Jepang atau tidak menerima kartu dari Indonesia.' },
  { title: 'Pemeriksaan kondisi', body: 'Setiap barang yang tiba di gudang dicek kondisi fisiknya dan difoto. Jika ada masalah, kami hubungi Anda dulu.' },
  { title: 'Konsolidasi paket', body: 'Beberapa produk dari toko berbeda bisa digabung dalam satu kiriman supaya lebih efisien.' },
  { title: 'Harga yang dirinci', body: 'Penawaran memisahkan harga produk, biaya jasa, dan ongkos kirim, jadi Anda tahu untuk apa Anda membayar.' },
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
    <section id="toko" className="scroll-mt-20 py-14 sm:py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-ink-900">Produk pilihan</h2>
            <p className="mt-2 max-w-2xl text-ink-600">Barang Jepang siap dipesan dengan harga total sudah termasuk ongkir ke Indonesia.</p>
          </div>
          <Link to="/toko" className={buttonClass('secondary')}>
            Lihat semua di Toko
          </Link>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
          {shown.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      </div>
    </section>
  );
}

export function LandingPage() {
  const settings = usePublicSettings();
  const wa = settings?.whatsappNumber ? whatsappLink(settings.whatsappNumber, 'Halo Sora Jastip, saya mau tanya tentang titip beli dari Jepang.') : null;

  return (
    <div className="bg-white">
      <SiteHeader />

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 via-white to-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-100 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-24 top-40 h-64 w-64 rounded-full bg-sakura-100 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-100">
              <span className="h-1.5 w-1.5 rounded-full bg-sakura-500" />
              Jasa titip Jepang ke Indonesia
            </p>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight text-ink-900 sm:text-5xl">
              Belanja di Jepang.
              <br />
              <span className="text-brand-700">Terima di Indonesia.</span>
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-ink-600">
              Mudah, transparan, dan bisa diandalkan. Kirim link produk dari toko Jepang, terima penawaran yang dirinci, lalu pantau pesanan Anda sampai tiba.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/akun/request-baru" className={buttonClass('primary', 'lg')}>
                Kirim Request Produk
              </Link>
              <Link to="/toko" className={buttonClass('secondary', 'lg')}>
                Belanja di Toko
              </Link>
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'lg')}>
                  <WhatsAppIcon className="h-5 w-5 text-[#1f9d55]" />
                  Tanya via WhatsApp
                </a>
              )}
            </div>
            <p className="mt-4 text-sm text-ink-500">Gratis mengirim request. Anda baru membayar setelah menyetujui penawaran.</p>
          </div>
        </div>
      </section>

      <FeaturedProducts />

      {/* How it works */}
      <section id="cara-kerja" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-ink-900">Cara kerja Sora Jastip</h2>
          <p className="mt-3 max-w-2xl text-ink-600">Enam langkah dari link produk sampai barang di tangan Anda.</p>
          <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="rounded-2xl bg-ink-50 p-6 ring-1 ring-ink-100">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">{i + 1}</span>
                <h3 className="mt-4 text-lg font-semibold text-ink-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Services */}
      <section id="layanan" className="scroll-mt-20 bg-brand-950 py-16 text-white sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight">Yang kami kerjakan untuk Anda</h2>
          <p className="mt-3 max-w-2xl text-brand-200">Anda cukup memilih produk. Pembelian, pemeriksaan, pengemasan, dan pengiriman kami urus.</p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {services.map((s) => (
              <div key={s.title} className="rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
                <h3 className="text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-brand-100">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Shipping */}
      <section id="pengiriman" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-ink-900">Info pengiriman</h2>
            <p className="mt-3 text-ink-600">Ongkos kargo dihitung dari berat tertagih paket, yaitu yang lebih besar antara berat aktual dan berat volume.</p>
            <ul className="mt-6 space-y-4 text-sm text-ink-700">
              <li className="flex gap-3">
                <span className="mt-1 h-2 w-2 flex-none rounded-full bg-brand-600" />
                <span><strong className="text-ink-900">Berat volume</strong> = panjang × lebar × tinggi (cm) dibagi angka pembagi yang tercantum di penawaran.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-1 h-2 w-2 flex-none rounded-full bg-brand-600" />
                <span><strong className="text-ink-900">Estimasi di penawaran.</strong> Ongkos kargo di penawaran adalah estimasi sebelum barang ditimbang di gudang Jepang.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-1 h-2 w-2 flex-none rounded-full bg-brand-600" />
                <span><strong className="text-ink-900">Selisih berat.</strong> Jika berat aktual jauh melebihi estimasi, kami minta persetujuan Anda dulu sebelum ada tambahan biaya.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-1 h-2 w-2 flex-none rounded-full bg-brand-600" />
                <span><strong className="text-ink-900">Pantau dari akun.</strong> Status pesanan dan nomor resi pengiriman di Indonesia bisa dilihat kapan saja.</span>
              </li>
            </ul>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 p-8 text-white">
            <p className="text-sm font-semibold uppercase tracking-wider text-brand-200">Contoh berat tertagih</p>
            <p className="mt-4 text-sm text-brand-100">Paket 40 × 30 × 20 cm dengan berat aktual 3,2 kg dan pembagi 5000:</p>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between border-b border-white/15 pb-3">
                <dt>Berat aktual</dt>
                <dd className="font-semibold">3,2 kg</dd>
              </div>
              <div className="flex justify-between border-b border-white/15 pb-3">
                <dt>Berat volume (40×30×20 ÷ 5000)</dt>
                <dd className="font-semibold">4,8 kg</dd>
              </div>
              <div className="flex justify-between">
                <dt>Berat tertagih (dibulatkan ke atas)</dt>
                <dd className="text-lg font-bold">5 kg</dd>
              </div>
            </dl>
            <p className="mt-6 text-xs text-brand-200">Ilustrasi saja. Tarif, pembagi, dan aturan pembulatan yang berlaku tercantum di penawaran Anda.</p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 bg-ink-50 py-16 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-ink-900">Pertanyaan yang sering diajukan</h2>
          <div className="mt-8 divide-y divide-ink-200 rounded-2xl bg-white ring-1 ring-ink-100">
            {faqs.map((f) => (
              <details key={f.q} className="group px-5 py-4 sm:px-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink-900">
                  {f.q}
                  <span className="text-brand-700 transition group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-600">
                  {f.a}
                  {f.link && (
                    <>
                      {' '}
                      <Link to={f.link.to} className="font-medium text-brand-700 underline">{f.link.label}</Link>
                    </>
                  )}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-ink-900">Sudah punya produk incaran?</h2>
          <p className="mx-auto mt-3 max-w-xl text-ink-600">Kirim link-nya sekarang. Kami tinjau dan kirim penawaran ke akun Anda.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/akun/request-baru" className={buttonClass('primary', 'lg')}>
              Kirim Request Produk
            </Link>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass('whatsapp', 'lg')}>
                <WhatsAppIcon className="h-5 w-5" />
                Chat WhatsApp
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
