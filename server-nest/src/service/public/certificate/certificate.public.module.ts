import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CertificatePublicController } from './certificate.public.controller';
import { User } from '@entity/user.entity';

@Module({
  controllers: [
    CertificatePublicController
  ],
  imports: [
    TypeOrmModule.forFeature([User]),
  ],
})
export class CertificatePublicModule {}
