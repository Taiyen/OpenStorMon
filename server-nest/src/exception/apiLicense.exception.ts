import { HttpException, HttpStatus } from "@nestjs/common";

export class ApiLicenseException extends HttpException {
    constructor(message?: string) {
        super({
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            error: "The active policy does not allow OpenStorMon REST API access",
            message: message ? message : "REST API access is not enabled by the active distribution policy"
        }, HttpStatus.PAYMENT_REQUIRED);
    }
}
