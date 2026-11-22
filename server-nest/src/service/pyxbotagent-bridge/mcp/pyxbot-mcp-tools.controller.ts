import { Controller, Get, HttpStatus, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { XormonException } from '../../../exception/xormon.exception';
import { User } from '../../users/User';
import { PyxbotMcpService } from '../pyxbot-mcp.service';

// lists MCP tools for the settings page; fetched live from the agent each time so it matches what a client is offered
@ApiTags('Pyxbot')
@ApiBearerAuth()
@Controller('api/pyxbot/mcp')
export class PyxbotMcpToolsController {
  constructor(private readonly pyxbotMcp: PyxbotMcpService) {}

  @Get('tools')
  async tools(@Req() request: Request, @Res() response: Response): Promise<void> {
    const user = await User.getUserByRequest(request);
    if (!user) {
      throw new XormonException('Unauthorized access', HttpStatus.UNAUTHORIZED);
    }
    const listed = await this.pyxbotMcp.toolSummaries();
    response
      .status('error' in listed ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.OK)
      .set('Cache-Control', 'no-store')
      .json(listed);
  }
}
