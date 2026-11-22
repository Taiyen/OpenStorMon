import { Module } from '@nestjs/common';
import { ConfigurationModule } from '../../configuration/configuration.module';
import { OsAgentsPublicController } from './os-agents.public.controller';
import { OsAgentsPublicService } from './os-agents.public.service';

@Module({
  imports: [ConfigurationModule],
  controllers: [OsAgentsPublicController],
  providers: [OsAgentsPublicService],
})
export class OsAgentsPublicModule {}
