import { HttpException, HttpStatus } from "@nestjs/common";

export class XormonException extends HttpException {
    constructor(error: string, statusCode: HttpStatus, message?: string, data?: any) {
        super({
            statusCode: statusCode ? statusCode : HttpStatus.BAD_REQUEST,
            error: error,
            message: message ? message : error,
            ...(data !== undefined ? { data } : {}),
        }, statusCode ? statusCode : HttpStatus.BAD_REQUEST,);
    }
}