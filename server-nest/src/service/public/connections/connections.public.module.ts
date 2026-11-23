import { Module } from '@nestjs/common';
import { HealthStatusModule } from '@xormon/service/health_status/healthStatus.module';
import { ConnectionsPublicController } from './connections.public.controller';
import { ConnectionsPublicService } from './connections.public.service';

@Module({
  imports: [HealthStatusModule],
  controllers: [ConnectionsPublicController],
  providers: [ConnectionsPublicService],
  exports: [],
})
export class ConnectionsPublicModule {}
