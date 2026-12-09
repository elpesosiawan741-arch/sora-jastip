import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { setRoleSchema, STAFF_ROLES } from '@sora/shared';
import { auth, db } from '../../firebase';
import { badRequest, notFound, parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { writeAudit } from '../../services/audit';
import { docJson } from '../../services/serialize';

export const adminUsersRouter = Router();

adminUsersRouter.use(requirePermission('users.manage'));

adminUsersRouter.get('/', async (_req, res) => {
  const snap = await db().collection('users').where('role', 'in', [...STAFF_ROLES]).limit(200).get();
  res.json(snap.docs.map((d) => docJson(d)));
});

/** Grants or removes a staff role. The user must already have signed up. */
adminUsersRouter.post('/role', async (req, res) => {
  const actor = requireUser(req);
  const input = parse(setRoleSchema, req.body);
  let target;
  try {
    target = await auth().getUserByEmail(input.email);
  } catch {
    throw notFound('Pengguna dengan email ini belum terdaftar. Minta dia daftar dulu.');
  }
  if (target.uid === actor.uid && input.role !== 'super_admin') {
    throw badRequest('Anda tidak bisa menurunkan peran akun Anda sendiri');
  }
  const role = input.role === 'none' ? 'customer' : input.role;
  const before = (target.customClaims?.role as string | undefined) ?? 'customer';

  await auth().setCustomUserClaims(target.uid, input.role === 'none' ? {} : { role: input.role });
  // Force re-login so the old role cannot be used with an existing token.
  await auth().revokeRefreshTokens(target.uid);

  const ref = db().collection('users').doc(target.uid);
  const batch = db().batch();
  batch.set(
    ref,
    {
      email: target.email ?? input.email,
      role,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  writeAudit(batch, actor, { action: 'user.role', targetType: 'user', targetId: target.uid, before: { role: before }, after: { role } }, req.ip);
  await batch.commit();

  // Make sure documents created by the merge have the required fields.
  const snap = await ref.get();
  if (!snap.data()?.createdAt) {
    await ref.set(
      { name: target.displayName ?? input.email, whatsapp: '', status: 'active', orderCount: 0, createdAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
  }
  res.json({ uid: target.uid, email: target.email, role });
});
