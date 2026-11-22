import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { WORKER_INDEX_HEADER } from '../service/configuration/WorkerPin';

const myWorkerIndex = process.env.XORMON_WORKER_INDEX ?? '0';

/** Stamps every response with which worker actually handled it. See WorkerPin.ts. */
@Injectable()
export class WorkerIndexInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    context.switchToHttp().getResponse().setHeader(WORKER_INDEX_HEADER, myWorkerIndex);
    return next.handle();
  }
}
