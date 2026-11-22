import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { App } from '@xormon/service/configuration/App';

// Bearer only, never cookies or sessions: gates routes returning decrypted API tokens.
@Injectable()
export class MicroserviceGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers?.authorization;

    if (!header?.startsWith('Bearer ')) {
      return false;
    }

    const jwt = require('jsonwebtoken');
    try {
      const decoded = await jwt.verify(header.slice('Bearer '.length), App.getSecret());
      return !!decoded?.microservice;
    } catch {
      return false;
    }
  }
}
