import {
  Controller,
  Get,
  ServiceUnavailableException,
  Query,
} from '@nestjs/common';
import {
  DiskHealthIndicator,
  HealthCheck,
  HealthCheckService,
  HttpHealthIndicator,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';

import { PROTO } from "@dto/hostcfgs/hostcfgData.types";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";

import { getDataSource } from '@xormon/config/dataSource';
import { ProxySync } from '@xormon/entity/proxySync.entity';
import { Settings } from '@xormon/service/configuration/Settings';
import { SettingKey } from '@xormon/common/settings.dto';
import { TargetDestination } from '@xormon/entity/targetDestination.entity';
import * as remote from "../util/remote";

import { getSelfMonitoringAgent } from "@xormon/service/menu/menu/Linux";
import { PerformanceBuilder } from '@xormon/service/metrics/PerformanceBuilder';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly disk: DiskHealthIndicator,
    private readonly http: HttpHealthIndicator,
  ) {}

  static checkProxies = async () => {
    const targets = await getDataSource().getRepository(TargetDestination).find();
    // const sources = await getDataSource().getRepository(ProxySync).find();

    const messages: Record<string, string[]> = {};
    let status = "up";

    for (const target of targets) {
      const ip = target.destination;
      const { token } = target;

      messages[ip] = [];

      const msgs = await remote.getInfoRemote({...target, metricsPort: target.port});
      for (const { message, success } of msgs) {
        if (!success) {
          status = "down";
          messages[ip].push(message);
          break;
        }
      }

      try {
        const port = target.url.match(/:(?<port>\d+)/)?.groups?.port ?? "443";
        let res = null;
        try {
          res = await RequestBuilder.simpleRequest({
            protocol: PROTO.HTTPS,
            url: `https://${ip}:${port}/health?skipproxy=true`,
            method: RequestMethod.GET,
          });
        } catch (err) {
          // try default Docker port
          res = await RequestBuilder.simpleRequest({
            protocol: PROTO.HTTPS,
            url: `https://${ip}:8443/health?skipproxy=true`,
            method: RequestMethod.GET,
          });
        }
        if (!res.isJson) {
          // old version of XorMon
          // do not set status = "down"
          messages[ip].push("Health Monitor not available on remote host");
          continue;
        }
        const data = JSON.parse(res.body);
        if (data.status !== "ok") {
          throw new Error(Object.keys(data.error).join(", "));
        }
      } catch (err) {
        status = "down";
        messages[ip].push(`Health Monitor - ${err.message ?? err?.error?.message ?? "unknown error"}`);
      }
    }


    // for (const source of sources) {
    //   const ip = source.ip_host;

    //   if (source.alerted) {
    //     messages[ip] = [`error (last connection ${source.updated_at.toUTCString()})`];
    //   }
    // }

    const message = Object.entries(messages)
                          .filter(e => e[1].length > 0)
                          .map(e => `${e[0]}: ${e[1].join(", ")}`)
                          .join("; ");
    return {
      status,
      ...((message !== "") && {message}),
    };
  }

  static checkStorage = async (hc, key) => {
    const fsKey = SettingKey.HEALTHMONITOR.get('FS_THRESHOLD');
    let fsThreshold = null;
    try {
      fsThreshold = Number((await Settings.get( { keys: [fsKey] })).HEALTHMONITOR_FS_THRESHOLD ?? "85") / 100;
    } catch (err) {
      fsThreshold = 0.85; // default if db unavailable
    }

    const retDefault = () => hc.disk.checkStorage(
      key,
      {
        path: '/',
        thresholdPercent: fsThreshold,
      }
    );
    const retCustom = (value) => ({
      [key]: value,
    });

    const selfMon = await getSelfMonitoringAgent();
    if (!selfMon) {
      return retDefault();
    }

    const fsProps = (await getDataSource().getRepository(ItemProperty).find({
      where: {
        item_id: selfMon.item_id,
        property_name: "FS",
      },
    }))[0];
    if (!fsProps) {
      return retDefault();
    }

    const fsDict = JSON.parse(fsProps.property_value);
    const toAlert: Record<string, any>[] = Object.values(fsDict).filter(
      ({usage, label}) => (Number(usage) > (fsThreshold * 100))
    );

    if (toAlert.length === 0) {
      return retCustom({
        status: "up",
      });
    }

    return retCustom({
      status: "down",
      message: toAlert.map((entry) => `${entry.label} usage at ${entry.usage} %`).join("; "),
    });
  }

  static checkData = null;

  static initCheckData = async () => {
    const getThreshold = async (key, _default) => {
      const settingKey = SettingKey.HEALTHMONITOR.get(key);
      let threshold = null;
      try {
        threshold = Number((await Settings.get( { keys: [settingKey] }))[settingKey] ?? _default);
      } catch (err) {
        threshold = _default; // default if db unavailable
      }
      return threshold;
    };

    const selfMon = await getSelfMonitoringAgent();
    if (!selfMon) {
      HealthController.checkData = null;
      return;
    }
    const thresholds = {
      "cpu_util": await getThreshold("CPU_THRESHOLD", 80),
      "mem_util": await getThreshold("MEM_THRESHOLD", 80),
      "pgs4": await getThreshold("PAGING_THRESHOLD", 80),
    };
    const now = Math.floor(Date.now() / 1000);
    const performanceBuilder = await new PerformanceBuilder(Object.keys(thresholds), [selfMon.item_id]).init();
    const metrics = await performanceBuilder.getTimeseries(now - 60 * 60, now, true, true);

    const exceeded: Record<string, boolean> = {}; // true if threshold exceeded

    for (const selfMonId in metrics) {
      const data = metrics[selfMonId];
      for (const metric in data) {
        exceeded[metric] = true; // presume it's exceeded
        let foundNonNull = false;
        for (const reading of Object.values(data[metric])) {
          if (reading !== null) {
            foundNonNull = true;
            if (reading <= thresholds[metric]) {
              exceeded[metric] = false;
              break;
            }
          }
        }
        if (!foundNonNull) { // check if we had any data at all
          exceeded[metric] = false;
        }
      }
    }

    HealthController.checkData = {
      thresholds,
      exceeded,
    };
  }

  static checkFromCheckData = (key) => {
    if (HealthController.checkData === null) {
      return {
        status: "down",
        message: "No Data Available",
      };
    }
    const { exceeded, thresholds } = HealthController.checkData;
    return {
      status: exceeded[key] ? "down" : "up",
      ...(exceeded[key] ? {message: `Threshold of ${thresholds[key]} % exceeded for an hour.`} : {}),
    };
  }

  static checks = {
    backend: (hc, key) => () => ({[key]: { status: "up" }}),
    database: (hc, key) => () => hc.db.pingCheck(key, { timeout: 5000 }),
    storage: (hc, key) => async () => await HealthController.checkStorage(hc, key),
    UI: (hc, key) => () => hc.http.pingCheck(key, `https://127.0.0.1:${process.env['APP_PORT'] ? +process.env['APP_PORT'] : 8443}`),
    proxy: (hc, key) => async () => ({[key]: await HealthController.checkProxies()}),
    CPU: (hc, key) => async () => ({[key]: await HealthController.checkFromCheckData("cpu_util")}),
    memory: (hc, key) => async () => ({[key]: await HealthController.checkFromCheckData("mem_util")}),
    paging: (hc, key) => async () => ({[key]: await HealthController.checkFromCheckData("pgs4")}),
  }

  @Get()
  @HealthCheck()
  async check(@Query('skipproxy') skipProxy?) {
    await HealthController.initCheckData();
    skipProxy = ((skipProxy ?? "false") === "true");
    const checks = [];
    for (const key in HealthController.checks) {
      if (skipProxy && (key === "proxy")) {
        continue;
      }
      const check = HealthController.checks[key];
      checks.push(check(this, key));
    }
    try {
      return await this.health.check(checks);
    } catch (err) {
      if (err instanceof ServiceUnavailableException) {
        return err.getResponse(); // terminus workaround to get HTTP 200
      }
      throw err;
    }
  }

}
