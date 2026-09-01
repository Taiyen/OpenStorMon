import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { AppService } from "@xormon/app.service";
import { WebsocketLicenseData } from "@xormon/common/websocketMessage.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { License } from "@xormon/config/License";
import { HostCfg } from "@xormon/entity/hostcfg.entity";
import { PM2 } from "@xormon/service/configuration/PM2";

@Injectable()
export class LimitTask {

  constructor(
    private readonly appService: AppService
  ) { }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleInterval() {
    const limits = await this.appService.getLicenseLimits();

    let exceeded: { [type: string]: WebsocketLicenseData; } = {
      license: {
        status: 'ok',
        type: 'license'
      },
    };

    if (limits.find(limit => limit.exceeded) !== undefined || limits.find(limit => limit.expired) !== undefined) {
      exceeded.license.status = 'error';
    }

    if (exceeded.license.status !== 'error' && limits.find(limit => new Date(limit.expiration).getTime() - (2 * 30 * 24 * 60 * 60 * 1000) < Date.now()) !== undefined) {
      exceeded.license.status = 'warn';
    }

    const hostcfgs = await License.checkHostcfgLimits(
      await getDataSource().getRepository(HostCfg).find({
        relations: {
          hw_type_entity: true
        }
      })
    );

    if (hostcfgs.find(hostcfg => hostcfg.limited) !== undefined) {
      exceeded.license.status = 'error';
    }

    PM2.sendMessage('backend', {
      action: "limit",
      data: exceeded['license']
    });
  }
}