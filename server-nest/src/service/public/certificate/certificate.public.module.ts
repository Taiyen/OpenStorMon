import { Module } from '@nestjs/common';
import { CertificatePublicController } from './certificate.public.controller';

@Module({
  controllers: [
    CertificatePublicController
  ],
})
export class CertificatePublicModule {}
