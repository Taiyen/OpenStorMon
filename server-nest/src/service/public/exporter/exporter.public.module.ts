import { Module } from '@nestjs/common';
import { ExporterModule } from '@xormon/service/exporter/exporter.module';
import { ExporterService } from '@xormon/service/exporter/exporter.service';
import { ExporterPublicController } from './exporter.public.controller';

@Module({
  imports: [
    ExporterModule
  ],
  controllers: [
    ExporterPublicController
  ],
  providers: [
    ExporterService
  ],
  exports: [],
})
export class ExporterPublicModule {}
