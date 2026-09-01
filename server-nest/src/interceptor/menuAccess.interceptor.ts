import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { ITEM_STATUS } from '@xormon/common/constants/aclResponse.constants';
import { MenuLink } from '@xormon/common/menuResponse.dto';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { StorageGroup } from '@xormon/entity/storageGroup.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { In, QueryFailedError, Repository } from 'typeorm';

@Injectable()
export class MenuAccessInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>,
    @InjectRepository(AgentMapping) private agentMappingRepository: Repository<AgentMapping>
  ) { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const caller = context.getHandler().name;

    const user = await User.getUserByRequest(request, true);
    const groupIds = user.groups.map(group => group.group_id);

    const url = response.req.url;
    const tmpUrl = new URL('https://do.not.care' + url);
    const sgroup_id = tmpUrl.searchParams.get('sgroup_id');
    let itemId = tmpUrl.searchParams.get('item_id') ?? tmpUrl.searchParams.get('ids');

    if (itemId && itemId.includes(":::")) {
      itemId = itemId.split(":::")[0];
    }

    itemId = itemId ? itemId.replaceAll(" ", "+") : itemId;

    /* find mapping */
    let agent;
    try {
      if (caller === 'getPage' && itemId) {
        agent = await this.agentMappingRepository.findOne({ where: { item_id: itemId } });
      }
    } catch (err) {
      console.error(err);
      // TODO pass warning, keep rest of page in response
    }

    return next
      .handle()
      .pipe(
        map(async (data) => {
          /* allow for Admin group */
          if (groupIds.includes(1)) {
            return data;
          }

          let isMenuTree = false;
          let path = url.replace(MenuLink.API_URL_PAGE, '');
          if (caller === "getSubsystem") {
            isMenuTree = true;
            path = url.replace('/api/menu/v1/folder/hw_type/', '');
          }
          if (caller === 'getPath') {
            isMenuTree = true;
            path = url.replace('/api/menu/v1/getpath/', '');
          }
          let tmpPath = path.split('/');

          let hwType = tmpPath[0];

          if (caller === 'getTab') {
            /* currently only used in dashboard heatmap, pass */
            return data;
          }
          else if (caller === 'subsystemWithHwTypeAndClass') {
            const filteredItems = await ACLCheck.filterSearchSubsystems(groupIds, data.data);
            return {
              statusCode: data.statusCode,
              message: data.message,
              data: filteredItems
            };
          }
          else if (caller === 'getPage' || caller === 'getPath') {
            let itemStatus;
            if ((hwType === 'sgroup') && sgroup_id) {
              itemStatus = await ACLCheck.getClassStatus(groupIds, 'storage', false);
            }
            else if (itemId) {
              let itemIdIsStorageGroupId;
              try {
                itemIdIsStorageGroupId = ((await getDataSource().getRepository(StorageGroup).findOne({
                  where: [
                    {
                      storage_group_id: itemId,
                      group_id: In(groupIds),
                    },
                    {
                      storage_group_id: itemId,
                      user_id: user.user_id,
                    },
                  ],
                })) !== null);
              } catch (err) {
                if (!(err instanceof QueryFailedError)) {
                  throw err;
                }
                itemIdIsStorageGroupId = false;
              }
              if (itemIdIsStorageGroupId) {
                itemStatus = ITEM_STATUS.granted;
              }
              else if (hwType && hwType === 'sgroup') {
                itemStatus = await ACLCheck.getClassStatus(groupIds, 'storage', false);
                if (itemStatus === ITEM_STATUS.partial) {
                  itemStatus = await ACLCheck.getItemStatus(groupIds, itemId, false);
                }
              }
              else {
                itemStatus = await ACLCheck.getItemStatus(groupIds, itemId, false);
              }
            }
            else if (hwType && hwType === 'sgroup') {
              itemStatus = await ACLCheck.getClassStatus(groupIds, 'storage', false);
            }
            else if (hwType && ["san", "lan", "storage", "tape"].includes(hwType)) {
              itemStatus = await ACLCheck.getClassStatus(groupIds, hwType, false);
            }
            else if (hwType) {
              itemStatus = await ACLCheck.getHwTypeStatus(groupIds, hwType, false);
            }

            if ((caller === 'getPage') && (itemStatus !== ITEM_STATUS.denied)) {
              /* initial content filter */
              let tabs = data.data.tabs;
              for (let tab of tabs) {
                if (tab.content) {
                  for (let box of tab.content) {
                    if (box?.type === 'FourGraphBox') {
                      let filteredIds = (agent && agent !== null) ? box.uuids : await ACLCheck.filterItemsByRulesTopDown(groupIds, box.uuids);
                      box.uuids = filteredIds;
                    }
                  }
                }
              }

              return data;
            }
            // TODO verify whether this breaks something
            // commented out because it put ACL-denied items into menus when accessing through itemId URL
            // else if ((caller === 'getPath') && (itemStatus === ITEM_STATUS.granted)) {
            //   return data;
            // }
            else if (itemStatus === ITEM_STATUS.denied) {
              return {
                statusCode: HttpStatus.FORBIDDEN,
                message: "Access denied",
                error: 'Access denied'
              };
            }
          }
          else if (hwType && hwType === 'sgroups') {
            /* storage groups menu */
            let itemStatus = await ACLCheck.getClassStatus(groupIds, 'storage', false);
            if (itemStatus === ITEM_STATUS.granted) {
              return data;
            }
          }
          else if (caller === "getStorageGroups") {
            for (const menuItem of data.data) {
              const filtered = await ACLCheck.filterMenuItems(groupIds, menuItem.devices.map(x => ({...x, itemId: x.item_id})));
              menuItem.devices = filtered;
            }
            return data;
          }
          else if (caller === "getTopologyTree") {
            const filtered = await ACLCheck.filter(groupIds, data.data);
            return {
              ...data,
              data: filtered,
            };
          }

          /* presumably menu folder */
          const menuItems = data.data;
          let filteredItems = [];

          filteredItems = await ACLCheck.filterMenuItems(groupIds, menuItems, url);
          if (isMenuTree) {
            const filterItems = async (items) => {
              for (const item of items) {
                if (item.children && item.children.length > 0) {
                  item.children = await ACLCheck.filterMenuItems(groupIds, item.children, item.url);
                  await filterItems(item.children);
                }
              }
            }
            await filterItems(filteredItems);
          }

          return {
            statusCode: data.statusCode,
            message: data.message,
            data: filteredItems
          };
        })
      );
  }
}
