/* ════════════════════════════════════════════════════════════════════
   Where to send a user after sign-in (decision D2).

   The `from` parameter comes from the URL, so it is untrusted. Only a
   same-origin path is accepted; anything else returns null and the caller
   uses its default. Browsers strip tabs and newlines from URLs, so
   "/\t/evil.example" would become "//evil.example": whitespace, control
   characters and backslashes are refused outright.

   No imports on purpose: this module is shared by a Server Action and a
   page, and it is unit-tested directly.
   ════════════════════════════════════════════════════════════════════ */

const MAX_LENGTH = 500;
const ORIGIN = 'https://astra.invalid';
/** Sign-in is never a destination: it would bounce straight back. */
const SIGN_IN_PATH = /^\/sign-in(?:[/?#]|$)/;

export function safeNextPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_LENGTH) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (/[\\\s\u0000-\u001f\u007f-\u009f]/.test(value)) return null;
  if (SIGN_IN_PATH.test(value)) return null;
  try {
    return new URL(value, ORIGIN).origin === ORIGIN ? value : null;
  } catch {
    return null;
  }
}
