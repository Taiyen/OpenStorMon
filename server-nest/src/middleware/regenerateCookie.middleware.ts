import { HttpStatus, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { ConfigService } from '@nestjs/config';
import { getDataSource } from '../config/dataSource';
import { User } from '../entity/user.entity';
import { TokenContent } from '../common/tokenResponse.dto';
import { Settings } from '../service/configuration/Settings';
import { App } from '@xormon/service/configuration/App';

@Injectable()
export class RegenerateCookieMiddleware implements NestMiddleware {
  private readonly logger = new Logger(RegenerateCookieMiddleware.name);
  private readonly debug: string;

  constructor(private configService: ConfigService) {
    this.debug = configService.get<string>('APP_DEBUG');
  }

  async use(req: Request, res: Response, next: NextFunction) {

    // skip if session authed
    if (req.session['userId']) {
      next();
    } else {
      //jwt
      const jwt = require('jsonwebtoken');

      const secret = App.getSecret();

      if (req.cookies['xormon-token']) {
        const codedToken = req.cookies['xormon-token'];

        try {
          const decoded = await jwt.verify(codedToken, secret);
        
          //regenerate
          if (req.cookies['xormon-token']) {
            const settings = await Settings.get({keys: ['GLOB_TOKEN_EXPIRATION']});
            const expiration = settings['GLOB_TOKEN_EXPIRATION'] && parseInt(settings['GLOB_TOKEN_EXPIRATION']) != 0 ? { expiresIn: settings['GLOB_TOKEN_EXPIRATION'] + "m" } : undefined;

            const user = await getDataSource().getRepository(User).findOne({ where: { username: decoded.username }, relations: { groups: true }})
            const regeneratedToken = await jwt.sign(
              {
                username: user.username,
                email: user.email,
                isAdmin: user.groups.find((group) => group.group_id === 1) ? true : false,
                timezone: user.timezone,
                configuration: user.configuration,
                updated: user.updated,
                groupLabels: user.groups.map(group => group.name)
              } as TokenContent,
              secret,
              expiration
            );
            res.cookie("xormon-token", regeneratedToken);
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
        next();
      }
    }
  }
}
