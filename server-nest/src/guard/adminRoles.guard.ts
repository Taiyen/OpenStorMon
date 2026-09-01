import { Injectable, CanActivate, ExecutionContext, Request } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { App } from '@xormon/service/configuration/App';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '@xormon/service/users/User';

import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { RULE_TYPE } from '@xormon/common/constants/adminGroups.constants';
import { Architecture } from '@xormon/service/architecture/Architecture';

@Injectable()
export class AdminRolesGuard implements CanActivate {

  constructor(private reflector: Reflector) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {

    const rulesRepository = getDataSource().getRepository(AdminGroup);

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const user = await User.getUserByRequest(request, true);

    if (!user) return false;

    const { readonly } = user;

    if (readonly) {
      return false;
    }

    const groupIds = user.groups.map((group) => group.group_id);

    const url = new URL('https://do.not.care' + response.req.url);
    const classParam = url.searchParams.get('class') ?? request?.body?.class;
    const hwTypeParam = url.searchParams.get('hw_type') ?? request?.body?.hw_type;
    const hwTypeEntry = await Architecture.getHwType(hwTypeParam);
    const classValue = classParam ? classParam : hwTypeEntry.class.toString();
    const hwTypeValue = hwTypeParam;

    for (let groupId of groupIds) {
      if (groupId == 1) {
        return true;
      }
      else {
        const classRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: groupId }, type: RULE_TYPE.CLASS } });
        for (let rule of classRules) {
          if (rule.value && rule.value == classValue) {
            return true;
          }
        }
        const hwTypeRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: groupId }, type: RULE_TYPE.HWTYPE } });
        for (let rule of hwTypeRules) {
          if (rule.value && rule.value == hwTypeValue) {
            return true;
          }
        }
      }
    }

    return false;
  }
}
