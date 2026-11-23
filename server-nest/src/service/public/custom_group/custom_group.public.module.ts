import { Module } from '@nestjs/common';
import { CustomGroupModule } from '@xormon/service/custom_group/custom_group.module';
import { PublicItemResolver } from '../common/public-item.resolver';
import { CustomGroupPublicController } from './custom_group.public.controller';
import { CustomGroupPublicService } from './custom_group.public.service';

@Module({
  imports: [
    CustomGroupModule,
  ],
  controllers: [
    CustomGroupPublicController,
  ],
  providers: [
    CustomGroupPublicService,
    PublicItemResolver,
  ],
  exports: [
    CustomGroupPublicService,
  ],
})
export class CustomGroupPublicModule {}
