import { HealthStatusMirrorDTOResponse, HealthStatusMirrorsDTOResponse } from "@dto/healthStatusMirror.dto";
import { Controller, Get, HttpStatus, Param, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { BasicResponseDTO } from "@xormon/common/basicResponse.dto";
import { XormonException } from "@xormon/exception/xormon.exception";
import { Response } from "express";
import { HealthStatusMirrorService } from './healtStatusMirror.service';

@ApiTags('Health Status Mirror')
@ApiBearerAuth()
@Controller('api/health_status_mirror')
export class HealthStatusMirrorController {
    constructor(
        private readonly healthStatusMirrorService: HealthStatusMirrorService
    ) { }

    @Get("v1/mirrors")
    async getMirror(): Promise<HealthStatusMirrorsDTOResponse> {
        try {
            const mirror = await this.healthStatusMirrorService.getMirrors();
            return {
                statusCode: HttpStatus.OK,
                message: "Successfuly fetched health status mirror",
                data: mirror
            }
        } catch (error) {
            console.error(error);
            throw new XormonException(
                error,
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }

    }

    @Get("/v1/snapshots")
    async getSnapshots(): Promise<BasicResponseDTO> {
        try {
            const snapshots = await this.healthStatusMirrorService.getSnapshots();
            return {
                statusCode: HttpStatus.OK,
                message: "Successfuly fetched health status mirror snapshots",
                data: snapshots
            }
        } catch (error) {
            console.error(error);
            throw new XormonException(
                error,
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    }

}