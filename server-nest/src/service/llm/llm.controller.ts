import { Body, Controller, Delete, Get, HttpStatus, Param, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { LLMService } from './llm.service';
import { LLMHistoryResponseDTO, LLMRequest, LLMResponseDTO, LLMSuggestionRequest, LLMSuggestionsResponseDTO } from '@xormon/common/llm.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Post } from '@nestjs/common/decorators';
import { Request } from 'express';
import { User } from '../users/User';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';

@ApiTags('LLM')
@ApiBearerAuth()
@Controller('api/llm')
export class LLMController {
  constructor(private readonly llmService: LLMService) {}

  @Get('v1/test')
  async test(@Req() request: Request,): Promise<BasicResponseDTO> {

    if (!await this.llmService.checkLLM()) {
      throw new XormonException('LLM is not configured', HttpStatus.BAD_REQUEST);
    }

    const response = await this.llmService.chat("I am testing your functionality. To confirm, just reply with the text: TEST", [], "", request, undefined, true);
    if (!response.message.includes("TEST")) {
      console.error(`[LLM Test] Failed response: ${JSON.stringify(response, null, 2)}`);
      throw new XormonException('LLM test failed', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: 200,
      message: `LLM test passed successfully.`,
    }
  }

  @Post('v1/suggestions')
  async suggestions(
    @Req() request: Request,
    @Body() llmSuggestionRequest: LLMSuggestionRequest
  ): Promise<LLMSuggestionsResponseDTO> {

    if (!await this.llmService.checkLLM()) {
      throw new XormonException('LLM is not configured', HttpStatus.BAD_REQUEST);
    }

    const user = await User.getUserByRequest(request, true);

    return {
      statusCode: 200,
      data: {
        message: `Hi, I'm Xbot. What can I help you with?`,
        suggestions: await this.llmService.getSuggestions(user.groups.map(g => g.group_id), llmSuggestionRequest.url),
      },
    };
  }

  @Get('v1/history')
  async history(@Req() request: Request,): Promise<LLMHistoryResponseDTO> {

    if (!await this.llmService.checkLLM()) {
      throw new XormonException('LLM is not configured', HttpStatus.BAD_REQUEST);
    }

    const user = await User.getUserByRequest(request);

    return {
      statusCode: 200,
      data: await this.llmService.getHistory(user.user_id),
    };
  }

  @Delete('v1/history/:topicId')
  async deleteHistory(@Req() request: Request, @Param('topicId') topicId: number): Promise<BasicResponseDTO> {

    if (!await this.llmService.checkLLM()) {
      throw new XormonException('LLM is not configured', HttpStatus.BAD_REQUEST);
    }

    const user = await User.getUserByRequest(request);

    await this.llmService.deleteHistory(topicId, user.user_id);

    return {
      statusCode: 200,
      message: `Topic ID ${topicId} deleted successfully.`,
    };
  }

  @Post('v1/chat')
  async chat(
    @Req() request: Request,
    @Body() llmRequest: LLMRequest
  ): Promise<LLMResponseDTO> {

    if (!await this.llmService.checkLLM()) {
      throw new XormonException('LLM is not configured', HttpStatus.BAD_REQUEST);
    }

    const user = await User.getUserByRequest(request, true);

    const response = await this.llmService.chat(llmRequest.message, llmRequest.history, llmRequest.url, request, llmRequest.topicId);

    return {
      statusCode: 200,
      data: response,
    };
  }
}
