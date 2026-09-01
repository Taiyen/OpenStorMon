import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@xormon/entity/user.entity';
import { SearchController } from './search.controller';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [SearchController],
  providers: [],
  exports: [],
})
export class SearchModule {}
