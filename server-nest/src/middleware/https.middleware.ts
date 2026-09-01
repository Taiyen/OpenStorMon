import { HttpStatus, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class HttpsMiddleware implements NestMiddleware {

  constructor(
  ) {}

  async use(req: Request, res: Response, next: NextFunction) {
    if (!req.secure) {
      const httpsUrl = `https://${req.hostname}:${req.originalUrl}`;
      res.redirect(HttpStatus.PERMANENT_REDIRECT, httpsUrl);
    } else {
      next();
    }
  }
}
