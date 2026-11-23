import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MailGroup } from '../../../entity/mailGroup.entity';
import { Report } from '../../../entity/report.entity';
import { ReportItem } from '../../../entity/reportItem.entity';
import { ReporterPublicController } from './reporter.public.controller';
import { ReporterPublicService } from './reporter.public.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Report, MailGroup, ReportItem]),
  ],
  controllers: [ReporterPublicController],
  providers: [ReporterPublicService],
  exports: [],
})
export class ReporterPublicModule {}
