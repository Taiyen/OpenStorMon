import { Controller, Get, HttpException, HttpStatus, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Prediction } from '../metrics/Prediction';

@ApiTags('Debug')
@ApiBearerAuth()
@Controller('api/debug')
export class DebugController {

  @Get('prediction/reload')
  async predictionReload(): Promise<BasicResponseDTO> {

    try {
      await Prediction.reloadStorageCapacityTable();
    } catch(e) {
      throw new XormonException("Prediction reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      await Prediction.reloadVmwareStorageCapacityTable();
    } catch (e) {
      throw new XormonException("VMware prediction reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      await Prediction.reloadProxmoxStorageCapacityTable();
    } catch (e) {
      throw new XormonException("Proxmox prediction reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      await Prediction.reloadOvirtStorageDomainCapacityTable();
    } catch (e) {
      throw new XormonException("oVirt prediction reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      await Prediction.reloadXenserverStorageCapacityTable();
    } catch (e) {
      throw new XormonException("XenServer prediction reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      await Prediction.reloadNutanixStorageCapacityTable();
    } catch (e) {
      throw new XormonException("Nutanix prediction reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      await Prediction.reloadCpuTrendsTable();
    } catch (e) {
      throw new XormonException("CPU trends reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      await Prediction.reloadMemoryTrendsTable();
    } catch (e) {
      throw new XormonException("Memory trends reload failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: HttpStatus.OK,
      message: "Prediction data reloaded"
    };
  }
}
