import { HttpStatus, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { License } from '@xormon/config/License';
import { XbotTrial } from '@xormon/service/pyxbotagent-bridge/xbot-trial';
import { runAsXbotTrial } from '@xormon/service/pyxbotagent-bridge/xbot-trial-request';
import { NextFunction, Request, Response } from 'express';

@Injectable()
export class FreeVersionMiddleware implements NestMiddleware {

    constructor() { }

    async use(req: Request, res: Response, next: NextFunction) {
        if (await License.hasAnyValid()) {
            next();
        } else if (res.locals.xbotChat && await this.xbotTrialAdmits()) {
            runAsXbotTrial(next);
        } else {
            res.status(HttpStatus.PAYMENT_REQUIRED).send({
                statusCode: HttpStatus.PAYMENT_REQUIRED,
                error: 'Invalid license',
                message: 'This endpoint is not accessible in the free version. The Public Api service is only available to customers with Premium Support: https://xormon.com/support-ng.php',
            });
        }
    }

    // a failure answers as without the trial, never with an error of its own
    private async xbotTrialAdmits(): Promise<boolean> {
        try {
            return await XbotTrial.admits();
        } catch (e) {
            Logger.warn(`The Xbot trial could not be read or started: ${e}`, 'FreeVersionMiddleware');
            return false;
        }
    }
}
