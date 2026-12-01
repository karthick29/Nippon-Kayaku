/**
 * URL-safe slug from a display name. Stable and deterministic.
 * Names with no Latin letters (for example, all Greek or Chinese) have no
 * slug text, so they take `fallback` instead of an empty string.
 */
export function slugify(input: string, fallback = 'item'): string {
  const slug = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
    .replace(/-+$/, '');
  return slug || fallback;
}

/**
 * `base`, then `base-2`, `base-3`, ... : the first candidate `isTaken` does
 * not report. Adapters pass a check that covers every row, including
 * soft-deleted ones, because the URL must never be reused.
 */
export function uniqueSlug(base: string, isTaken: (slug: string) => boolean): string {
  if (!isTaken(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!isTaken(candidate)) return candidate;
  }
}
