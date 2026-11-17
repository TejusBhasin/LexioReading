// Login code helpers — shared by the loginCode backend function.
export const CODE_LENGTH = 95;

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SPECIALS = '!@#$%^&*()-_=+[]{};:,.?/~|';
const ALL = UPPER + LOWER + DIGITS + SPECIALS;

function randomInt(max: number): number {
  const limit = 256 - (256 % max);
  const buf = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

function randomChar(set: string): string {
  return set[randomInt(set.length)];
}

// 95 characters, guaranteed to contain uppercase, lowercase, a digit and a
// symbol, then shuffled so the guaranteed classes aren't always up front.
export function generateLoginCode(): string {
  const chars: string[] = [
    randomChar(UPPER),
    randomChar(LOWER),
    randomChar(DIGITS),
    randomChar(SPECIALS),
  ];
  while (chars.length < CODE_LENGTH) chars.push(randomChar(ALL));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

// Constant-time comparison so a wrong code leaks no timing information.
export function matchesCode(submitted: string, expected: string): boolean {
  const a = new TextEncoder().encode(String(submitted || ''));
  const b = new TextEncoder().encode(String(expected || ''));
  if (!b.length || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}