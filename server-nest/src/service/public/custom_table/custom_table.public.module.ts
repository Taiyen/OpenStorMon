import { Module } from '@nestjs/common';
import { CustomTablePublicController } from "./custom_table.public.controller";
import { CustomTablePublicService } from "./custom_table.public.service";

@Module({
  imports: [

  ],
  controllers: [
    CustomTablePublicController
  ],
  providers: [
    CustomTablePublicService
  ],
  exports: [],
})
export class CustomTablePublicModule {}
