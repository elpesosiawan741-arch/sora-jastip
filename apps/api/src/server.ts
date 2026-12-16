import { createApp } from './app';
import { env, productionEnvProblems } from './env';
import { firebaseApp } from './firebase';
import { startFxScheduler } from './services/fxRate';

if (process.env.NODE_ENV === 'production') {
  const problems = productionEnvProblems();
  if (problems.length) {
    console.error('Konfigurasi produksi belum aman, API tidak dijalankan:\n- ' + problems.join('\n- '));
    process.exit(1);
  }
}

firebaseApp();
const app = createApp();
app.listen(env.port, () => {
  console.log(`Sora Jastip API listening on :${env.port}`);
});

// Daily JPY→IDR rate (Setting Harga, mode otomatis). One API container = one scheduler.
if (!env.isTest && process.env.FX_AUTO_DISABLED !== '1') startFxScheduler();
