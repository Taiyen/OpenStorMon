import { CallHandler, CanActivate, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ItemsResponseDTO } from '@xormon/common/architecture.dto';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';

@Injectable()
export class TagInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>
  ) { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const user = await User.getUserByRequest(request, true);
    const groupIds = user.groups.map(group => group.group_id);
    const isAdminGroup = groupIds.includes(1) && !user.readonly;

    let ret = next.handle();
    if (!isAdminGroup) {
      ret = ret.pipe(
        map(async (data: ItemsResponseDTO) => {
          const items = data.data;

          const itemIds = items.map((item) => item.item_id);
          const filteredIds = await ACLCheck.filterItemsByRulesTopDown(groupIds, itemIds);

          const filteredItems = items.filter((item) => filteredIds.includes(item.item_id));

          return {
            statusCode: data.statusCode,
            message: data.message,
            data: filteredItems,
          };
        })
      );
    }
    return ret;
  }
}
