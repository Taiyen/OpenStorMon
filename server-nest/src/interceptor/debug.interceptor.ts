import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import * as winston from 'winston';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';

@Injectable()
export class DebugInterceptor implements NestInterceptor {
  private winstonLogger: winston.Logger = LoggerFactory('debug-interceptor');


  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url } = request;
    const startTime = Date.now();
    return next.handle().pipe(
      tap(() => {
        const duration = Date.now() - startTime;
        this.winstonLogger.log('info', `${method} ${url} - ${duration}ms`);
      }),
    );
  }
}
