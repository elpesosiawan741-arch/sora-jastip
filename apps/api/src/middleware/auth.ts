import type { Request, RequestHandler } from 'express';
import { hasPermission, isStaffRole, type Permission, type Role } from '@sora/shared';
import { auth } from '../firebase';
import { forbidden, unauthorized } from '../http';

export interface AuthUser {
  uid: string;
  email: string;
  role: Role;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Verifies the Firebase ID token (including revocation) and attaches req.user. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer (.+)$/.exec(header);
  if (!match?.[1]) return next(unauthorized());
  try {
    const decoded = await auth().verifyIdToken(match[1], true);
    const claimRole = decoded.role;
    req.user = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      role: isStaffRole(claimRole) ? claimRole : 'customer',
      name: (decoded.name as string | undefined) ?? decoded.email ?? decoded.uid,
    };
    next();
  } catch {
    next(unauthorized('Sesi tidak valid atau sudah berakhir, silakan login ulang'));
  }
};

export function requireUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

export const requireStaff: RequestHandler = (req, _res, next) => {
  if (!req.user || req.user.role === 'customer') return next(forbidden());
  next();
};

export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    if (!hasPermission(req.user?.role, permission)) return next(forbidden());
    next();
  };
}
