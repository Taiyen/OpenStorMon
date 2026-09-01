import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ItemResponseDTO } from '@xormon/common/mapping.dto';
import { MappingService } from './mapping.service';
import { ObjectItem } from '@xormon/entity/objectItem.entity';

@ApiTags('Mapping')
@ApiBearerAuth()
@Controller('api/mapping')
export class MappingController {
  constructor(private readonly mappingService: MappingService) {}

  @Get('v1/:hw_type/:id')
  async searchItem(@Param('hw_type') hw_type: string, @Param('id') id: string): Promise<ItemResponseDTO> {
    let vm: ObjectItem = null;
    
    if(hw_type === "ibmcloud"){
      vm = await this.mappingService.findVmIbmcloud(id);
    } else {
      vm = await this.mappingService.findVm(id);
    }

    if (!vm) {
      vm = await this.mappingService.findVmwareVm(id);
    }

    return {
      statusCode: HttpStatus.OK,
      data: vm
    };
  }

  @Get('v1/power/:serial/:label')
  async searchPowerItem(@Param('serial') serial: string, @Param('label') label: string): Promise<ItemResponseDTO> {
    const vm = await this.mappingService.findPowerVm(serial, label);

    return {
      statusCode: HttpStatus.OK,
      data: vm
    };
  }
}
