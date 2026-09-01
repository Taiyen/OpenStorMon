import { Body, Controller, HttpCode, HttpStatus, ParseFilePipe, Post, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { ConfPorterDTO } from "@xormon/common/confporter.dto";
import { ConfPorter } from "./confporter";
import { createReadStream, existsSync, mkdirSync, unlink } from "fs";
import { XormonException } from "@xormon/exception/xormon.exception";
import { FileInterceptor } from "@nestjs/platform-express";
import { App } from "../configuration/App";
import { AdminModifyGuard } from "@xormon/guard/adminModify.guard";

@Controller('api/confporter')
@UseGuards(AdminModifyGuard)
export class ConfPorterController {

  @Post("v1/export")
  async exportConfiguration(
    @Body() tableKeys: ConfPorterDTO
  ) {


    const confPorter = new ConfPorter(tableKeys);
    const filePath = await confPorter.exportAndGzip()

    const file = createReadStream(filePath);

    return new StreamableFile(file);
  }

  @Post("v1/import")
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.OK)
  async importConfiguration(
    @UploadedFile(
      new ParseFilePipe({
      })
    )
    file: Express.Multer.File,
  ) {
    if (!file.originalname.endsWith("gpg")) {
      throw new XormonException("File extension not supported", HttpStatus.BAD_REQUEST);
    }
    if (!existsSync(App.TMP_FILES_PATH)) {
      mkdirSync(App.TMP_FILES_PATH, { recursive: true });
    }
    await new ConfPorter().saveFile(file);

    return {
      message: "File uploaded",
      status: HttpStatus.OK
    }

  }

}