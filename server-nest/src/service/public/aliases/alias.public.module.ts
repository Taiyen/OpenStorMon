import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { AliasPublicController } from './alias.public.controller';
import { AliasService } from '@xormon/service/architecture/alias.service';

@Module({
  imports: [
    ArchitectureModule
  ],
  controllers: [
    AliasPublicController
  ],
})
export class AliasPublicModule {}
