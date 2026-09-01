import { Module } from '@nestjs/common';
import { LLMPublicController } from './llm.public.controller';
import { LLMModule } from "../../llm/llm.module";

@Module({
  imports: [
    LLMModule
  ],
  controllers: [
    LLMPublicController
  ],
  providers: [],
  exports: [],
})
export class LLMPublicModule { }
