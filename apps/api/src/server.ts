import { createApp } from './app';
import { env } from './env';
import { firebaseApp } from './firebase';

firebaseApp();
const app = createApp();
app.listen(env.port, () => {
  console.log(`Sora Jastip API listening on :${env.port}`);
});
