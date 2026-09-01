import { HttpException, HttpStatus } from "@nestjs/common";

export class XormonException extends HttpException {
    constructor(error: string, statusCode: HttpStatus, message?: string) {
        super({
            statusCode: statusCode ? statusCode : HttpStatus.BAD_REQUEST,
            error: error,
            message: message ? message : error
        }, statusCode ? statusCode : HttpStatus.BAD_REQUEST,);
    }
}