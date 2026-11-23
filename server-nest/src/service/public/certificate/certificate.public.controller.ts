import {
  Controller,
  Post,
  UploadedFiles,
  UseInterceptors,
  Req,
  HttpStatus,
  Get,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiConsumes, ApiBody, ApiResponse } from '@nestjs/swagger';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { XormonException } from '@xormon/exception/xormon.exception';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { App } from '@xormon/service/configuration/App';
import { Settings } from '@xormon/service/configuration/Settings';
import { PM } from '@xormon/service/configuration/PM';
import { CertificateResponseDTO } from '@dto/certficate.dto';
import { AdminModifyGuard } from '@xormon/guard/adminModify.guard';
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';
import { Request } from 'express';

const fs = require('fs');
const { X509Certificate, createPrivateKey } = require('crypto');

@ApiTags('PublicCertificate')
@Controller('api/public/v1/certificate')
export class CertificatePublicController {

  @Get()
  @ApiResponse({
    status: 200,
    description: 'Returns info about current certificate',
    type: CertificateResponseDTO,
  })
  async getCertificate(): Promise<CertificateResponseDTO> {
    const { CERT_CRT, CERT_KEY } = await Settings.get({
      keys: ['CERT_CRT', 'CERT_KEY']
    });

    if (!CERT_CRT || !CERT_KEY) {
      throw new XormonException('Certificate not found', HttpStatus.NOT_FOUND);
    }

    try {
      const fs = require('fs');
      const { X509Certificate } = require('crypto');

      const crtBuffer = fs.readFileSync(CERT_CRT);
      const crt = new X509Certificate(crtBuffer);

      return {
        statusCode: 200,
        data: {
          crtFile: CERT_CRT,
          keyFile: CERT_KEY,
          expiresAt: new Date(crt.validTo).toISOString(),
        },
      };
    } catch (e) {
      throw new XormonException(
        'Unable to read certificate',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post()
  @UseGuards(AdminModifyGuard)
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'crt', maxCount: 1 },
      { name: 'key', maxCount: 1 },
    ]),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        crt: {
          type: 'string',
          format: 'binary',
        },
        key: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  async saveCertificate(
    @Req() request: Request,
    @UploadedFiles() files: {
      crt: Express.Multer.File[],
      key: Express.Multer.File[];
    }): Promise<BasicResponseDTO> {
    if (files.crt?.[0] && files.key?.[0]) {
      try {
        const crt = new X509Certificate(files.crt[0].buffer);
        if (new Date(crt.validTo).getTime() < Date.now()) {
          throw new XormonException(
            'Certificate has expired',
            HttpStatus.BAD_REQUEST,
          );
        }

        const key = createPrivateKey(files.key[0].buffer);
        const isValid = crt.checkPrivateKey(key);

        if (!isValid) {
          throw new XormonException(
            'Certificate is not signed by the given public key',
            HttpStatus.BAD_REQUEST,
          );
        }

        if (!fs.existsSync(App.CERT_FILES_PATH)) {
          fs.mkdirSync(App.CERT_FILES_PATH, { recursive: true });
        }

        const keyFileName = files.key[0].originalname;
        const crtFileName = files.crt[0].originalname;

        fs.writeFileSync(
          `${App.CERT_FILES_PATH}/${keyFileName}`,
          files.key[0].buffer,
        );
        fs.writeFileSync(
          `${App.CERT_FILES_PATH}/${crtFileName}`,
          files.crt[0].buffer,
        );

        await Settings.save({
          CERT_KEY: `${App.CERT_FILES_PATH}/${keyFileName}`,
          CERT_CRT: `${App.CERT_FILES_PATH}/${crtFileName}`,
        });

        await Audit.log(request, auditEventId.CERTIFICATE_ADD);

        console.warn('[Certificate] Certificate changed, application restart');
        PM.restartService('backend');

        return {
          statusCode: HttpStatus.CREATED,
          message: 'Certificate successfully uploaded',
        };
      } catch (e) {
        if (e.response) {
          console.error(`[UploadCertificate] Error: ${e.response.error}`);
          throw e;
        } else {
          console.error(
            `[UploadCertificate] Error: ${JSON.stringify(e, null, 2)}`,
          );
          throw new XormonException(
            'An error has occurred (Invalid certificate files?)',
            HttpStatus.BAD_REQUEST,
          );
        }
      }
    } else {
      throw new XormonException('Empty request', HttpStatus.BAD_REQUEST);
    }
  }

}