import { Controller, Get, HttpStatus, Param, ParseBoolPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { VendorModelsResponseDTO, VendorsWithModelsResponseDTO } from '@xormon/common/vendor.dto';
import { VendorService } from './vendor.service';

@ApiTags('Vendors')
@Controller('api/vendors')
export class VendorController {
  constructor(private readonly vendorService: VendorService) {}

  @Get('/v1')
  async getVendors(
    @Query('class') className?: string,
    @Query('include_models', new ParseBoolPipe({ optional: true })) includeModels?: boolean,
  ): Promise<VendorsWithModelsResponseDTO> {
    const data = await this.vendorService.getVendors(className, includeModels);
    return { statusCode: HttpStatus.OK, data };
  }

  @Get('/v1/models')
  async getModelsByClass(@Query('class') className: string): Promise<VendorModelsResponseDTO> {
    const data = await this.vendorService.getModelsByClass(className);
    return { statusCode: HttpStatus.OK, data };
  }

  @Get('/v1/:vendor_key/models')
  async getModels(@Param('vendor_key') vendorKey: string, @Query('class') className?: string): Promise<VendorModelsResponseDTO> {
    const data = await this.vendorService.getModels(vendorKey, className);
    return { statusCode: HttpStatus.OK, data };
  }
}
