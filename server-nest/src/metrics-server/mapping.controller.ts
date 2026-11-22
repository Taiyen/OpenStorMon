
import { Controller, Get, HttpStatus, Logger, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ItemResponseDTO } from '@dto/mapping.dto';
import { MappingService } from './mapping.service';
import { ObjectItem } from '@entity/objectItem.entity';

@ApiTags('Mapping')
@ApiBearerAuth()
@Controller('api/mapping')
export class MappingController {
  private logger = new Logger(MappingController.name);
  constructor(private readonly mappingService: MappingService) { }

  @Get('v1/:hw_type/:id')
  async searchItem(@Param('hw_type') hw_type: string, @Param('id') id: string): Promise<ItemResponseDTO> {
    let vm: Partial<ObjectItem> = null;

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

    if (['ibmcloud', 'skytap'].includes(hw_type)) {
      switch (hw_type) {
        case 'ibmcloud':
          vm = await this.mappingService.findVmIbmcloud(id);
          break;
        case 'skytap':
          vm = await this.mappingService.findSkytapVm(id);
          break;
      }
    } else {
      // check agent mapping candidates
      vm = await this.mappingService.findMappingCandidate(id);
    }

    return {
      statusCode: HttpStatus.OK,
      data: vm
    };
  }

  @Get('v1/power/:serial/:label/:lpar_id')
  async searchPowerItem(@Param('serial') serial: string, @Param('label') label: string, @Param('lpar_id') lpar_id: string): Promise<ItemResponseDTO> {
    //const vm = await this.mappingService.findPowerVm(serial, label, lpar_id);

    const vm = await this.mappingService.findPowerMappingCandidate(serial, label, lpar_id);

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
