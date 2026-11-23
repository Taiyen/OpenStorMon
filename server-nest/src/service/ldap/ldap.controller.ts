import { Body, Controller, Delete, Get, HttpException, HttpStatus, Param, Post, Put, UploadedFile, UseInterceptors, UseGuards, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Ldap as LdapDto, LdapCertificatesResponseDTO, LdapGroupsResponse, LdapResponseDTO, LdapSave, LdapsResponseDTO } from '@dto/ldap.dto';
import { LdapService } from './ldap.service';
import { XormonException } from '@xormon/exception/xormon.exception';
import { FileInterceptor } from '@nestjs/platform-express';
import { LdapCertService } from './ldap.cert.service';
import { Ldap } from '@entity/ldap.entity';
import { UsersService } from "@xormon/service/users/users.service";
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';
import { Request } from 'express';
import { User } from "../users/User";
import { request } from "http";
import { AdminGuard } from "../../guard/admin.guard";

@ApiTags('LDAP')
@ApiBearerAuth()
@Controller('api/ldap')
@UseGuards(AdminGuard)
export class LdapController {
  private readonly logger = LdapService.logger;

  constructor(
    private readonly ldapService: LdapService,
    private readonly ldapCertService: LdapCertService,
    private readonly userService: UsersService
  ) { }

  /**
   * Strips the stored technical account password from the entity - `null` tells the client one is stored
   * (and is what it sends back to keep it), `undefined` that there is none.
   */
  private toDto(ldap: Ldap, groups: string[]): LdapDto {
    const { technical_password, _groups, ...rest } = ldap;
    return {
      ...rest,
      technical_password: technical_password ? null : undefined,
      groups: groups
    };
  }

  /**
   * Re-reads a just saved configuration, so that the response holds the whole entity and its groups
   * instead of the generated columns the upsert returns.
   */
  private async savedDto(saved: Ldap): Promise<LdapDto> {
    if (!saved) {
      throw new XormonException("Error occurred while saving the ldap", HttpStatus.INTERNAL_SERVER_ERROR);
    }
    const ldap = await this.ldapService.getLdap(saved.ldap_id);
    return this.toDto(ldap, ldap._groups.map(group => group.ldap_group));
  }

  @Get('v1/')
  async listLdaps(): Promise<LdapsResponseDTO> {
    const ldaps = await this.ldapService.getLdaps();

    return {
      statusCode: HttpStatus.OK,
      data: ldaps.map(ldap => this.toDto(ldap, ldap._groups.map(group => group.ldap_group)))
    };
  }

  @Post('v1/')
  async saveLdap(@Req() request: Request, @Body() saveLdap: LdapSave): Promise<LdapResponseDTO> {
    delete saveLdap.ldap_id; // a new configuration always gets a generated id, never one picked by the client

    try {
      // a disabled configuration is never contacted; the group DNs come from the preceding test when it is
      // still current, and either way the read stays outside the transaction the service opens
      const groupDns = saveLdap.disabled ? [] : await this.ldapService.groupDnsForSave(saveLdap);

      const dto = await this.savedDto(await this.ldapService.createLdap(saveLdap, groupDns));
      const user = await User.getUserByRequest(request);
      Audit.log(request, auditEventId.LDAP_CONFIG_ADD, null, user?.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        data: dto
      };

    } catch (e) {
      this.logger.error("Failed to save LDAP cfg", e);
      throw e;
    }
  }

  @Get('v1/:ldap_id')
  async getLdap(@Param('ldap_id') ldap_id: string): Promise<LdapResponseDTO> {
    const ldap = await this.ldapService.getLdap(ldap_id);

    return {
      statusCode: HttpStatus.OK,
      data: this.toDto(ldap, ldap._groups.map(group => group.ldap_group))
    };
  }

