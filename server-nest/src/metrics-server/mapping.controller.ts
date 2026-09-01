
import { Controller, Get, HttpStatus, Logger, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ItemResponseDTO } from '@xormon/common/mapping.dto';
import { MappingService } from './mapping.service';
import { ObjectItem } from '@xormon/entity/objectItem.entity';

@ApiTags('Mapping')
@ApiBearerAuth()
@Controller('api/mapping')
export class MappingController {
  private logger = new Logger(MappingController.name);
  constructor(private readonly mappingService: MappingService) { }

  @Get('v1/:hw_type/:id')
  async searchItem(@Param('hw_type') hw_type: string, @Param('id') id: string): Promise<ItemResponseDTO> {
    let vm: ObjectItem = null;

    if (id === undefined || id === null || id?.trim() === '') {
      console.warn('MappingController.searchItem called with empty id');
      return {
        statusCode: HttpStatus.OK,
        data: null
      };
    }

    // check if the item is already mapped
    const mappedVm = await this.mappingService.isAlreadyMapped(id);
    if (mappedVm) {
      return {
        statusCode: HttpStatus.OK,
        data: mappedVm
      };
    }

    if (hw_type === "ibmcloud") {
      vm = await this.mappingService.findVmIbmcloud(id);
    }
    else if (hw_type === 'skytap') {
      vm = await this.mappingService.findSkytapVm(id);
    }
    else {
      vm = await this.mappingService.findVm(id);
    }

    if (!vm) {
      vm = await this.mappingService.findVmwareVm(id);
    }

    if (!vm) {
      vm = await this.mappingService.findProxmoxVM(id);
    }

    if (!vm) {
      vm = await this.mappingService.findXenserverVm(id);
    }

    if (!vm) {
      vm = await this.mappingService.findOvirtVm(id);
    }

    // this is starting to be hell, it needs to be optimized.
    if (!vm) {
      vm = await this.mappingService.findKubernetesNodeByUuid(id);
    }

    return {
      statusCode: HttpStatus.OK,
      data: vm
    };
  }

  @Get('v1/power/:serial/:label/:lpar_id')
  async searchPowerItem(@Param('serial') serial: string, @Param('label') label: string, @Param('lpar_id') lpar_id: string): Promise<ItemResponseDTO> {
    const vm = await this.mappingService.findPowerVm(serial, label, lpar_id);

    return {
      statusCode: HttpStatus.OK,
      data: vm
    };
  }

  @Get('v1/solaris/:hostId/:label')
  async searchSolarisZone(@Param('hostId') hostId: string, @Param('label') label: string): Promise<ItemResponseDTO> {
    const zone = await this.mappingService.findSolarisZone(hostId, label);

    return {
      statusCode: HttpStatus.OK,
      data: zone
    };
  }
}
