import { HttpStatus, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { XORMON_TOKEN } from '@xormon/service/token/tokenCookie';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class SessionMiddleware implements NestMiddleware {

  constructor() {}

  async use(req: Request, res: Response, next: NextFunction) {

    // skip if jwt token authed
    if (req.cookies[XORMON_TOKEN] || (req.header('authorization') && req.header('authorization').includes('Bearer'))) {
        next();
    } else {
        if (req.session['userId']) {
            // refresh maxAge
            const timeout = process.env['SESSION_TIMEOUT'] ? parseInt(process.env['SESSION_TIMEOUT']) : 60;
            req.session.cookie.maxAge = timeout === 0 
                ? 365 * 24 * 60 * 60 * 1000  // 1 year
                : timeout * 60 * 1000;
            next();
        } else {
            res.status(HttpStatus.UNAUTHORIZED).send({
                statusCode: HttpStatus.UNAUTHORIZED,
                error: 'Unauthorized access',
            });
        }
    }

    
  }
}