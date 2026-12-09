/**
 * Bootstrap tool: grants a staff role to an existing account.
 * Use it once to create the first Super Admin; after that, manage roles in the dashboard.
 *
 *   npm run set-role -- owner@example.com super_admin
 */
import { FieldValue } from 'firebase-admin/firestore';
import { isStaffRole } from '@sora/shared';
import { auth, db } from '../firebase';

async function main() {
  const [email, role] = process.argv.slice(2);
  if (!email || !role || (role !== 'none' && !isStaffRole(role))) {
    console.error('Usage: set-role <email> <super_admin|order_admin|japan_ops|cargo_admin|finance|none>');
    process.exit(1);
  }
  const user = await auth().getUserByEmail(email);
  await auth().setCustomUserClaims(user.uid, role === 'none' ? {} : { role });
  await auth().revokeRefreshTokens(user.uid);
  await db()
    .collection('users')
    .doc(user.uid)
    .set(
      {
        email,
        role: role === 'none' ? 'customer' : role,
        name: user.displayName ?? email,
        status: 'active',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  await db().collection('auditLogs').add({
    action: 'user.role',
    targetType: 'user',
    targetId: user.uid,
    before: null,
    after: { role },
    meta: { via: 'cli' },
    actorId: 'cli',
    actorEmail: 'cli',
    actorRole: 'super_admin',
    ip: null,
    createdAt: FieldValue.serverTimestamp(),
  });
  console.log(`${email} -> ${role}. They must log in again.`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
