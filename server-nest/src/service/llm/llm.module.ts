import { Module } from '@nestjs/common';
import { LLMController } from './llm.controller';
import { LLMService } from './llm.service';
import { LLMHistory } from '@xormon/entity/llmHistory.entity';
import { LLMHistoryMessage } from '@xormon/entity/llmHistoryMessage.entity';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [TypeOrmModule.forFeature([LLMHistory, LLMHistoryMessage])],
  controllers: [LLMController],
  providers: [LLMService],
  exports: [LLMService],
})
export class LLMModule {}
