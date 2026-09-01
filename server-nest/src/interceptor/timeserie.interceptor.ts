import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ITEM_STATUS } from '@xormon/common/constants/aclResponse.constants';
import { MenuLink } from '@xormon/common/menuResponse.dto';
import { TimeseriesResponseDTO } from '@xormon/common/timeseriesResponse.dto';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { getLinuxMappedIds, getLinuxMapping } from '@xormon/service/menu/menu/Linux';
import { URL as MenuURL } from '@xormon/service/menu/menu/URL';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';

@Injectable()
export class TimeseriesInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>
  ) { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const caller = context.getHandler().name;

    const user = await User.getUserByRequest(request, true);
    const groupIds = user.groups.map(group => group.group_id);
    const url = response.req.url;

    return next
      .handle()
      .pipe(
        map(async (data:TimeseriesResponseDTO) => {
          // if no metric with items in resp.
          if (!Object.keys(data.data.metrics)[0]) {
            return data;
          }

          // replace mapped agent urls
          const linuxMapping = await getLinuxMapping();
          for (let metric of Object.keys(data.data.metrics)) {
            for (let item of data.data.metrics[metric]) {
              if (item.metadata.url) {
                const url = item.metadata.url;
                if (url.includes('/page/linux/')) {
                  const tmpUrl = new URL('https://do.not.care' + url);
                  const itemId = tmpUrl.searchParams.get('item_id');
                  const group_id = tmpUrl.searchParams.get('group_id');
                  const mapping = linuxMapping.find(item => item.agent_id === itemId);
                  if (mapping) {
                    const objectItem = await this.objectItemsRepository.findOne({ where: { item_id: mapping.item_id } });
                    if (objectItem) {
                      const newURL = MenuURL.generate(objectItem.hw_type, objectItem.subsystem, objectItem.item_id, undefined, undefined, group_id);
                      item.metadata.url = newURL;
                    }
                  }
                }
              }
              if (item.metadata.parent && item.metadata.parent.url) {
                const url = item.metadata.parent.url;
                if (url.includes('/page/linux/')) {
                  const tmpUrl = new URL('https://do.not.care' + url);
                  const itemId = tmpUrl.searchParams.get('item_id');
                  const group_id = tmpUrl.searchParams.get('group_id');
                  const mapping = linuxMapping.find(item => item.agent_id === itemId);
                  if (mapping) {
                    const objectItem = await this.objectItemsRepository.findOne({ where: { item_id: mapping.item_id } });
                    if (objectItem) {
                      const newURL = MenuURL.generate(objectItem.hw_type, objectItem.subsystem, objectItem.item_id, undefined, undefined, group_id);
                      item.metadata.parent.url = newURL;
                    }
                  }
                }
              }
            }
          }

          /* allow for Admin group */
          if (groupIds.includes(1)) {
            return data;
          }

          const items = data.data.metrics[Object.keys(data.data.metrics)[0]];
          const itemIds = items.map(item => item.metadata.uuid);

          //const filteredIds = await ACLCheck.filterItemsWithRequest(request, itemIds);
          const filteredIds = await ACLCheck.filterItemsByRulesTopDown(groupIds, itemIds);

          // place mapped agents back
          for (const itemId of itemIds) {
            let uuid = itemId;
            const mapping = linuxMapping.find(item => item.agent_id === uuid);
            if (mapping) {
              const filteredMappedId = await ACLCheck.filterItemsByRulesTopDown(groupIds, [mapping.item_id]);
              if (filteredMappedId.includes(mapping.item_id)) {
                filteredIds.push(mapping.agent_id);
              }
            }
            else {
              /* workaroutf for Others */
              if (uuid == null) {
                filteredIds.push(uuid);
                continue;
              }

              /* workaround for identifying agent subsystem objects */
              if (uuid.startsWith('Linux_') || uuid.startsWith('power_') || uuid.startsWith('as400_')) {
                let itemWithParents = await ACLCheck.getItemWithParents(uuid);
                if (itemWithParents && itemWithParents.parents) {
                  for (let parent of itemWithParents.parents) {
                    const mapping = linuxMapping.find(item => item.agent_id === parent.parent);
                    if (mapping) {
                      const filteredMappedId = await ACLCheck.filterItemsByRulesTopDown(groupIds, [mapping.item_id]);
                      if (filteredMappedId.includes(mapping.item_id)) {
                        filteredIds.push(uuid);
                        break;
                      }
                    }
                  }
                }
              }
            }
          }

          // filter items
          for (const metric in data.data.metrics) {
            data.data.metrics[metric] = data.data.metrics[metric].filter(item => filteredIds.includes(item.metadata.uuid));
          }

          return data;
        })
      );
  }
}
