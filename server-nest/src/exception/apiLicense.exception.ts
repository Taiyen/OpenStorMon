import { HttpException, HttpStatus } from "@nestjs/common";

export class ApiLicenseException extends HttpException {
    constructor(message?: string) {
        super({
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            error: "License for XorMon REST API is required",
            message: message ? message : "You have no license for XorMon REST API, ask for the trial via https://xormon.com/trial-form.php"
        }, HttpStatus.PAYMENT_REQUIRED);
    }
}