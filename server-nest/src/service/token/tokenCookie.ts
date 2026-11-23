import { CookieOptions } from 'express';
import { App } from '../configuration/App';

export const XORMON_TOKEN = 'xormon-token';

/** Options of the JWT cookie; resolved per call because NODE_ENV is loaded by ConfigModule after import. */
export function tokenCookieOptions(): CookieOptions {
  return { sameSite: App.cookieSameSite(), secure: true, httpOnly: true };
}
