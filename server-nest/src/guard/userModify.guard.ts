import { CanActivate, ExecutionContext,Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { User } from '@xormon/service/users/User';
import { In, Repository } from 'typeorm';

@Injectable()
export class UserModifyGuard implements CanActivate {
  constructor(
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const method = request.method.toUpperCase();

    const user = await User.getUserByRequest(request, true);
    const readonly = user.readonly;

    const modifyMethods = ["POST", "PUT", "DELETE"];

    return (!readonly || !modifyMethods.includes(method));
  }

}
