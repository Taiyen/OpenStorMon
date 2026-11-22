import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OtelDestination } from '@entity/otelDestination.entity';
import { OtelExportCursor } from '@entity/otelExportCursor.entity';
import { OtelExportSelection } from '@entity/otelExportSelection.entity';
import { User } from '@entity/user.entity';
import { OtelController } from './otel.controller';
import { OtelService } from './otel.service';

@Module({
  imports: [TypeOrmModule.forFeature([OtelDestination, OtelExportSelection, OtelExportCursor, User])],
  controllers: [OtelController],
  providers: [OtelService],
  exports: [OtelService],
})
export class OtelModule { }