  @Put('v1/:ldap_id')
  async updateLdap(@Req() request, @Param('ldap_id') ldap_id: string, @Body() ldapSave: LdapSave): Promise<LdapResponseDTO> {
    ldapSave.ldap_id = ldap_id;
    try {
      // a disabled configuration is never contacted, so its stored groups are left as they are; otherwise the
      // DNs come from the preceding test when it is still current, and the read stays outside the transaction
      const saved = ldapSave.disabled
        ? await this.ldapService.saveLdap(ldapSave)
        : await this.ldapService.updateLdapWithGroups(ldap_id, ldapSave, await this.ldapService.groupDnsForSave(ldapSave));

      const dto = await this.savedDto(saved);
      const user = await User.getUserByRequest(request);
      Audit.log(request, auditEventId.LDAP_CONFIG_EDIT, null, user?.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        data: dto
      };

    } catch (e) {
      this.logger.error("Failed to update LDAP cfg", e);
      throw e;
    }
  }

  @Delete('v1/:ldap_id')
  async deleteLdap(@Req() request, @Param('ldap_id') ldap_id: string): Promise<BasicResponseDTO> {
    if (await this.ldapService.deleteLdap(ldap_id)) {
      const user = await User.getUserByRequest(request);
      Audit.log(request, auditEventId.LDAP_CONFIG_DELETE, null, user?.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        message: "Ldap deleted successfully"
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'error occurred while deleting the ldap',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Post('v2/test')
  async testLdap(@Body() ldapData: LdapSave): Promise<LdapGroupsResponse> {
    let data: {}, error: HttpException;
    try {
      data = await this.ldapService.testLdapAllGroups(ldapData);
    } catch (e) {
      error = e;
      this.logger.error("LDAP test failed", e);
    }

    if (error) {
      throw new XormonException("Error occurred while testing the ldap cfg", error?.getStatus?.() || HttpStatus.INTERNAL_SERVER_ERROR, String(error));
    }
    return {
      statusCode: HttpStatus.OK,
      data: (data as any[]).map(item => {
        return {
          cn: item.cn ? item.cn : null,
          dn: item.dn ? item.dn : null,
          objectClass: item.objectClass ? item.objectClass : null
        };
      })
    };
  }

  //#region Certificates

  @Get('v2/certificates')
  async listCert(): Promise<LdapCertificatesResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.ldapCertService.getLdapCertificates()
    };
  }

  @Post('v2/certificates')
  @UseInterceptors(FileInterceptor('file'))
  async saveCert(
    @Req() request,
    @UploadedFile() file: Express.Multer.File
  ): Promise<BasicResponseDTO> {
    if (!file.buffer) {
      throw new XormonException("Empty file", HttpStatus.BAD_REQUEST);
    }

    let fileName = file.originalname;
    let checkFileName = true;
    let i = 1;
    while (checkFileName) {
      if (await this.ldapCertService.checkLdapCertificatePath(
        this.ldapCertService.createLdapCertificatePath(fileName)
      )) {
        const fileNameSplit = file.originalname.split(".");
        fileName = `${fileNameSplit[0]}-${i}.${fileNameSplit[1]}`;
        i++;
      } else {
        checkFileName = false;
      }
    }

    if (await this.ldapCertService.saveLdapCertificate(file.buffer.toString(), fileName)) {
      const user = await User.getUserByRequest(request);
      Audit.log(request, auditEventId.LDAP_CERTIFICATE_ADD, null, user?.user_id);
      return {
        message: "The LDAP certificate was uploaded successfully",
        statusCode: HttpStatus.CREATED
      };
    } else {
      throw new XormonException("An error occurred while saving the LDAP certificate", HttpStatus.BAD_REQUEST);
    }
  }

  @Delete('v2/certificate/:ldap_certificate_id')
  async deleteCert(@Req() request, @Param('ldap_certificate_id') ldapCertificateId: string): Promise<BasicResponseDTO> {
    if (!await this.ldapCertService.getLdapCertificate(ldapCertificateId)) {
      throw new XormonException("LDAP not found", HttpStatus.NOT_FOUND);
    }

    if (await this.ldapCertService.deleteLdapCertificates(ldapCertificateId)) {
      const user = await User.getUserByRequest(request);
      Audit.log(request, auditEventId.LDAP_CERTIFICATE_DELETE, null, user?.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: "The LDAP certificate was deleted successfully"
      };
    } else {
      throw new XormonException("An error occurred while deleting the LDAP certificate", HttpStatus.BAD_REQUEST);
    }
  }

  //#endregion

}
