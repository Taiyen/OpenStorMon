import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Vendor } from '@xormon/entity/vendor.entity';
import { VendorModel } from '@xormon/entity/vendorModel.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { VendorController } from './vendor.controller';
import { VendorService } from './vendor.service';

@Module({
  imports: [TypeOrmModule.forFeature([Vendor, VendorModel, HwType])],
  controllers: [VendorController],
  providers: [VendorService],
  exports: [VendorService],
})
export class VendorModule {}
