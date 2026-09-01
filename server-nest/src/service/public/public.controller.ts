import { Body, Controller, Get, HttpStatus, Post, UsePipes } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiKeyResponseDTO, PublicEndpointsResponseDTO } from '@xormon/common/publicApi.dto';
import { TokenRequestDTO } from '@xormon/common/tokenRequest.dto';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import * as Joi from 'joi';
import { ApiKey } from './ApiKey';

@ApiTags('Public')
@Controller('api/public')
export class PublicController {
  constructor(
  ) { }

  /** get all endpoints */
  @Get('v1/')
  getEndpoints(): PublicEndpointsResponseDTO {
    return {
      statusCode: HttpStatus.OK,
      data: []
    }
  }

  /** generate api key */
  @Post('v1/auth')
  @UsePipes(new JoiValidationPipe(Joi.object({
    username: Joi.string().required(),
    password: Joi.string().required(),
  })))
  async generateApiKey(@Body() authRequest: TokenRequestDTO): Promise<ApiKeyResponseDTO> {
    const apiKey = await ApiKey.authAndGenerate(authRequest.username, authRequest.password);
    if (apiKey) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          apiKey: apiKey.api_key,
          expiration: apiKey.expiration
        }
      }
    }
  }
}
