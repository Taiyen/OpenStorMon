import { Body, Controller, Get, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';
import { BackendResponseDTO, DevicesResponseDTO, LicenseLimitsResponseDTO, LimitsResponseDTO, ServicesResponseDTO, TablesResponseDTO } from './common/backendResponse.dto';
import * as https from "https";
import { BasicResponseDTO } from './common/basicResponse.dto';
import { RemoteInfoDto, RemoteBasicResponseDTO, RemoteResponse } from "@dto/remoteInfo.dto";
import { RequestBuilder, RequestMethod } from './request/request.builder';
import { PROTO } from './common/hostcfgs/hostcfgData.types';
import { response } from 'express';
import { Settings } from "@xormon/service/configuration/Settings";
import { SettingKey } from "./common/settings.dto";
import { License } from "./config/License";

@ApiTags('Backend')
@ApiBearerAuth()
@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
  ) { }

  @Get('/api/info')
  async getInfo(): Promise<BackendResponseDTO> {
    const data = await this.appService.getInfo();

    return {
      statusCode: HttpStatus.OK,
      data: data
    };
  }

  @Get('/api/info/remote/token')
  async getInfoToken(): Promise<BasicResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      message: "Connection succesful"
    };
  }

  @Get('/api/info/remote/license')
  async getInfoLicence(): Promise<BasicResponseDTO> {

    const hasAny = await License.hasAnyValid();

    if (hasAny) {
      return {
        statusCode: HttpStatus.OK,
        message: "Connection succesful"
      };
    } else {
      return {
        statusCode: HttpStatus.FORBIDDEN,
        message: "No valid license found"
      };
    }
  }

  @Post('/api/info/remote')
  async getInfoRemote(@Body() body: RemoteInfoDto): Promise<RemoteBasicResponseDTO> {
    const [firstResponse, secondResponse, thirdResponse] = await this.appService.getInfoRemote(body);
    return {
      data: [firstResponse, secondResponse, thirdResponse],
      statusCode: firstResponse.success && secondResponse?.success && thirdResponse?.success ? HttpStatus.OK : HttpStatus.INTERNAL_SERVER_ERROR
    };
  }

  // @deprecated
  // @Get('/api/info/tables')
  // async getTables(): Promise<TablesResponseDTO> {
  //   const tables = await this.appService.getTables();

  //   return {
  //     statusCode: HttpStatus.OK,
  //     data: tables
  //   };
  // }

  @Get('/api/info/services')
  async getServices(): Promise<ServicesResponseDTO> {
    const services = await this.appService.getServices();

    return {
      statusCode: HttpStatus.OK,
      data: services
    };
  }

  @Get('/api/info/devices')
  async getDevices(): Promise<DevicesResponseDTO> {
    const devices = await this.appService.getDevices(true);

    return {
      statusCode: HttpStatus.OK,
      data: devices
    };
  }

  @Get('/api/info/license')
  async getLicenseLimits(): Promise<LicenseLimitsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.appService.getLicenseLimits()
    };
  }

  @Get('/api/info/limits')
  async getLimits(): Promise<LimitsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.appService.getLimits()
    };
  }

  @Get('/api/welcome')
  async getPublicSettings() {
    let items = await Settings.get({
      keys: ['GLOB_WELCOME_MESSAGE', 'GLOB_WELCOME_MESSAGE_POSITION']
    });

    return {
      statusCode: HttpStatus.OK,
      data: items
    };
  }

  @Get('api/password-policy')
  async getPasswordPolicy() {
    let items = await Settings.get({
      prefix: SettingKey.PASSWORD.PREFIX
    });

    return {
      statusCode: HttpStatus.OK,
      data: items
    };
  }
}
