/** Seeds initial settings. Usage: npm run seed (uses FIRESTORE_EMULATOR_HOST if set). */
import { seedSettings } from '../services/seed';

seedSettings().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
