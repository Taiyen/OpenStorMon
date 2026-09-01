import { Module } from '@nestjs/common';
import { AuditPublicController } from './audit.public.controller';
import { AuditService } from '@xormon/service/audit/audit.service';
import { AuditModule } from "@xormon/service/audit/audit.module";

@Module({
  imports: [AuditModule],
  controllers: [
    AuditPublicController
  ],
})
export class AuditPublicModule {}
