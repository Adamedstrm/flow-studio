let counter = 0;

/** Random-enough id for nodes, edges, workflows and runs (no crypto dependency needed). */
export function uid(prefix = ''): string {
  counter = (counter + 1) % 1_000_000;
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36).slice(-5);
  return `${prefix}${time}${rand}${counter.toString(36)}`;
}

export function slugify(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safe = slug || 'node';
  return /^[0-9]/.test(safe) ? `n_${safe}` : safe;
}

/** Returns `base`, or `base_2`, `base_3`… so it does not collide with `taken`. */
export function uniqueKey(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  const root = slugify(base);
  if (!set.has(root)) return root;
  let i = 2;
  while (set.has(`${root}_${i}`)) i += 1;
  return `${root}_${i}`;
}

/** Deterministic 32-bit FNV-1a hash, used for stable simulated identifiers. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function simulatedId(prefix: string, seed: string, length = 6): string {
  const n = hashString(seed).toString(36).toUpperCase().padStart(length, '0');
  return `${prefix}-${n.slice(0, length)}`;
}
