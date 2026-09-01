import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TagController } from './tag.controller';
import { TagService } from './tag.service';
import { User } from '@xormon/entity/user.entity';

// NEW
import { TagValue } from '@xormon/entity/tagValue.entity';
import { TagValueItem } from '@xormon/entity/tagValueItem.entity';
import { Tag } from '@xormon/entity/tag.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      // V2
      Tag,
      TagValue,
      TagValueItem,

      // OTHERS
      User
    ])
  ],
  controllers: [TagController],
  providers: [TagService],  
  exports: [TypeOrmModule, TagService]
})
export class TagModule {}
