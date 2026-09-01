import { Controller, Get, Param, Post, Response } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApisResponseDTO } from '@xormon/common/apisResponse.dto';
import { HttpResponse } from '@xormon/dto/HttpResponse';

@ApiTags('External APIs')
@ApiBearerAuth()
@Controller('apis')
export class ApisController {
  private registeredApis = {
    exporter: {
      v1: {
        ip: 'localhost',
        port: '3201',
        type: 'api',
        method: 'POST',
        body: {
          uuid: 'string[]',
          start: 'timestamp',
          end: 'timestamp',
          metric: 'string',
        },
      },
    },
  };

  @Get()
  listApis(): ApisResponseDTO {
    let apis = [];
    for (const [name, item] of Object.entries(this.registeredApis)) {
      let registeredApi: Object = item;
      let api = {
        name: name,
        versions: [],
      };
      for (const [version, value] of Object.entries(registeredApi)) {
        if (value.method === 'POST') {
          api.versions.push({
            version: version,
            endpoint: '/apis/' + name + '/' + version,
            method: value.method,
            body: value.body,
          });
        } else {
          api.versions.push({
            version: version,
            endpoint: '/apis/' + name + '/' + version,
            method: value.method,
          });
        }
      }
      apis.push(api);
    }
    return {
      statusCode: 200,
      data: apis,
    };
  }

  @Post(':api/:version')
  async getApi(@Param() params, @Response() res) {
    if (this.registeredApis[params.api][params.version]) {
      let data = { test: 'test' };
      return HttpResponse.prototype.json(res, data);
    } else {
      return HttpResponse.prototype.error(res, 'bad request');
    }
  }
}
