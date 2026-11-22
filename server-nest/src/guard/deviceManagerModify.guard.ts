import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { User } from '@xormon/service/users/User';

import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';

import { DeviceManagerGuard } from './deviceManager.guard';

@Injectable()
export class DeviceManagerModifyGuard extends DeviceManagerGuard implements CanActivate {

  constructor(protected readonly reflector: Reflector) {
    super(reflector);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const method = request.method.toUpperCase();
    const modifyMethods = ["POST", "PUT", "DELETE"];
    if (modifyMethods.includes(method)) {
      const isDeviceManager = await super.canActivate(context);
      return isDeviceManager;
    }
    return true;
  }
}
