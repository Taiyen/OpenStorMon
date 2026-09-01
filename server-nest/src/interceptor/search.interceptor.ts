import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ITEM_STATUS } from '@xormon/common/constants/aclResponse.constants';
import { MenuLink } from '@xormon/common/menuResponse.dto';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';

@Injectable()
export class SearchInterceptor implements NestInterceptor {
  constructor(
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
        map(async (data) => {
          /* allow for Admin group */
          if (groupIds.includes(1)) {
            return data;
          }

          const searchItems = data.data.items;
          let filteredItems = [];

          const itemIds = searchItems.map((item) => item.item_id);
          //const filteredIds = await ACLCheck.filterItems(groupIds, itemIds);
          const filteredIds = await ACLCheck.filterItemsByRulesTopDown(groupIds, itemIds);
          //const filteredIds = await ACLCheck.filterItemsWithRequest(request, itemIds);
          filteredItems = searchItems.filter((item) => filteredIds.includes(item.item_id));

          /* modify metadata, recalculate paging */
          const tmpUrl = new URL('https://do.not.care' + url);
          const paramPage = tmpUrl.searchParams.get('page');
          const paramLimit = tmpUrl.searchParams.get('limit');
          const page = paramPage ? parseInt(paramPage) : 0;
          const limit = paramLimit ? parseInt(paramLimit) : filteredItems.length;

          let metadata;
          metadata = {
            start: page ? page * limit : 0,
            end: page
              ? page * limit + limit - 1 >= filteredItems.length
                ? filteredItems.length
                : page * limit + limit - 1
              : limit >= filteredItems.length
              ? filteredItems.length - 1
              : limit - 1,
            max: filteredItems.length - 1,
            page: page ? +page : 0,
          };
          if (metadata.start > metadata.max) {
            metadata.info = 'the page number has a higher start index than the max index';
          }

          /*
          for (let item of searchItems) {
            const itemStatus = await ACLCheck.getItemStatus(groupIds, item.item_id, true);
            if (itemStatus === ITEM_STATUS.granted) {
              filteredItems.push(item);
            }
          }
          */

          return {
            statusCode: data.statusCode,
            data: {
                metadata: metadata,
                items: filteredItems
            }
          };
        })
      );
  }
}
