import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { User } from '@xormon/service/users/User';

import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { RULE_TYPE } from '@xormon/common/constants/adminGroups.constants';
import { Any } from 'typeorm';

@Injectable()
export class StorageManagerGuard implements CanActivate {

  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const user = await User.getUserByRequest(request, true);
    const { readonly } = user;

    if (readonly) {
      return false;
    }

    const groupIds = user.groups.map((group) => group.group_id);

    const isAdmin = groupIds.some((group_id) => (group_id === 1));

    if (isAdmin) {
      return true;
    }

    const rulesRepository = getDataSource().getRepository(AdminGroup);
    const storageRule = await rulesRepository.findOne({
      relations: { group: true },
      where: {
        group: { group_id: Any(groupIds) },
        type: RULE_TYPE.CLASS,
        value: "storage",
      }
    });
    return (storageRule !== null);
  }
}
