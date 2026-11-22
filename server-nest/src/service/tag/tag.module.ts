import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TagController } from './tag.controller';
import { TagService } from './tag.service';
import { User } from '@entity/user.entity';

// NEW
import { TagValue } from '@entity/tagValue.entity';
import { TagValueItem } from '@entity/tagValueItem.entity';
import { Tag } from '@entity/tag.entity';
import { TagValueRule } from '@entity/tagValueRule.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      // V2
      Tag,
      TagValue,
      TagValueItem,
      TagValueRule,

      // OTHERS
      User
    ])
  ],
  controllers: [TagController],
  providers: [TagService],
  exports: [TypeOrmModule, TagService]
})
export class TagModule {}
