import { memo, useRef, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CargoPlane, FlightScene, HomeScene, Parcel, QuoteScene, ShopScene, WarehouseScene } from './scenes';
import { useJourney } from './useJourney';
import './journey.css';

const stages = ['Dipilih', 'Disetujui', 'Dicek', 'Dikirim', 'Tiba'];

function Step({ color, light = false, scene, children }: { color: string; light?: boolean; scene: ReactNode; children: ReactNode }) {
  return (
    <article className="jr-step" style={{ '--c': color, '--t': light ? '#fff' : '#171b26' } as CSSProperties}>
      <div className="jr-say">{children}</div>
      {scene}
    </article>
  );
}

/** Landing hero and "how it works" in one: a parcel follows a red cord from a shop in Japan to a home in Indonesia. */
export const Journey = memo(function Journey() {
  const root = useRef<HTMLDivElement>(null);
  useJourney(root);
  return (
    <div className="jr" ref={root}>
      <span id="cara-kerja" className="jr-anchor" />
      <div className="jr-track">
        <div className="jr-stage">
          <canvas className="jr-thread" aria-hidden="true" />
          <Step color="#f6ecd9" scene={<ShopScene />}>
            <h1>Belanja di Jepang, terima di Indonesia.</h1>
            <p>Kirim link barang dari toko Jepang mana pun, atau pilih yang sudah ada di Toko kami. Gulir untuk mengikuti perjalanan paketnya.</p>
            <div className="jr-acts">
              <Link to="/akun/request-baru" className="jr-btn">Kirim link produk</Link>
              <Link to="/toko" className="jr-btn alt">Belanja di Toko</Link>
            </div>
          </Step>
          <Step color="#c8402e" light scene={<QuoteScene />}>
            <h2>Harga dirinci dulu. Anda setuju, baru bayar.</h2>
            <p>Mengirim link itu gratis dan tidak wajib membeli. Setelah setuju, bayar lewat transfer dan unggah buktinya di akun Anda.</p>
          </Step>
          <Step color="#22304d" light scene={<WarehouseScene />}>
            <h2>Dicek, difoto, dan ditimbang di Jepang.</h2>
            <p>Barang tiba di gudang kami dulu. Kalau ada masalah, kami hubungi Anda sebelum barang dikirim.</p>
          </Step>
          <Step color="#a5d0df" scene={<FlightScene />}>
            <h2>Terbang ke Indonesia, bisa dipantau.</h2>
            <p>Pilih kirim Hemat atau Langsung. Status pesanan dan nomor resi bisa dilihat kapan saja di akun Anda.</p>
          </Step>
          <Step color="#f4c063" scene={<HomeScene />}>
            <h2>Sampai di depan rumah Anda.</h2>
            <p>Titip satu barang, atau gabungkan dari beberapa toko dalam satu kiriman.</p>
            <div className="jr-acts">
              <Link to="/akun/request-baru" className="jr-btn">Kirim link produk</Link>
              <a href="#pengiriman" className="jr-btn alt">Hitung harganya</a>
            </div>
          </Step>
          <Parcel />
          <CargoPlane />
          <nav className="jr-rail" aria-label="Tahap perjalanan paket">
            {stages.map((s) => (
              <button key={s} type="button" aria-label={s}>
                <i />
                <span>{s}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
});
