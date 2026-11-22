import { Injectable, CanActivate, ExecutionContext, Request } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { App } from '@xormon/service/configuration/App';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '@xormon/service/users/User';

import { Architecture } from '@xormon/service/architecture/Architecture';
import { mayAdminister } from '@xormon/service/users/AdminRules';

@Injectable()
export class AdminRolesGuard implements CanActivate {

  constructor(private reflector: Reflector) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const user = await User.getUserByRequest(request, true);
    // denied regardless, and resolving the hw type below throws on an unknown one
    if (!user || user.readonly) return false;

    const url = new URL('https://do.not.care' + response.req.url);
    const classParam = url.searchParams.get('class') ?? request?.body?.class;
    const hwTypeParam = url.searchParams.get('hw_type') ?? request?.body?.hw_type;
    const hwTypeEntry = await Architecture.getHwType(hwTypeParam);
    const classValue = classParam ? classParam : hwTypeEntry.class.toString();

    return mayAdminister(user, classValue, hwTypeParam);
  }
}
