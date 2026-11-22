import { Catch, ArgumentsHost, HttpException, HttpStatus, UnauthorizedException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Request, Response } from 'express';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';
import { XormonException } from './xormon.exception';
import { Crypto } from '@xormon/service/configuration/Crypto';

@Catch()
export class AllExceptionsFilter extends BaseExceptionFilter {
    catch(exception: unknown, host: ArgumentsHost) {

        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        let customResponse = (exception as any).response
            ? (exception as any).response
            : undefined;

        let printFullException: boolean = false;
        let message = (exception as any).message
            ? (exception as any).message
            : "Internal Server Error";

        let log: boolean = true;

        let httpStatus = typeof exception === 'object' && typeof (exception as any)['getStatus'] === 'function'
            ? (exception as any).getStatus()
            : HttpStatus.INTERNAL_SERVER_ERROR;

        switch (exception.constructor) {
            case TypeError:
                break;
            case XormonException:
                log = false;
                break;
            case UnauthorizedException:
                log = false;
                break;
            case ForbiddenException:
                log = false;
                break;
            case HttpException:
                break;
            case NotFoundException:
                log = false;
                break;
            case QueryFailedError:
                printFullException = true;
                message = exception['detail'] ? `${exception['detail']}\n` : `${(exception as QueryFailedError).message}\n`;
                break;
            case EntityNotFoundError:
                message = (exception as EntityNotFoundError).message;
                break;
        }

        if (log) {
            console.error("=== GlobalExceptionFilter ===");
            if (printFullException) {
                console.error(exception);
            } else {
                console.error(message, (exception as any).stack);
            }
            console.error(`Request: ${request.method} ${request.url}\n Body: ${request.body
                ? typeof request.body === 'object'
                    ? JSON.stringify(Crypto.hidePasswords(request.body))
                    : request.body
                : " - "}`)
        }

        // the answer already left: a second one would only fail on its headers
        if (response.headersSent) {
            return;
        }

        response
            .status(httpStatus)
            .json(customResponse
                ? customResponse
                : {
                    statusCode: httpStatus,
                    message: message
                }
            );
    }
}