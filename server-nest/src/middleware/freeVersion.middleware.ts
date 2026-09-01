import { HttpStatus, Injectable, NestMiddleware } from '@nestjs/common';
import { License } from '@xormon/config/License';
import { NextFunction, Request, Response } from 'express';

@Injectable()
export class FreeVersionMiddleware implements NestMiddleware {

    constructor() { }

    async use(req: Request, res: Response, next: NextFunction) {
        if (await License.hasAnyValid()) {
            next();
        } else {
            res.status(HttpStatus.PAYMENT_REQUIRED).send({
                statusCode: HttpStatus.PAYMENT_REQUIRED,
                error: 'Invalid license',
                message: 'This endpoint is not accessible in the free version. The Public Api service is only available to customers with Premium Support: https://xormon.com/support-ng.php',
            });
        }
    }
}
