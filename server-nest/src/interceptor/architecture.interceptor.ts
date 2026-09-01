import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ITEM_STATUS } from '@xormon/common/constants/aclResponse.constants';
import { MenuLink } from '@xormon/common/menuResponse.dto';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { User } from '@xormon/service/users/User';
import { ApiKey } from '@xormon/service/public/ApiKey';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';

import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { RULE_TYPE } from '@xormon/common/constants/adminGroups.constants';

@Injectable()
export class ArchitectureInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>
  ) { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const caller = context.getHandler().name;

    let user;
    const url = response.req.url;
    const tmpPath = url.split('/');
    if (tmpPath && tmpPath.length > 2 && tmpPath[2] === 'public') {
      user = await ApiKey.getUserByRequest(request, true);
    }
    else {
      user = await User.getUserByRequest(request, true);
    }
    const groupIds = user.groups.map(group => group.group_id);

    return next
      .handle()
      .pipe(
        map(async (data) => {
          /* allow for Admin group */
          if (groupIds.includes(1) && !user.readonly) {
            /* adminGroups */
            for (let item of data.data) {
              item.allowed = true;
            }

            return data;
          }

          const items = data.data;
          let filteredItems = [];

          const tmpUrl = new URL('https://do.not.care' + url);

          if (caller === 'getClasses') {
            const skipAcl = tmpUrl.searchParams.get('skip_acl');
            const classes = items.map((item) => item.class);
            const filteredClasses = skipAcl ? classes : await ACLCheck.filterClasses(groupIds, classes, false);

            for (const item of items) {
              //const itemStatus = await ACLCheck.getClassStatus(groupIds, item.class, false);
              //if (itemStatus !== ITEM_STATUS.denied) {
              if (filteredClasses.includes(item.class)) {
                filteredItems.push(item);
              }
            }
          }
          else if (caller === 'hw_types') {
            const adminGroups = tmpUrl.searchParams.get('admin_groups');
            if (adminGroups === 'true') {
              const rulesRepository = getDataSource().getRepository(AdminGroup);

              for (let groupId of groupIds) {
                for (let item of data.data) {
                  if (item.allowed) {
                    continue;
                  }

                  let found = false;
                  const classRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: groupId }, type: RULE_TYPE.CLASS } });
                  for (let rule of classRules) {
                    if (rule.value == item.class) {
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
                    if (rule.value == item.hw_type) {
                      item.allowed = true;
                      break;
                    }
                  }
                }
              }
            }

            const skipAcl = tmpUrl.searchParams.get('skip_acl');
            const hwTypes = items.map((item) => item.hw_type);
            const filteredHwTypes = skipAcl ? hwTypes : await ACLCheck.filterHwTypes(groupIds, hwTypes, false);

            for (const item of items) {
              if (filteredHwTypes.includes(item.hw_type)) {
                filteredItems.push(item);
              }
            }
          }
          else if ((caller === 'getSubsystems') || (caller === 'subsystems')) {
            const skipAcl = tmpUrl.searchParams.get('skip_acl');
            const classes = items.map((item) => item.class);
            const filteredClasses = skipAcl ? classes : await ACLCheck.filterClasses(groupIds, classes, false);
            const hwTypes = items.map((item) => item.hw_type);
            const filteredHwTypes = skipAcl ? hwTypes : await ACLCheck.filterHwTypes(groupIds, hwTypes, false);
            const subsystems = items.map((item) => ({ hw_type: item.hw_type, subsystem: item.subsystem }));
            const filteredSubsystems = skipAcl ? subsystems : await ACLCheck.filterSubsystems(groupIds, subsystems, false);
            const subHwTypes = new Set<string>(filteredSubsystems.map((x) => x.hw_type));
            const hashedSubsystems = new Set<string>(filteredSubsystems.map(ACLCheck.hashSubsystem));

            for (const item of items) {
              const hash = ACLCheck.hashSubsystem(item);
              if (hashedSubsystems.has(hash)) {
                filteredItems.push(item);
                continue;
              }
              if (subHwTypes.has(item.hw_type)) {
                continue;
              }
              if (filteredClasses.includes(item.class) || filteredHwTypes.includes(item.hw_type)) {
                filteredItems.push(item);
              }
            }
          }
          else if (caller === 'items') {
            const _class = tmpUrl.searchParams.get('cls');
            const hwType = ((_class !== 'san') && (_class !== 'lan')) ? tmpUrl.searchParams.get('hw_type') : undefined;
            const subsys = tmpUrl.searchParams.get('subsystem');
            const strictAcl = tmpUrl.searchParams.get('strict_acl');
            const strict = strictAcl ? (strictAcl === 'true') : true;

            const itemIds = items.map((item) => item.item_id);
            //const filteredIds = await ACLCheck.filterItems(groupIds, itemIds, hwType, subsys);
            const filteredIds = await ACLCheck.filterItemsByRulesTopDown(groupIds, itemIds);
            filteredItems = items.filter((item) => filteredIds.includes(item.item_id));

            if (!strict) {
              for (let item of items) {
                if (filteredIds.includes(item.item_id)) {
                  continue;
                }
                const itemStatus = await ACLCheck.getItemStatus(groupIds, item.item_id, false);
                if (itemStatus !== ITEM_STATUS.denied) {
                  filteredItems.push(item);
                }
              }
            }
          }
          else if (caller === 'parentsByHwTypeAndSubsystem') {
            const hwTypeParam = tmpUrl.searchParams.get('hw_type')
            const hwType = ((hwTypeParam !== 'san') && (hwTypeParam !== 'lan')) ? hwTypeParam : undefined;
            const hwTypeStatus = await ACLCheck.getHwTypeStatus(groupIds, hwType, false);
            if (hwTypeStatus === ITEM_STATUS.granted) {
              filteredItems = items;
            }
            else {
              for (let item of items) {
                const itemStatus = item.item_id
                  ? await ACLCheck.getItemStatus(groupIds, item.item_id, false)
                  : await ACLCheck.isAnySubsysItemGranted(request, item.subsystem, item.hw_type);
                if (itemStatus !== ITEM_STATUS.denied) {
                  filteredItems.push(item);
                }
              }
            }
          }
          else if (caller === 'parentsByClassAndSubsystem') {
            for (const subsystem of items) {
              const subsystemEntry = {
                ...subsystem,
                items: await ACLCheck.filter(groupIds, subsystem.items),
              };
              filteredItems.push(subsystemEntry);
            }
          }
          else if (caller === 'regex' || caller === 'multiRegex' || caller === "preview" || caller === "multiPreview") {
            const strictAcl = tmpUrl.searchParams.get('strict_acl');
            const strict = strictAcl ? (strictAcl === 'true') : true;

            const itemIds = items.map((item) => item.item_id);
            //const filteredIds = await ACLCheck.filterItems(groupIds, itemIds);
            const filteredIds = await ACLCheck.filterItemsByRulesTopDown(groupIds, itemIds);
            filteredItems = items.filter((item) => filteredIds.includes(item.item_id));

            if (!strict) {
              for (let item of items) {
                if (filteredIds.includes(item.item_id)) {
                  continue;
                }
                const itemStatus = await ACLCheck.getItemStatus(groupIds, item.item_id, false);
                if (itemStatus !== ITEM_STATUS.denied) {
                  filteredItems.push(item);
                }
              }
            }
          }

          return {
            statusCode: data.statusCode,
            data: filteredItems
          };
        })
      );
  }
}
