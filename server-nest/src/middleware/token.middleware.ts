import { HttpStatus, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { ConfigService } from '@nestjs/config';
import { XORMON_TOKEN } from '@xormon/service/token/tokenCookie';
import { App } from '@xormon/service/configuration/App';

@Injectable()
export class TokenMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TokenMiddleware.name);
  private readonly debug: string;

  constructor(private configService: ConfigService) {
    this.debug = configService.get<string>('APP_DEBUG');
  }

  async use(req: Request, res: Response, next: NextFunction) {

    // skip if session authed
    if (req.session && req.session['userId']) {
      next();
    } else {

      // secret
      const secret = App.getSecret();

      //jwt
      const jwt = require('jsonwebtoken');

      if (req.cookies && req.cookies[XORMON_TOKEN] || (req.header('authorization') && req.header('authorization').includes('Bearer'))) {
        const codedToken = req.cookies && req.cookies[XORMON_TOKEN] ? req.cookies[XORMON_TOKEN] : req.header('authorization').replace('Bearer ', '');

        try {
          const decoded = await jwt.verify(codedToken, secret);
          //if (this.debug === 'true') {
          //  this.logger.debug(decoded);
          //}
          if (!decoded.username && !decoded.email && !decoded.microservice && !decoded.proxy) {
            res.status(HttpStatus.UNAUTHORIZED).send({
              statusCode: HttpStatus.UNAUTHORIZED,
              error: 'Unauthorized access',
              message: 'Bad scope',
            });
          }
          next();
        } catch (err) {
          res.status(HttpStatus.UNAUTHORIZED).send({
            statusCode: HttpStatus.UNAUTHORIZED,
            error: 'Unauthorized access',
            message: 'Bad token',
          });
        }
      } else {
        res.status(HttpStatus.UNAUTHORIZED).send({
          statusCode: HttpStatus.UNAUTHORIZED,
          error: 'Unauthorized access',
          message: 'Missing token',
        });
      }

    }
  }
}
