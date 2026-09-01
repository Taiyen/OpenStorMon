import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { App } from '@xormon/service/configuration/App';
import { User } from '@xormon/service/users/User';

@Injectable()
export class RolesGuard implements CanActivate {

  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {

    const roles = this.reflector.get<string[]>('roles', context.getHandler());
    if (!roles) {
      return true;
    }

    const request = context.switchToHttp().getRequest();

    const user = await User.getUserByRequest(request, true);
    const { readonly } = user;

    if (readonly) {
      return false;
    }

    const isAdmin = user.groups.find((group) => group.group_id === 1) ? true : false;

    return isAdmin;
  }
}
