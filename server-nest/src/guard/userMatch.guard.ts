import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { User } from '@xormon/service/users/User';
import { In, Repository } from 'typeorm';

@Injectable()
export class UserMatchGuard implements CanActivate {
  constructor(
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const { user_id } = await User.getUserByRequest(request, true);

    return (user_id === Number(request.query.user_id ?? request.body.user_id));
  }

}
