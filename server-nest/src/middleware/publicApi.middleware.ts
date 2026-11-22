import { HttpStatus, Injectable, Logger, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { ApiKey } from '@xormon/service/public/ApiKey';
import { isXbotChatKey } from '@xormon/service/pyxbotagent-bridge/agent/pyxbot-agent-keys.service';
import { User } from '@xormon/service/users/User';

@Injectable()
export class PublicApiMiddleware implements NestMiddleware {

    constructor() { }

    async use(req: Request, res: Response, next: NextFunction) {
        // Authenticated via the `apiKey` header, not cookies, so it's safe to open this API up to any
        // browser origin (e.g. a Grafana instance calling it from a data source plugin), independently
        // of the strict same-origin allowlist in main.ts that guards cookie-authenticated routes.
        res.header('Access-Control-Allow-Origin', req.header('Origin') ?? '*');
        // This API is authenticated via the `apiKey` header, never cookies, so it must never claim
        // Allow-Credentials: true — combined with the reflected origin above, that would let any
        // website read cross-origin responses made with the browser's ambient credentials. The global
        // CORS config in main.ts sets this unconditionally for every response, so it has to be undone
        // here explicitly rather than just not set.
        res.removeHeader('Access-Control-Allow-Credentials');
        res.header('Vary', 'Origin');
        res.header('Access-Control-Allow-Headers', req.header('Access-Control-Request-Headers') ?? 'Content-Type, apiKey');
        res.header('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, PATCH, HEAD, OPTIONS');
        // A CORS preflight OPTIONS request never carries the apiKey header, so it must be answered here,
        // before the check below would otherwise reject it with 401.
        if (req.method === 'OPTIONS') {
            return res.sendStatus(204);
        }

        if ((req.header('apiKey') || req.header('apikey'))) {
            const apiKey = req.header('apiKey') ? req.header('apiKey') : req.header('apikey');

            const key = await ApiKey.findValid(apiKey);
            if (key) {
                // FreeVersionMiddleware lets the Xbot chat of a free installation through during its trial
                res.locals.xbotChat = isXbotChatKey(key);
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
