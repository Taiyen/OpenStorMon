import { HttpStatus, Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { User } from '@xormon/service/users/User';
import { Settings } from '@xormon/service/configuration/Settings';

@Injectable()
export class LockedUserMiddleware implements NestMiddleware {

  constructor() {}

  async use(req: Request, res: Response, next: NextFunction) {
    const user = await User.findUserByUsername(req.body.username);

    if (user && user.locked) {
      await User.incrementLoginAttempt(user.username);
      return res.status(HttpStatus.METHOD_NOT_ALLOWED).send({
        statusCode: HttpStatus.METHOD_NOT_ALLOWED,
        error: 'Locked account',
        message: 'Your account is locked due to failed login attempts',
      });
    } else {
      return next();
    }
  }
}
