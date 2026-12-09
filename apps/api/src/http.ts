import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError, type ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, 'bad_request', msg, details);
export const unauthorized = (msg = 'Silakan login terlebih dahulu') => new HttpError(401, 'unauthorized', msg);
export const forbidden = (msg = 'Anda tidak punya akses untuk aksi ini') => new HttpError(403, 'forbidden', msg);
export const notFound = (msg = 'Data tidak ditemukan') => new HttpError(404, 'not_found', msg);
export const conflict = (msg: string) => new HttpError(409, 'conflict', msg);

export function parse<T extends ZodType>(schema: T, data: unknown): import('zod').output<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw badRequest(
      'Data tidak valid',
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(notFound('Endpoint tidak ditemukan'));

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'bad_request', message: 'Data tidak valid', details: err.issues } });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'too_large', message: 'Data terlalu besar' } });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'bad_json', message: 'JSON tidak valid' } });
    return;
  }
  console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: { code: 'internal', message: 'Terjadi kesalahan di server' } });
};
