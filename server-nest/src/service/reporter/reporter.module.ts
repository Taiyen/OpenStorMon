import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MailGroup } from '@xormon/entity/mailGroup.entity';
import { Report } from '../../entity/report.entity';
import { ReportFile } from '../../entity/reportFile.entity';
import { ReportItem } from '../../entity/reportItem.entity';
import { ReportTemplateService } from './ReportTemplate.service';
import { ReporterController } from './reporter.controller';
import { ReporterService } from './reporter.service';
import { ItemGroup } from '@xormon/entity/itemGroup.entity';
import { User } from '@xormon/entity/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Report, MailGroup, ReportFile, ReportItem, ItemGroup, User])],
  controllers: [ReporterController],
  providers: [ReporterService, ReportTemplateService],
  exports: [],
})
export class ReporterModule {}
