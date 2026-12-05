import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError, type ZodType, type z } from 'zod';

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export const badRequest = (msg: string, fields?: Record<string, string>) => new HttpError(400, msg, fields);
export const notFound = (what = 'Not found') => new HttpError(404, what);
export const conflict = (msg: string) => new HttpError(409, msg);

/** Turns a ZodError into { "path.to.field": "message" }. */
export function zodFields(err: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.map(String).join('.') || '_';
    fields[key] ??= issue.message;
  }
  return fields;
}

export function parse<S extends ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, 'Please fix the highlighted fields', zodFields(r.error));
  return r.data;
}

export function errorHandler(error: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) {
  if (error instanceof HttpError) {
    return reply.status(error.statusCode).send({ error: error.message, fields: error.fields });
  }
  if (error instanceof ZodError) {
    return reply.status(400).send({ error: 'Please fix the highlighted fields', fields: zodFields(error) });
  }
  const pgErr = error as { code?: string; message: string; cause?: { code?: string; message?: string } };
  const pgCode = pgErr.code ?? pgErr.cause?.code;
  const pgMsg = pgErr.cause?.message ?? pgErr.message;
  if (pgCode === '23514') return reply.status(409).send({ error: pgMsg });
  if (pgCode === '23505') return reply.status(409).send({ error: 'That value already exists' });
  if (pgCode === '23503') return reply.status(409).send({ error: 'It is still in use by other records' });
  const status = (error as FastifyError).statusCode ?? 500;
  if (status >= 500) req.log.error(error);
  return reply
    .status(status)
    .send({ error: status >= 500 ? 'Something went wrong on the server' : error.message });
}
