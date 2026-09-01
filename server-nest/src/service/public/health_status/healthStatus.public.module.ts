import { Module } from '@nestjs/common';
import { HealthStatusModule } from '@xormon/service/health_status/healthStatus.module';
import { HealthStatusService } from '@xormon/service/health_status/healthStatus.service';
import { HealthStatusPublicController } from './healthStatus.public.controller';

@Module({
  imports: [
    HealthStatusModule
  ],
  controllers: [
    HealthStatusPublicController
  ],
  providers: [],
  exports: [],
})
export class HealthStatusPublicModule {}
