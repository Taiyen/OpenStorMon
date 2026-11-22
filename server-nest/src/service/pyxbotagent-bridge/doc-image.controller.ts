import { Controller, Get, HttpStatus, Logger, Param, Req, Res, StreamableFile } from "@nestjs/common";
import { createReadStream } from "fs";
import { resolve } from "path";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Request, Response } from "express";
import { XormonException } from "../../exception/xormon.exception";
import { User } from "../users/User";
import { XBOT_PACKAGE_DIR } from "./agent/pyxbot-agent-install";
import { docPictureFile } from "./doc-image-file";

// a picture changes only with a new build, and every chat redraw would fetch it again
const CACHE_CONTROL = "private, max-age=86400";

// relative to cwd (server-nest), not __dirname: at runtime __dirname is dist/service/..., the pictures ship in pyxbotagent/data
export function resolveDocsPicturesDir(): string {
  return resolve(XBOT_PACKAGE_DIR, "data/docs/pics");
}

@ApiTags("Pyxbot")
@ApiBearerAuth()
@Controller("api/pyxbot")
export class DocImageController {
  private readonly logger = new Logger(DocImageController.name);

  // pictures ship with the product rather than link to xormon.com, since an on-prem install may have no route out
  @Get("v1/doc-image/*path")
  async docImage(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Param("path") path: string | string[]
  ): Promise<StreamableFile | undefined> {
    await this.requireUser(request);
    // the path guard and its cases: doc-image-file.ts and doc-image-file.spec.ts
    const picture = docPictureFile(resolve(resolveDocsPicturesDir()), path);
    if (!picture) {
      throw new XormonException("No such documentation picture", HttpStatus.NOT_FOUND);
    }
    const etag = `"${picture.size.toString(16)}-${Math.floor(picture.mtimeMs).toString(16)}"`;
    response.set({ "Cache-Control": CACHE_CONTROL, ETag: etag, "X-Content-Type-Options": "nosniff" });
    if (request.headers["if-none-match"] === etag) {
      response.status(HttpStatus.NOT_MODIFIED);
      return undefined;
    }
    return new StreamableFile(createReadStream(picture.file), {
      type: picture.type,
      disposition: "inline",
    });
  }

  private async requireUser(request: Request) {
    // a session whose user is gone fails inside the lookup: that is no user either, not a server error;
    // what failed is logged, so a database that is down is not mistaken for a stranger
    const user = await User.getUserByRequest(request).catch((error: unknown) => {
      this.logger.warn(`documentation picture: no user for the request (${error instanceof Error ? error.message : String(error)})`);
      return undefined;
    });
    if (!user) {
      throw new XormonException("Unauthorized access", HttpStatus.UNAUTHORIZED);
    }
    return user;
  }
}
