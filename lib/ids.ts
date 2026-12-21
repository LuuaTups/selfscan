import { randomBytes } from 'node:crypto';

const ALPHA = 'abcdefghijkmnopqrstuvwxyz23456789';

export function id(prefix = '', len = 16) {
  const bytes = randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHA[bytes[i] % ALPHA.length];
  return prefix ? `${prefix}_${s}` : s;
}

export function referralCode() {
  return id('', 7).toUpperCase();
}
