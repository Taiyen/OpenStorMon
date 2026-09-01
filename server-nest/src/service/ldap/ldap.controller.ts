import { Body, Controller, Delete, Get, HttpException, HttpStatus, Param, Post, Put, UploadedFile, UseInterceptors, UseGuards, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { LdapCertificatesResponseDTO, LdapGroupsResponse, LdapResponseDTO, LdapSave, LdapsResponseDTO } from '@xormon/common/ldap.dto';
import { LdapService } from './ldap.service';
import { XormonException } from '@xormon/exception/xormon.exception';
import { FileInterceptor } from '@nestjs/platform-express';
import { LdapCertService } from './ldap.cert.service';
import { Transactional } from 'typeorm-transactional';
import { Ldap } from '@xormon/entity/ldap.entity';
import { LdapGroup } from '@xormon/entity/ldapGroup.entity';
import { UsersService } from "@xormon/service/users/users.service";
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@xormon/entity/auditEvent.entity';
import { Request } from 'express';
import { User } from "../users/User";
import { request } from "http";
import { AdminGuard } from "../../guard/admin.guard";
import { Entry } from "ldapts";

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

  @Get('v1/')
  async listLdaps(): Promise<LdapsResponseDTO> {
    const ldaps = await this.ldapService.getLdaps();

    return {
      statusCode: HttpStatus.OK,
      data: ldaps.map(ldap => {
        const groups = ldap._groups.map(group => {
          return group.ldap_group;
        });
        delete ldap._groups;
        return {
          ...ldap,
          groups: groups
        };
      })
    };
  }

  @Transactional()
  @Post('v1/')
  async saveLdap(@Req() request: Request, @Body() saveLdap: LdapSave): Promise<LdapResponseDTO> {
    let data: Entry[];

    try {
      if (saveLdap.disabled) {
        const ldap = await this.ldapService.saveLdap(saveLdap);
        return {
          statusCode: HttpStatus.CREATED,
          data: {
            ...ldap,
            groups: []
          }
        };
      }
      data = await this.ldapService.testLdapAllGroups(saveLdap);

      const saved = await this.ldapService.saveLdap(saveLdap);
      if (saved) {
        if (data && data.length >= 1) {
          await this.ldapService.saveLdapGroups(data.map(item => {
            return {
              ldap_id: saved.ldap_id,
              ldap_group: item.dn
            };
          }));
        }
        // get saved ldap with relations
        const ldap = await this.ldapService.getLdap(saved.ldap_id);
        const groups = ldap._groups.map(group => group.ldap_group);
        delete ldap._groups;
        const user = await User.getUserByRequest(request);
        Audit.log(request, auditEventId.LDAP_CONFIG_ADD, null, user?.user_id);
        return {
          statusCode: HttpStatus.CREATED,
          data: {
            ...ldap,
            groups: groups
          }
        };
      } else {
        throw new XormonException("Error occurred while saving the ldap", HttpStatus.INTERNAL_SERVER_ERROR);
      }

    } catch (e) {
      this.logger.error("Failed to save LDAP cfg", e);
      throw e;
    }
  }

  @Get('v1/:ldap_id')
  async getLdap(@Param('ldap_id') ldap_id: string): Promise<LdapResponseDTO> {
    const ldap = await this.ldapService.getLdap(ldap_id);
    const groups = ldap._groups.map(group => group.ldap_group);
    delete ldap._groups;

    return {
      statusCode: HttpStatus.OK,
      data: {
        ...ldap,
        groups: groups
      }
    };
  }

  @Transactional()
  @Put('v1/:ldap_id')
  async updateLdap(@Req() request, @Param('ldap_id') ldap_id: string, @Body() ldapSave: LdapSave): Promise<LdapResponseDTO> {
    let groups: Entry[];
    ldapSave.ldap_id = ldap_id;
    try {
      if (ldapSave.disabled) {
        const ldap = await this.ldapService.saveLdap(ldapSave);
        return {
          statusCode: HttpStatus.CREATED,
          data: {
            ...ldap,
            groups: []
          }
        };
      }

      groups = await this.ldapService.testLdapAllGroups(ldapSave);

      const old = await this.ldapService.getLdap(ldap_id);
      const ldapGroups: LdapGroup[] = [];

      const ldap: Ldap = {
        ...ldapSave, ldap_id: ldap_id, full_dn_auth: ldapSave.full_dn_auth,
        group_base: ldapSave.group_base, group_filter_type: ldapSave.group_filter_type,
        primary_group_group_attr: ldapSave.primary_group_group_attr, primary_group_user_attr: ldapSave.primary_group_user_attr,
        user_base: ldapSave.user_base, required_user_group: ldapSave.required_user_group, readonly_user_group: ldapSave.readonly_user_group,
        disabled: ldapSave.disabled, _groups: ldapGroups
      };

      const oldGroupsToDelete = old._groups.filter(gOld => !groups.some(g => g.dn === gOld.ldap_group));
      await this.ldapService.deleteGroups(oldGroupsToDelete);

      for (const lgo of groups) {
        const found = old._groups.find(lg => lg.ldap_group === lgo.dn);
        if (found) {
          ldapGroups.push(found);
        }
        else {
          ldapGroups.push({ ldap_id, _ldap: ldap, ldap_group: lgo.dn });
        }
      }

      const saved = await this.ldapService.saveLdap(ldap);

      if (saved) {
        const user = await User.getUserByRequest(request);
        Audit.log(request, auditEventId.LDAP_CONFIG_EDIT, null, user?.user_id);
        const ldap = await this.ldapService.getLdap(saved.ldap_id);
        const groups = ldap._groups.map(group => group.ldap_group);
        delete ldap._groups;
        return {
          statusCode: HttpStatus.CREATED,
          data: {
            ...ldap,
            groups: groups
          }
        };

      } else {
        throw new XormonException("Error occurred while updating the ldap", HttpStatus.INTERNAL_SERVER_ERROR);
      }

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
