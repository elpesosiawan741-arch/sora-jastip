/**
 * Compares document counts between two Firestore databases, to verify a restore.
 * Usage: npm run backup-check -- <database-a> <database-b>
 *   e.g. npm run backup-check -- "(default)" restore-test
 * With one argument it only prints the counts of that database.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { firebaseApp } from '../firebase';

async function counts(databaseId: string) {
  const fs = getFirestore(firebaseApp(), databaseId);
  const result = new Map<string, number>();
  for (const col of await fs.listCollections()) {
    result.set(col.id, (await col.count().get()).data().count);
  }
  // order subcollections hold items and history
  for (const sub of ['items', 'events']) {
    result.set(`orders/*/${sub}`, (await fs.collectionGroup(sub).count().get()).data().count);
  }
  return result;
}

async function main() {
  const [a, b] = process.argv.slice(2);
  if (!a) {
    console.error('Usage: backup-check <database-a> [database-b]');
    process.exit(2);
  }
  const ca = await counts(a);
  if (!b) {
    for (const [k, v] of [...ca].sort()) console.log(`${k.padEnd(24)} ${v}`);
    return;
  }
  const cb = await counts(b);
  let ok = true;
  console.log(`${'koleksi'.padEnd(24)} ${a.padStart(12)} ${b.padStart(12)}`);
  for (const k of [...new Set([...ca.keys(), ...cb.keys()])].sort()) {
    const x = ca.get(k) ?? 0;
    const y = cb.get(k) ?? 0;
    if (x !== y) ok = false;
    console.log(`${k.padEnd(24)} ${String(x).padStart(12)} ${String(y).padStart(12)}${x === y ? '' : '  <-- beda'}`);
  }
  console.log(ok ? '\nCocok: semua jumlah dokumen sama.' : '\nTIDAK COCOK: periksa koleksi yang ditandai.');
  if (!ok) process.exit(1);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
