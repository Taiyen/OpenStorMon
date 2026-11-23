import { Module } from '@nestjs/common';
import { ConnectionsPublicModule } from '../../public/connections/connections.public.module';
import { DataStatusPublicModule } from '../../public/data_status/data-status.public.module';
import { PyxbotAgentBridgeModule } from '../pyxbotagent-bridge.module';
import { PyxbotMcpToolsController } from './pyxbot-mcp-tools.controller';
import { PyxbotMcpPublicController } from './pyxbot-mcp.public.controller';

// both controllers share PyxbotAgentBridgeModule's PyxbotMcpService (same agent address and service token)
// the chat's connections and data status routes ride here so NG's own public module stays untouched
@Module({
  imports: [PyxbotAgentBridgeModule, ConnectionsPublicModule, DataStatusPublicModule],
  controllers: [PyxbotMcpPublicController, PyxbotMcpToolsController],
  providers: [],
  exports: [],
})
export class PyxbotMcpPublicModule {}
