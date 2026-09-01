import { CanActivate, ExecutionContext,Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { User } from '@xormon/service/users/User';
import { In, Repository } from 'typeorm';

@Injectable()
export class AdminModifyGuard implements CanActivate {
  constructor(
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const method = request.method.toUpperCase();
    const user = await User.getUserByRequest(request, true);

    const groupIds = user.groups.map(group => group.group_id);
    const isAdminGroup = groupIds.includes(1);

    const adminMethods = ["POST", "PUT", "DELETE"];

    const { readonly } = user;
    return (!adminMethods.includes(method) || (isAdminGroup && !readonly));
  }

}
