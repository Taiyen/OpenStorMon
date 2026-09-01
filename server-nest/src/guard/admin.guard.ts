import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { User } from '@xormon/service/users/User';

@Injectable()
export class AdminGuard implements CanActivate {

  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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
