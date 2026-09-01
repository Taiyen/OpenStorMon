import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ACLCheck } from "@xormon/service/acl/ACLCheck";

@Injectable()
export class LogInterceptor implements NestInterceptor {
  constructor() { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const user = await User.getUserByRequest(request, true);

    const groupIds = user.groups.map(group => group.group_id);
    const caller = context.getHandler().name;

    return next
      .handle()
      .pipe(
        map(async (data) => {
          /* give Admin everything */
          if (groupIds.includes(1)) {
            return data;
          }

          const hwTypes = await ACLCheck.getManagedHwTypes(groupIds);

          /* access only for device managers */
          if (hwTypes.size === 0) {
            return {
              statusCode: HttpStatus.FORBIDDEN,
              message: "Access denied",
              error: "Access denied",
            };
          }

          /* /api/log */
          if (caller === "list") {
            const entries = data.data;

            const filtered = entries.filter((entry) => (entry.type === "microservice") && hwTypes.has(entry.file.match(/(?<hwtype>.+)-error\.log/)?.groups?.hwtype));

            return {
              ...data,
              data: filtered,
            };
          }

          /* /api/log/:file */
          if (caller === "getLogs") {
            const url = response.req.url;
            const hwtype = url.match(/\/api\/log\/(?<hwtype>.+)-error.*/)?.groups?.hwtype;
            if (hwTypes.has(hwtype)) {
              return data;
            }
            return {
              statusCode: HttpStatus.FORBIDDEN,
              message: "Access denied",
              error: "Access denied",
            };
          }

          /* not implemented - should be unreachable */
          return {
            statusCode: HttpStatus.NOT_IMPLEMENTED,
            message: "Not Implemented",
            error: "Not Implemented",
          };
        })
      );
  }
}
