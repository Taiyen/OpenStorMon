import { HttpStatus, Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { XormonException } from '@xormon/exception/xormon.exception';
import { App } from '@xormon/service/configuration/App';

/** Origin of the UI dev server, the only cross-origin browser client the API accepts outside production. */
const DEV_ORIGINS = ['http://localhost:3003'];

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const isDevOrigin = (origin: string | undefined) => !App.isProduction() && DEV_ORIGINS.includes(origin);

/** CORS `origin` callback shared by HTTP and socket.io; resolved per request, so NODE_ENV can load after import. */
export const corsOrigin = (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) =>
  cb(null, isDevOrigin(origin));

/**
 * CSRF guard: a state-changing browser request must come from the app's own origin, the login
 * included. Complements SameSite=Lax, which still trusts other ports and subdomains of the site.
 */
@Injectable()
export class OriginMiddleware implements NestMiddleware {

  use(req: Request, res: Response, next: NextFunction) {
    if (!SAFE_METHODS.has(req.method) && !OriginMiddleware.isAllowed(req)) {
      throw new XormonException('Cross-site request rejected', HttpStatus.FORBIDDEN);
    }
    next();
  }

  static isAllowed(req: Request): boolean {
    const origin = req.header('origin');
    if (isDevOrigin(origin)) {
      return true;
    }
    // set by the browser itself, so it survives a reverse proxy that rewrites Host
    const site = req.header('sec-fetch-site');
    if (site) {
      return site === 'same-origin' || site === 'none';
    }
    // older browsers: the full Origin must match the request's own origin; no Origin at all means no browser
    return !origin || origin === `${req.protocol}://${req.host}`;
  }
}
