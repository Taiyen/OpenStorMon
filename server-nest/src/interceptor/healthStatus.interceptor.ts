import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import { MenuLink } from '@dto/menuResponse.dto';
import { User as UserEntity } from '@entity/user.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { User } from '@xormon/service/users/User';
import { ApiKey } from '@xormon/service/public/ApiKey';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';

@Injectable()
export class HealthStatusInterceptor implements NestInterceptor {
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
          if (groupIds.includes(1)) {
            return data;
          }

          const items = data.data;
          let filteredItems = [];

          for (let item of items) {
            let filteredDevices = [];
            for (let device of item.devices) {
              let itemStatus;
              if (device.item_id) {
                itemStatus = await ACLCheck.getItemStatus(groupIds, device.item_id, false);
              }
              else {
                itemStatus = await ACLCheck.getHwTypeStatus(groupIds, device.hw_type, true);
              }
              if (itemStatus === ITEM_STATUS.granted) {
                filteredDevices.push(device);
              }
            }
            // the count describes only what this user may see, so a bucket left empty stays at 0
            let tmpItem = Object.assign({}, item);
            tmpItem.devices = filteredDevices;
            tmpItem.count = filteredDevices.length;
            filteredItems.push(tmpItem);
          }

          return {
            statusCode: data.statusCode,
            data: filteredItems
          };
        })
      );
  }
}
