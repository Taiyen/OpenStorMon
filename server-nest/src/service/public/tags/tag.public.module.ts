import { Module } from '@nestjs/common';
import { TagModule } from '@xormon/service/tag/tag.module';
import { TagService } from '@xormon/service/tag/tag.service';
import { TagPublicController } from './tag.public.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tag } from '@xormon/entity/tag.entity';
import { TagValue } from '@xormon/entity/tagValue.entity';
import { TagValueItem } from '@xormon/entity/tagValueItem.entity';
import { User } from '@xormon/entity/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Tag,
      TagValue,
      TagValueItem,
      User
    ]),
    TagModule
  ],
  controllers: [
    TagPublicController
  ]
})
export class TagPublicModule {}
