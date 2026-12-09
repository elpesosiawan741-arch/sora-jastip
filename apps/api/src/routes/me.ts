import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { profileInputSchema } from '@sora/shared';
import { db } from '../firebase';
import { parse } from '../http';
import { requireUser } from '../middleware/auth';
import { docJson } from '../services/serialize';

export const meRouter = Router();

meRouter.get('/', async (req, res) => {
  const user = requireUser(req);
  const snap = await db().collection('users').doc(user.uid).get();
  res.json({ uid: user.uid, email: user.email, role: user.role, profile: snap.exists ? docJson(snap) : null });
});

/** Creates or updates the caller's profile. Role and status can never be set here. */
meRouter.put('/profile', async (req, res) => {
  const user = requireUser(req);
  const input = parse(profileInputSchema, req.body);
  const ref = db().collection('users').doc(user.uid);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = FieldValue.serverTimestamp();
    if (snap.exists) {
      tx.update(ref, { ...input, updatedAt: now });
    } else {
      tx.set(ref, {
        ...input,
        email: user.email,
        role: user.role,
        status: 'active',
        orderCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }
  });
  const snap = await ref.get();
  res.json(docJson(snap));
});
