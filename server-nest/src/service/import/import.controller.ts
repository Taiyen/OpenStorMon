import { Body, Controller, HttpStatus, Post, Req, UploadedFiles, UseInterceptors, UseGuards } from "@nestjs/common";
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ApiTags, ApiBearerAuth } from "@nestjs/swagger";
import { ImportResultRespnse, LparStorImportAuth } from "@xormon/common/import.dto";
import { ConfigurationDownloadDecoder, DeviceImporter } from "./import";
import { XormonException } from "@xormon/exception/xormon.exception";
import { MetricsTableService } from "../metrics/metricsTable.service";
import { Audit } from "../configuration/Audit";
import { auditEventId } from "@xormon/entity/auditEvent.entity";
import { Request } from "express";
import { FileFieldsInterceptor } from "@nestjs/platform-express/multer";
import { memoryStorage } from "multer";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { AdminModifyGuard } from "../../guard/adminModify.guard";


@ApiTags('Import')
@ApiBearerAuth()
@Controller('api/import')
export class ImportController {

    constructor(
        private readonly metricsTableService: MetricsTableService
    ){}
    //ConfigurationDownloadDecoder.TMP_PATH + `/${this.type}_01.${this.fileType}`

    private checkPathFile(file: Express.Multer.File, type: string){
        if(file){
            const path = ConfigurationDownloadDecoder.TMP_PATH + `/${type}_01.` + file.originalname.split(".").at(-1);
            if(existsSync(path)){
                rmSync(path);
            }
            writeFileSync(path, file.buffer);
            return path;
        }
        return null;
    }

    @Post("v1/import/file")
    @UseGuards(AdminModifyGuard)
    @UseInterceptors(FileFieldsInterceptor([
        { name: 'lpar_upload_file', maxCount: 1 },
        { name: 'stor_upload_file', maxCount: 1 }
      ], {
        storage: memoryStorage()
      }))
    async importDevicesFile(
        @Req() request: Request,
        @UploadedFiles() files: {
            lpar_upload_file?: Express.Multer.File[],
            stor_upload_file?: Express.Multer.File[]
        },
        @Body() fileAuth: {lpar_passphrase: string, stor_passphrase: string}
    ): Promise<ImportResultRespnse> {

        const { lpar_passphrase, stor_passphrase } = fileAuth;
        const lparFile = files.lpar_upload_file ? files.lpar_upload_file[0] : null;
        const storFile = files.stor_upload_file ? files.stor_upload_file[0] : null;

        if (!existsSync(ConfigurationDownloadDecoder.TMP_PATH)) {
            mkdirSync(ConfigurationDownloadDecoder.TMP_PATH, { recursive: true });
        }

        const lparPath = this.checkPathFile(lparFile, "lpar");
        const storPath = this.checkPathFile(storFile, "stor");

        const deviceImporter = new DeviceImporter();

        try {
            await deviceImporter.init(this.metricsTableService);
            const importResult = await deviceImporter.startFromUploadedFiles(lparPath, lpar_passphrase, storPath, stor_passphrase);

            Audit.log(
                request,
                auditEventId.IMPORTED_DEVICES,
                "Imported " + importResult.insertedDevices.length + " devices."
              );

            return {
                message: "Successfuly imported devices",
                statusCode: HttpStatus.OK,
                data: importResult
            }
        } catch (error) {
            if(error.response){
                throw new XormonException(
                    error.response.error,
                    error.response.statusCode
                );
            }
            else{
                throw new XormonException(
                    error,
                    HttpStatus.INTERNAL_SERVER_ERROR
                );
            }
        }


    }

    @Post("v1/import")
    @UseGuards(AdminModifyGuard)
    async importDevices(@Req() request: Request, @Body() lparStorAuth: LparStorImportAuth): Promise<ImportResultRespnse> {

        const { lparAuth, storAuth } = lparStorAuth;
        const deviceImporter = new DeviceImporter();

        try {
            await deviceImporter.init(this.metricsTableService);
            const importResult = await deviceImporter.startFromREST(lparAuth, storAuth);


            Audit.log(
                request,
                auditEventId.IMPORTED_DEVICES,
                "Imported " + importResult.insertedDevices.length + " devices."
              );

            return {
                message: "Successfuly imported devices",
                statusCode: HttpStatus.OK,
                data: importResult
            }
        } catch (error) {
            if(error.response){
                throw new XormonException(
                    error.response.error,
                    error.response.statusCode
                );
            }
            else{
                throw new XormonException(
                    error,
                    HttpStatus.INTERNAL_SERVER_ERROR
                );
            }
        }


    }

}