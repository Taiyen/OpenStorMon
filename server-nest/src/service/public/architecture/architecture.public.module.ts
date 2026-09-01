import { Module } from '@nestjs/common';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { ArchitectureService } from '@xormon/service/architecture/architecture.service';
import { ArchitecturePublicController } from './architecture.public.controller';

@Module({
  imports: [
    ArchitectureModule
  ],
  controllers: [
    ArchitecturePublicController
  ],
  providers: [
    ArchitectureService
  ],
  exports: [],
})
export class ArchitecturePublicModule {}
