import { FieldValue, type Transaction, type WriteBatch } from 'firebase-admin/firestore';
import type { AuthUser } from '../middleware/auth';
import { db } from '../firebase';

export interface AuditEntry {
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown>;
}

/** Audit log entries are append-only. Written in the same transaction/batch as the change. */
export function writeAudit(tx: Transaction | WriteBatch, actor: AuthUser, entry: AuditEntry, ip?: string): void {
  const ref = db().collection('auditLogs').doc();
  const data = {
    ...entry,
    before: entry.before ?? null,
    after: entry.after ?? null,
    meta: entry.meta ?? null,
    actorId: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    ip: ip ?? null,
    createdAt: FieldValue.serverTimestamp(),
  };
  // Transaction.set and WriteBatch.set share a signature
  (tx as WriteBatch).set(ref, data);
}
