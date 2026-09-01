import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';

import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { RULE_TYPE } from '@xormon/common/constants/adminGroups.constants';

@Injectable()
export class AdminGroupsInterceptor implements NestInterceptor {
  constructor() { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {

    const rulesRepository = getDataSource().getRepository(AdminGroup);

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const user = await User.getUserByRequest(request, true);
    const { readonly } = user;

    const groupIds = user.groups.map(group => group.group_id);

    const caller = context.getHandler().name;

    return next
      .handle()
      .pipe(
        map(async (data) => {
          /* block readonly */
          if (readonly) {
            for (const item of data.data) {
              item.allowed = false;
            }
            return data;
          }

          /* allow Admin */
          if (groupIds.includes(1)) {
            for (let item of data.data) {
              item.allowed = true;
            }
            return data;
          }

          for (let groupId of groupIds) {
            for (let item of data.data) {
              if (item.allowed) {
                continue;
              }

              let found = false;
              const classRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: groupId }, type: RULE_TYPE.CLASS } });
              for (let rule of classRules) {
                if (rule.value && rule.value == item.class) {
                  item.allowed = true;
                  found = true;
                  break;
                }
              }
              if (found) {
                continue;
              }
              const hwTypeRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: groupId }, type: RULE_TYPE.HWTYPE } });
              for (let rule of hwTypeRules) {
                if (rule.value && rule.value == item.hw_type) {
                  item.allowed = true;
                  break;
                }
              }
            }
          }

          return data;
        })
      );
  }
}
