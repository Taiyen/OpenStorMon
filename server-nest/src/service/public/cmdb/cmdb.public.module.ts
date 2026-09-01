import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { CmdbPublicController } from "./cmdb.public.controller";


@Module({
  imports: [
    TypeOrmModule.forFeature([

    ]),
  ],
  controllers: [
    CmdbPublicController
  ],
  providers: [
  ],
})
export class CmdbPublicModule { }