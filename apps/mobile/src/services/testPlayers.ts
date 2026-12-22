import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import type { RegionCode } from '@bizquest/game-engine';

import type { SignUpInput } from './types';

/**
 * One-tap players for testing, so nobody has to type an email and password.
 * Each is an ordinary account with a random password that only this phone
 * knows, so the server stays as strict as in production. Shown only when
 * env.testTools is on, which UAT and production builds never are.
 */
export interface TestPlayer {
  username: string;
  email: string;
  password: string;
}

const KEY = 'bq.v1.testPlayers';
const KEEP = 6;

export async function testPlayers(): Promise<TestPlayer[]> {
  return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]') as TestPlayer[];
}

/** Digits only after the prefix, so the name can never trip the username filter. */
export function newTestPlayer(region: RegionCode): SignUpInput {
  const digits = String(Crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0');
  const username = `tester_${digits}`;
  return {
    username,
    // example.com is reserved for this, so it is nobody's address.
    email: `${username}@example.com`,
    password: `t1-${Crypto.randomUUID()}`,
    phone: '+61491570156', // set aside by the Australian regulator for made-up numbers
    region,
  };
}

/** Newest first. */
export async function rememberTestPlayer({ username, email, password }: TestPlayer): Promise<void> {
  const rest = (await testPlayers()).filter((p) => p.email !== email);
  await AsyncStorage.setItem(KEY, JSON.stringify([{ username, email, password }, ...rest].slice(0, KEEP)));
}

export async function forgetTestPlayer(email: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify((await testPlayers()).filter((p) => p.email !== email)));
}
