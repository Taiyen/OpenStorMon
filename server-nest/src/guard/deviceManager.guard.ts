import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { User } from '@xormon/service/users/User';

import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { Any } from 'typeorm';

@Injectable()
export class DeviceManagerGuard implements CanActivate {

  constructor(protected readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const user = await User.getUserByRequest(request, true);

    const groupIds = user.groups.map((group) => group.group_id);

    const isAdmin = groupIds.some((group_id) => (group_id === 1));

    if (isAdmin) {
      return true;
    }

    const rulesRepository = getDataSource().getRepository(AdminGroup);
    const rule = await rulesRepository.findOne({
      relations: { group: true },
      where: {
        group: { group_id: Any(groupIds) },
      }
    });

    return (rule !== null);
  }
}
