import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ITEM_STATUS } from '@xormon/common/constants/aclResponse.constants';
import { ItemsResponseDTO } from '@xormon/common/architecture.dto';
import { PredictionRequestDTO } from '@xormon/common/timeseriesRequest.dto';
import { PredictionDTO, TimeseriesResponseDTO } from '@xormon/common/timeseriesResponse.dto';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';

@Injectable()
export class UuidRequestInterceptor implements NestInterceptor {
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

    let isRequestAllowed = true;

    // caller === 'getPrediction'
    if (!groupIds.includes(1)) {
      if (request.data && request.data.item_id) {
        const itemId = request.data.item_id;
        const filteredIds = await ACLCheck.filterItemsByRulesTopDown(groupIds, [itemId]);
        if (filteredIds.length < 1) {
          let isRequestAllowed = false;
          throw new UnauthorizedException('Access denied');
        }
      }
    }

    return next
      .handle()
      .pipe(
        map(async (data) => {
          /* allow for Admin group */
          if (groupIds.includes(1)) {
            return data;
          }

          if (!isRequestAllowed) {
            return {
              statusCode: HttpStatus.FORBIDDEN,
              message: "Access denied",
              error: 'Access denied'
            };
          }
          
          return data;
        })
      );
  }
}
