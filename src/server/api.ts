import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { ForbiddenError } from './rbac';

/* ════════════════════════════════════════════════════════════════════
   Shared API-route plumbing: uniform envelopes, uniform error mapping.

   Every route returns { data } or { error }. Zod failures surface as 422
   with per-field messages so the client can map them straight back onto
   React Hook Form fields.
   ════════════════════════════════════════════════════════════════════ */

export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ data }, init);
}

export function created<T>(data: T): NextResponse {
  return NextResponse.json({ data }, { status: 201 });
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>): NextResponse {
  return NextResponse.json({ error: { message, ...extra } }, { status });
}

/** Maps thrown errors onto the right status. Never leaks stack traces. */
export function handleError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) {
      const path = issue.path.join('.') || '_';
      if (!fieldErrors[path]) fieldErrors[path] = issue.message;
    }
    return fail('Validation failed', 422, { fields: fieldErrors });
  }

  if (error instanceof ForbiddenError) {
    return fail(error.message, 403);
  }

  const status = (error as { status?: number } | undefined)?.status;
  if (status === 401) return fail('Authentication required', 401);
  if (typeof status === 'number' && status >= 400 && status < 600) {
    return fail((error as Error).message, status);
  }

  console.error('[astra:api]', error);
  return fail('Something went wrong. Please try again.', 500);
}

/** Wraps a route handler with the shared error mapping. */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<NextResponse>,
): (...args: Args) => Promise<NextResponse> {
  return async (...args: Args) => {
    try {
      return await handler(...args);
    } catch (error) {
      return handleError(error);
    }
  };
}

/** Request bodies are capped at 256 KB (decision D20). */
const MAX_BODY_BYTES = 256 * 1024;

/**
 * Reads a JSON object from the request body. A body that is too large (413),
 * is not JSON, or is not an object (400) is an error, never `{}`: a truncated
 * PATCH used to save as a silent no-op with a 200.
 */
export async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length'));
  if (declared > MAX_BODY_BYTES) throw httpError(413, 'Request body is larger than 256 KB.');

  const text = await readCapped(request);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw httpError(400, 'Request body must be valid JSON.');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw httpError(400, 'Request body must be a JSON object.');
  }
  return value;
}

function httpError(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

/** Reads the body as text and stops once it passes the cap, so a missing Content-Length cannot skip it. */
async function readCapped(request: Request): Promise<string> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_BODY_BYTES) {
      await reader.cancel();
      throw httpError(413, 'Request body is larger than 256 KB.');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
