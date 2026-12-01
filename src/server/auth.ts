import 'server-only';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import type { Permission, Role, User } from '@/lib/types';
import { can, ForbiddenError } from './rbac';
import { repo } from './repo';

/* ════════════════════════════════════════════════════════════════════
   Authentication.

   Signed, HttpOnly JWT session cookies via `jose`. The exported surface
   (`auth`, `signIn`, `signOut`) matches Auth.js v5 so swapping in
   next-auth is a drop-in: replace this module, keep every call site.
   See docs/ARCHITECTURE.md § Authentication for the Clerk/Auth.js
   migration notes.
   ════════════════════════════════════════════════════════════════════ */

const COOKIE_NAME = 'astra.session';
const MAX_AGE_SECONDS = 60 * 60 * 8; // one working day
const MIN_SECRET_BYTES = 32;
const INVALID_CREDENTIALS = 'Email or password is incorrect.';

type AuthGlobals = typeof globalThis & {
  __astraDevSessionKey?: Uint8Array;
  __astraRevokedSessions?: Map<string, number>;
};

/**
 * The HS256 key that signs session cookies (decision D1). No public constant
 * is ever used as a key.
 *  - AUTH_SECRET set: used as given. Shorter than 32 bytes is refused.
 *  - AUTH_SECRET unset in development: a random key, made once per server
 *    process and kept on globalThis so hot reloads keep sessions. Restarting
 *    the server signs everyone out.
 *  - AUTH_SECRET unset in production: throws, so sign-in and session checks
 *    fail closed with a clear message in the server log.
 */
function secret(): Uint8Array {
  const configured = process.env.AUTH_SECRET ?? '';
  if (configured !== '') {
    const key = new TextEncoder().encode(configured);
    if (key.byteLength < MIN_SECRET_BYTES) {
      throw new Error(`AUTH_SECRET must be at least ${MIN_SECRET_BYTES} bytes. Generate one with: openssl rand -base64 32`);
    }
    return key;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET is not set, so sessions cannot be signed or verified. Generate one with: openssl rand -base64 32');
  }
  const globals = globalThis as AuthGlobals;
  globals.__astraDevSessionKey ??= crypto.getRandomValues(new Uint8Array(32));
  return globals.__astraDevSessionKey;
}

/*
 * Sign-out revocation. Process-local, like the in-memory store: a revoked
 * session id is refused until its token would have expired anyway.
 */
function revocations(): Map<string, number> {
  const globals = globalThis as AuthGlobals;
  globals.__astraRevokedSessions ??= new Map();
  return globals.__astraRevokedSessions;
}

function revoke(sessionId: string, expiresAtSeconds: number): void {
  const map = revocations();
  const now = Date.now() / 1000;
  for (const [id, expiry] of map) if (expiry <= now) map.delete(id);
  map.set(sessionId, expiresAtSeconds);
}

function isRevoked(sessionId: string): boolean {
  return revocations().has(sessionId);
}

export interface Session {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    title?: string;
  };
  expires: string;
}

/** Reads and verifies the current session. Returns null when signed out. */
export async function auth(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (!token) return null;

  // Outside the try: a missing AUTH_SECRET in production is a server error, not a silent sign-out.
  const key = secret();
  let claims: JWTPayload;
  try {
    ({ payload: claims } = await jwtVerify(token, key, { algorithms: ['HS256'] }));
  } catch {
    return null; // tampered, expired, or signed with a rotated secret
  }
  if (!claims.sub || !claims.jti || isRevoked(claims.jti)) return null;

  // The token records who signed in; the directory decides what that person may do now. A user who
  // was deactivated, removed or re-roled since sign-in loses access (or gets the new role) at once,
  // not when the cookie expires.
  const user = await repo.getUserByEmail(String(claims.email ?? ''));
  if (!user || !user.active || user.id !== claims.sub) return null;

  return {
    user: { id: user.id, name: user.name, email: user.email, role: user.role, title: user.title },
    expires: new Date((claims.exp ?? 0) * 1000).toISOString(),
  };
}

/**
 * Credentials sign-in against the seeded user directory.
 *
 * The demo corpus ships no password hashes, so any non-empty password is
 * accepted for a known, active email — this is a demonstration seam, not
 * a security control. Replace the block marked below with a real
 * verification (argon2/bcrypt against `users.password_hash`) before any
 * deployment that is not a local demo.
 */
export async function signIn(email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!email?.trim() || !password) {
    return { ok: false, error: 'Enter your email and password.' };
  }

  // Unknown and deactivated accounts get the same answer, so the form cannot be used to find out which
  // addresses have accounts. The real reason goes to the server log only.
  const user = await repo.getUserByEmail(email);
  if (!user || !user.active) {
    console.info(`[astra:auth] sign-in refused: ${user ? 'account deactivated' : 'no matching account'}`);
    return { ok: false, error: INVALID_CREDENTIALS };
  }

  // ── DEMO CREDENTIAL CHECK — replace with a password hash comparison ──
  // e.g. `if (!(await argon2.verify(user.passwordHash, password))) return { ok: false, ... }`
  if (password.length < 4) return { ok: false, error: INVALID_CREDENTIALS };
  // ─────────────────────────────────────────────────────────────────────

  await createSession(user);

  await repo.recordAudit({
    action: 'LOGIN',
    entity: 'session',
    entityId: user.id,
    entityLabel: user.email,
    actorId: user.id,
    actorName: user.name,
    summary: `${user.name} signed in`,
  });

  return { ok: true };
}

export async function createSession(user: User): Promise<void> {
  // Identity only. Role, name and active state are read from the directory on every auth() call.
  const token = await new SignJWT({ email: user.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret());

  const jar = await cookies();
  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax', // blocks cross-site form posts while keeping normal navigation
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (token) {
    // Revoke the session itself, not just the browser's copy, so a copied cookie stops working too.
    // Best effort: a cookie that does not verify (or no key in production) has nothing to revoke.
    try {
      const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
      if (payload.jti) revoke(payload.jti, payload.exp ?? 0);
    } catch {
      // nothing to revoke
    }
  }
  jar.delete(COOKIE_NAME);
}

/** Throws when there is no session. Use at the top of protected handlers. */
export async function requireSession(): Promise<Session> {
  const session = await auth();
  if (!session) {
    const error = new Error('Authentication required') as Error & { status: number };
    error.status = 401;
    throw error;
  }
  return session;
}

/** Throws when the session lacks the permission. */
export async function requirePermission(permission: Permission): Promise<Session> {
  const session = await requireSession();
  if (!can(session.user.role, permission)) throw new ForbiddenError(permission);
  return session;
}

/** The audit actor for the current request. */
export async function currentActor(): Promise<{ id: string; name: string }> {
  const session = await auth();
  return session ? { id: session.user.id, name: session.user.name } : { id: 'system', name: 'System' };
}
