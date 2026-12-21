import type { RegionCode } from '../types';

/**
 * Profile rules shared by the app and the server. The server runs the same
 * checks again (a database trigger in the cloud phases) so they can't be
 * skipped by a modified app.
 */

export const REGIONS: { code: RegionCode; name: string; flag: string }[] = [
  { code: 'IN', name: 'India', flag: '\u{1F1EE}\u{1F1F3}' },
  { code: 'AU', name: 'Australia', flag: '\u{1F1E6}\u{1F1FA}' },
  { code: 'US', name: 'United States', flag: '\u{1F1FA}\u{1F1F8}' },
  { code: 'GB', name: 'United Kingdom', flag: '\u{1F1EC}\u{1F1E7}' },
];

/**
 * Starter blocklist. It is deliberately short: the production list will be
 * a maintained table in the database plus a moderation service.
 */
const BLOCKED_ROOTS = [
  'fuck', 'shit', 'cunt', 'bitch', 'bastard', 'dick', 'cock', 'pussy', 'slut', 'whore',
  'nigg', 'fag', 'retard', 'rapist', 'nazi', 'hitler', 'porn', 'chutiya', 'madarchod',
  'bhenchod', 'gandu', 'randi', 'wanker', 'twat', 'admin', 'moderator', 'bizquest',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's' };

function normaliseForCheck(name: string): string {
  return name
    .toLowerCase()
    .split('')
    .map((c) => LEET[c] ?? c)
    .join('')
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
}

export function validateUsername(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 3 || trimmed.length > 20) return 'Use 3 to 20 characters';
  if (!/^[A-Za-z0-9_]+$/.test(trimmed)) return 'Letters, numbers and _ only';
  const check = normaliseForCheck(trimmed);
  const raw = trimmed.toLowerCase();
  if (BLOCKED_ROOTS.some((w) => check.includes(w.replace(/(.)\1+/g, '$1')) || raw.includes(w))) {
    return 'Please choose a different name';
  }
  return null;
}

export function validateEmail(email: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) ? null : 'Enter a valid email';
}

export function validatePassword(password: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Use letters and numbers';
  return null;
}

/** Accepts international format, e.g. +61 412 345 678. Verification by SMS comes later. */
export function validatePhone(phone: string): string | null {
  const digits = phone.replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(digits) ? null : 'Use international format, e.g. +61 412 345 678';
}
