import { Module } from '@nestjs/common';
import { DocImageController } from './doc-image.controller';
import { PyxbotMcpService } from './pyxbot-mcp.service';
import { LlmKeyAtRestService } from './agent/llm-key-at-rest.service';
import { PyxbotAgentKeysService } from './agent/pyxbot-agent-keys.service';
import { PyxbotAgentController } from './agent/pyxbot-agent.controller';
import { PyxbotAgentService } from './agent/pyxbot-agent.service';
import { GlobalStatusPublicModule } from '../public/health_status/global-status.public.module';
import { ArchitectureModule } from '../architecture/architecture.module';
import { ArchitectureService } from '../architecture/architecture.service';
import { deviceCounterOf } from './agent/pyxbot-agent-devices';
import { XBOT_DEVICE_COUNTER } from './agent/pyxbot-agent.types';

// Nest's side of the xbot agent (the agent lives in server-nest/pyxbotagent)
@Module({
  // the chat reads the status page's devices; hosted here so no core module changes; the model check counts devices
  imports: [GlobalStatusPublicModule, ArchitectureModule],
  controllers: [PyxbotAgentController, DocImageController],
  providers: [
    PyxbotMcpService, PyxbotAgentService, PyxbotAgentKeysService, LlmKeyAtRestService,
    { provide: XBOT_DEVICE_COUNTER, useFactory: deviceCounterOf, inject: [ArchitectureService] },
  ],
  exports: [PyxbotMcpService],
})
export class PyxbotAgentBridgeModule {}
