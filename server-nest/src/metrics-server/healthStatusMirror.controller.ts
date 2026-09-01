import { Body, Controller, Delete, Get, HttpStatus, Param, Post, Put, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { HealthStatusMirrorService } from './healtStatusMirror.service';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { MirrorsDTO } from "@dto/healthStatusMirror.dto"
import { XormonException } from "@xormon/exception/xormon.exception";
import { SaveSnapshotsDTO } from "@dto/snapshot.dto"

@ApiTags('Health Status Mirror')
@ApiBearerAuth()
@Controller('api/health_status_mirror')
export class HealthStatusMirrorController {
    constructor(
        private readonly healthStatusMirrorService: HealthStatusMirrorService
    ) { }

    @Post("v1/group/mirrors")
    async insertGroupAndMirrors(@Body() mirrors: MirrorsDTO): Promise<BasicResponseDTO> {
        try {

            await this.healthStatusMirrorService.insertHealthStatusMirror(mirrors.mirrors, mirrors.consistencyGroups as any);
            return {
                statusCode: HttpStatus.OK,
                message: "Successfuly saved mirrors."
            }
        } catch (error) {
            console.error(error);
            throw new XormonException(
                "Error while saving mirrors: " + error,
                HttpStatus.INTERNAL_SERVER_ERROR
            )
        }
    }

    @Post("v1/snapshots")
    async saveSnapshots(@Body() snapshots: SaveSnapshotsDTO): Promise<BasicResponseDTO> {
        try {
            await this.healthStatusMirrorService.saveSnapshots(snapshots.snapshots);
            return {
                statusCode: HttpStatus.OK,
                message: "Successfuly saved snapshots."
            }
        } catch (error) {
            console.error(error);
            throw new XormonException(
                "Error while saving snapshots: " + error,
                HttpStatus.INTERNAL_SERVER_ERROR
            )
        }
    }

}