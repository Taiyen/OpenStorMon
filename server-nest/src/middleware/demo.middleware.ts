import { HttpStatus, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class DemoMiddleware implements NestMiddleware {
  constructor() {}

  async use(req: Request, res: Response, next: NextFunction) {
    return res.status(HttpStatus.METHOD_NOT_ALLOWED).send({
      statusCode: HttpStatus.METHOD_NOT_ALLOWED,
      error: 'Demo',
      message: 'This action is not available in the demo version',
    });
  }
}
