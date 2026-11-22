import { Module } from '@nestjs/common';
import { TagModule } from '@xormon/service/tag/tag.module';
import { TagService } from '@xormon/service/tag/tag.service';
import { TagPublicController } from './tag.public.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tag } from '@entity/tag.entity';
import { TagValue } from '@entity/tagValue.entity';
import { TagValueItem } from '@entity/tagValueItem.entity';
import { User } from '@entity/user.entity';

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
