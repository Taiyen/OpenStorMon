import { Body, Controller, Delete, Get, HttpStatus, Param, Post, Put, Redirect, Req, Res, SetMetadata, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { readFileSync } from 'fs';
import Handlebars from "handlebars";
import { SessionController } from "../session/session.controller";
import { UsersService } from "../users/users.service";
import { OidcService } from "./oidc.service";
import { ArrayResponseDTO, BasicResponseDTO } from "@xormon/common/basicResponse.dto";
import { SsoRolesResponseDTO } from "@xormon/common/groupsResponse.dto";
import { SsoRoleDTO } from "@dto/groupsResponse.dto";
import { FileInterceptor } from "@nestjs/platform-express";
import { XormonException } from "@xormon/exception/xormon.exception";
import path from "path";
import { User } from "@xormon/service/users/User";
import { Audit } from "@xormon/service/configuration/Audit";
import { auditEventId } from "@xormon/entity/auditEvent.entity";
import { App } from "../configuration/App";

@ApiTags('OIDC')
@Controller('api/oidc')
export class OidcController {
  private readonly log = OidcService.logger;

  private readonly templateUserInfo = Handlebars.compile(readFileSync(path.join(__dirname, '/userRoles.hbs'), 'utf8'));

  constructor(private readonly oidcService: OidcService, private readonly userService: UsersService) { }

  @Get('v1/redirect')
  @Redirect()//302
  getSSOredirect(@Req() req: Request) {
    return this.oidcService.getSSOredirectURL(req, OidcService.OIDC_LAND_URL_SSO);
  }

  @Get('v1/login')
  async landSSO(@Res() res: Response) {
    if (App.isProduction()) {
      res.sendFile(__dirname + '/loginSSO.html');
    } else {
      const page = readFileSync(path.join(__dirname, '/loginSSO.html'), 'utf8');
      res.send(page.replace('window.origin', "'*'"));
    }
  }

  @Post('v1/login')
  async login(@Req() req: Request) {
    let usernameHint: string | undefined;
    try {
      const userInfo = await this.oidcService.getUserInfo(req);
      usernameHint = this.oidcService.getSsoUsername(req, userInfo);
      const userRoles = await this.oidcService.getUserRoles(userInfo);
      const isReadonly = await this.oidcService.isReadonly(userRoles);
      const groups = await this.oidcService.getGroupsByRoles(userRoles);
      const isAdmin = SessionController.hasAdminGroup(groups);
      const ssoUsername = usernameHint || userInfo.sub;
      if (!ssoUsername) {
        throw new XormonException('SSO user identifier missing', HttpStatus.UNAUTHORIZED);
      }
      const user = await this.userService.saveSsoUser(ssoUsername, userInfo.email || '', !isAdmin && isReadonly);
      const response = await SessionController.doLogin(user, groups, req);
      await Audit.log(req, auditEventId.LOGIN, undefined, user.user_id);
      return response;
    } catch (e) {
      usernameHint = usernameHint || this.oidcService.getSsoUsername(req);
      if (usernameHint) {
        req.body = { ...(req.body || {}), username: usernameHint };
      }
      await Audit.log(req, auditEventId.LOGIN_FAILED, usernameHint || 'unknown');
      throw e;
    }
  }

  @SetMetadata('roles', ['admin'])
  @Get('v1/redirectTest')
  @Redirect()//302
  getSSOredirectTest(@Req() req: Request) {
    return this.oidcService.getSSOredirectURL(req, OidcService.OIDC_LAND_URL_ROLES);
  }

  @SetMetadata('roles', ['admin'])
  @Get('v1/roles')
  //@Render('./userRoles.hbs')
  async landTest(@Req() req: Request) {
    if (req.query.error) {
      return req.query.error_description || req.query.error;
    }
    return this.templateUserInfo(await this.oidcService.test(req));
  }

  @SetMetadata('roles', ['admin'])
  @Get('v1/group/:groupId/roles')
  async getGroupRoles(@Param('groupId') groupId: number): Promise<SsoRolesResponseDTO> {
    const roles = await this.oidcService.getGroupRoles(groupId);
    return {
      statusCode: HttpStatus.OK,
      data: roles
    };
  }

  @SetMetadata('roles', ['admin'])
  @Put('v1/group/:groupId/role')
  async addRoleToGroup(@Req() request: Request, @Param('groupId') groupId: number, @Body() ssoRole: SsoRoleDTO): Promise<BasicResponseDTO> {
    const groupRole = await this.oidcService.addRoleToGroup(ssoRole.role, groupId);
    if (groupRole) {
      const user = await User.getUserByRequest(request);
      const group = await this.userService.getGroup(groupId);
      Audit.log(request, auditEventId.SSO_ROLE_ADD, group.name, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: `Role ${ssoRole.role} upserted into the group ID ${groupId}`
      };
    }
    return {
      statusCode: HttpStatus.NOT_FOUND
    };
  }

  @SetMetadata('roles', ['admin'])
  @Delete('v1/group/:groupId/role')
  async deleteRoleFromGroup(@Req() request: Request, @Param('groupId') groupId: number, @Body() ssoRole: SsoRoleDTO): Promise<BasicResponseDTO> {
    const result = await this.oidcService.deleteRoleFromGroup(ssoRole.role, groupId);
    if (result.affected === 1) {
      const user = await User.getUserByRequest(request);
      const group = await this.userService.getGroup(groupId);
      Audit.log(request, auditEventId.SSO_ROLE_DELETE, group.name, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: `Role ${ssoRole.role} removed from group ID ${groupId}`
      };
    }
    else if (result.affected === 0) {
      return {
        statusCode: HttpStatus.NOT_FOUND
      };
    } else {
      const msg = `More SSO roles deleted than expected for single role ${ssoRole} and group ID ${groupId}.`;
      this.log.error(msg, result);
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: msg
      };
    }
  }

  @SetMetadata('roles', ['admin'])
  @Get('v1/certificates')
  getFileNames(): ArrayResponseDTO {
    return {
      statusCode: HttpStatus.OK,
      data: this.oidcService.getCertificateNames()
    };
  }

  @Post('v1/certificate')
  @UseInterceptors(FileInterceptor('file'))
  @SetMetadata('roles', ['admin'])
  saveFile(@UploadedFile() file: Express.Multer.File): BasicResponseDTO {
    if (!file.buffer) {
      throw new XormonException("Empty file", HttpStatus.BAD_REQUEST);
    }

    this.oidcService.addCertificate(file.originalname, file.buffer.toString());

    return {
      statusCode: HttpStatus.OK
    };
  }

  @Delete('v1/certificate/:name')
  @SetMetadata('roles', ['admin'])
  deleteFile(@Param('name') fileName: string): BasicResponseDTO {
    if (this.oidcService.deleteCertificate(fileName)) {
      return {
        statusCode: HttpStatus.OK
      };
    } else {
      return {
        statusCode: HttpStatus.NOT_FOUND
      };
    }
  }

}