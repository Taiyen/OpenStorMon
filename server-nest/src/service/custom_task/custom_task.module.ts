import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomTask } from '@entity/customTask.entity';
import { CustomTaskMailGroupRelations } from '@entity/customTaskMailGroupRelations.entity';
import { CustomTaskController } from './custom_task.controller';
import { CustomTaskService } from './custom_task.service';
import { User } from '@entity/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([CustomTask, CustomTaskMailGroupRelations, User]),
  ],
  controllers: [CustomTaskController],
  providers: [CustomTaskService],
  exports: [CustomTaskService],
})

export class CustomTaskModule { }
