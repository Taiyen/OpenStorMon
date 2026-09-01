import { HttpStatus, Injectable, Logger, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { ApiKey } from '@xormon/service/public/ApiKey';
import { User } from '@xormon/service/users/User';

@Injectable()
export class PublicApiMiddleware implements NestMiddleware {

    constructor() { }

    async use(req: Request, res: Response, next: NextFunction) {
        if ((req.header('apiKey') || req.header('apikey'))) {
            const apiKey = req.header('apiKey') ? req.header('apiKey') : req.header('apikey');

            if (await ApiKey.check(apiKey)) {
                next();
            } else {
                res.status(HttpStatus.UNAUTHORIZED).send({
                    statusCode: HttpStatus.UNAUTHORIZED,
                    error: 'Unauthorized access',
                    message: 'Bad or expired API key',
                });
            }
        } else {
            res.status(HttpStatus.UNAUTHORIZED).send({
                statusCode: HttpStatus.UNAUTHORIZED,
                error: 'Unauthorized access',
                message: 'Missing API key',
            });
        }
    }
}
