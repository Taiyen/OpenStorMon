import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { XbotTrialStatus } from '@dto/pyxbot-agent.dto';
import { XormonException } from '../../../exception/xormon.exception';
import { AdminGuard } from '../../../guard/admin.guard';
import { LlmModelList } from '../../llm/llmModelList';
import { User } from '../../users/User';
import { XbotTrial } from '../xbot-trial';
import { PyxbotAgentService, XBOT_EVENT_STREAM, clientOf, isProductionBackend, isThreadId, wantsEventStream } from './pyxbot-agent.service';
import { XbotChatBody, XbotRecommendedModels, XbotStreamSink, XbotUser } from './pyxbot-agent.types';

// no-transform keeps compression middleware out, X-Accel-Buffering stops proxy buffering; each event is flushed as written.
export function sseSink(response: Response): XbotStreamSink {
  const flush = () => {
    const flusher = (response as Response & { flush?: () => void }).flush;
    if (typeof flusher === 'function') {
      flusher.call(response);
    }
  };
  return {
    whole: (answer) => {
      response.status(answer.status).type('application/json').send(answer.text);
    },
    open: () => {
      response.status(200);
      response.setHeader('Content-Type', `${XBOT_EVENT_STREAM}; charset=utf-8`);
      response.setHeader('Cache-Control', 'no-cache, no-transform');
      response.setHeader('Connection', 'keep-alive');
      response.setHeader('X-Accel-Buffering', 'no');
      if (typeof response.flushHeaders === 'function') {
        response.flushHeaders();
      }
    },
    frame: (text) => {
      if (!response.writableEnded) {
        response.write(`${text}\n\n`);
        flush();
      }
    },
    end: () => {
      if (!response.writableEnded) {
        response.end();
      }
    },
  };
}

// Manual images are served alongside this by DocImageController (api/pyxbot/v1/doc-image/*).
@ApiTags('Pyxbot')
@ApiBearerAuth()
@Controller('api/pyxbot/v1')
export class PyxbotAgentController {
  constructor(private readonly xbot: PyxbotAgentService) {}

  // SSE only when the client asks for it (Accept: text/event-stream); the turn is dropped if the browser goes away.
  @Post('chat')
  async chat(@Req() request: Request, @Res() response: Response, @Body() body: XbotChatBody): Promise<void> {
    const user = await this.requireUser(request);
    const client = clientOf((name) => request.header(name));
    if (wantsEventStream(request.header('accept'))) {
      const gone = new AbortController();
      response.on('close', () => {
        if (!response.writableFinished) {
          gone.abort();
        }
      });
      await this.xbot.askStream(user, body, client, sseSink(response), gone.signal);
      return;
    }
    const answer = await this.xbot.ask(user, body, client);
    response.status(answer.status).type('application/json').send(answer.text);
  }

  // Never cached: whether the person may still see the objects behind a page is checked again on every read.
  @Get('data/:threadId/:ref')
  async data(
    @Req() request: Request,
    @Res() response: Response,
    @Param('threadId') threadId: string,
    @Param('ref') ref: string,
    @Query() query: Record<string, unknown>,
  ): Promise<void> {
    const user = await this.requireUser(request);
    const page = await this.xbot.readPage(user, threadId, ref, query, clientOf((name) => request.header(name)));
    response.status(page.status).set('Cache-Control', 'no-store').type('application/json').send(page.text);
  }

  // Sent via navigator.sendBeacon, so nobody reads the reply - hence 204 with no body.
  @Post('thread/:id/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(@Req() request: Request, @Param('id') id: string): Promise<void> {
    const user = await this.requireUser(request);
    if (!isThreadId(id)) {
      throw new XormonException('That is not a chat thread', HttpStatus.BAD_REQUEST);
    }
    await this.xbot.closeThread(user.user_id, id);
  }

  // Admin-only: each check costs two requests to the model.
  @Post('model/check')
  @UseGuards(AdminGuard)
  async checkModel(@Res() response: Response): Promise<void> {
    const answer = await this.xbot.checkModel();
    response.status(answer.status).set('Cache-Control', 'no-store').type('application/json').send(answer.text);
  }

  // Admin-only: the Test button's question, asked of the saved model as the administrator who pressed it.
  @Post('model/question')
  @UseGuards(AdminGuard)
  async testQuestion(@Req() request: Request, @Res() response: Response): Promise<void> {
    const user = await this.requireUser(request);
    const answer = await this.xbot.askTestQuestion(user, clientOf((name) => request.header(name)));
    response.status(answer.status).set('Cache-Control', 'no-store').type('application/json').send(answer.text);
  }

  // Admin-only: it may use the saved key to ask the provider for its models.
  @Post('model/list')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminGuard)
  async listModels(@Body() body: unknown): Promise<LlmModelList> {
    return this.xbot.listModels(body);
  }

  // Hidden entirely in production (404 before auth is even checked): feedback capture is for testing only.
  @Post('feedback')
  async feedback(@Req() request: Request, @Res() response: Response, @Body() body: unknown): Promise<void> {
    if (isProductionBackend()) {
      throw new XormonException('Not found', HttpStatus.NOT_FOUND);
    }
    const user = await this.requireUser(request);
    const answer = await this.xbot.feedback(user, body, clientOf((name) => request.header(name)));
    response.status(answer.status).set('Cache-Control', 'no-store').type('application/json').send(answer.text);
  }

  @Post('starters')
  async starters(@Req() request: Request, @Res() response: Response, @Body() body: unknown): Promise<void> {
    const user = await this.requireUser(request);
    const answer = await this.xbot.starters(user, body, clientOf((name) => request.header(name)));
    response.status(answer.status).set('Cache-Control', 'no-store').type('application/json').send(answer.text);
  }

  // A 429 refusal carries Retry-After via the forwarded headers below.
  @Post('suggest')
  async suggest(@Req() request: Request, @Res() response: Response, @Body() body: unknown): Promise<void> {
    const user = await this.requireUser(request);
    const answer = await this.xbot.suggest(user, body, clientOf((name) => request.header(name)));
    response.status(answer.status).set('Cache-Control', 'no-store');
    for (const [name, value] of Object.entries(answer.headers ?? {})) {
      response.set(name, value);
    }
    response.type('application/json').send(answer.text);
  }

  // Always 200; bindings/suggest default to false rather than erroring when the agent doesn't say.
  @Get('capabilities')
  async capabilities(@Req() request: Request, @Res() response: Response): Promise<void> {
    await this.requireUser(request);
    const offered = await this.xbot.capabilities();
    response.status(200).set('Cache-Control', 'no-store').type('application/json').send(JSON.stringify(offered));
  }

  // Always 200; empty list when the agent cannot say.
  @Get('models')
  async models(@Req() request: Request): Promise<XbotRecommendedModels> {
    await this.requireUser(request);
    return this.xbot.recommendedModels();
  }

  // The chat window says how long the free trial of a free installation lasts
  @Get('trial')
  async trial(@Req() request: Request): Promise<XbotTrialStatus> {
    await this.requireUser(request);
    return XbotTrial.status();
  }

  private async requireUser(request: Request): Promise<XbotUser> {
    const user = await User.getUserByRequest(request, true);
    if (!user || !Number.isInteger(user.user_id) || user.user_id < 1) {
      throw new XormonException('Unauthorized access', HttpStatus.UNAUTHORIZED);
    }
    return user;
  }
}
