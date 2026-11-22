import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import { MenuLink } from '@dto/menuResponse.dto';
import { TimeseriesResponseDTO } from '@dto/timeseriesResponse.dto';
import { ObjectItem } from '@entity/objectItem.entity';
import { User as UserEntity } from '@entity/user.entity';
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

          // custom sources (netflow) have no object_items behind their series
          if (request.body?.custom?.netflow) {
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
          const itemIds = items.map(item => item.metadata.uuid).filter((uuid): uuid is string => uuid != null);

          const filteredIds = new Set(await ACLCheck.filterTimeseriesIds(groupIds, itemIds));

          // filter items
          // Series without uuid are the aggregates "Others" and "Deleted (N)". They are built in the controller
          // only from items already filtered by ACL there (MetricsController.getMetrics, PerformanceBuilder.setAclGroups),
          // so they can't contain anything the user isn't allowed to see. This is defence in depth only –
          // the controller filter is what makes this passthrough safe.
          for (const metric in data.data.metrics) {
            data.data.metrics[metric] = data.data.metrics[metric].filter(item => item.metadata.uuid == null || filteredIds.has(item.metadata.uuid));
          }

          return data;
        })
      );
  }
}
