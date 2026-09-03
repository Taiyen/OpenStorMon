import { request as httpsRequest } from 'https';
import { request as httpRequest } from 'http';
import { createDataSource, getDataSource } from './dataSource';
import { User } from '../entity/user.entity';
import { HealthMonitorEmail } from '../entity/healthMonitorEmail.entity';
import { Settings } from '@xormon/service/configuration/Settings';
import { SettingKey } from '@xormon/common/settings.dto';
import { HealthController } from '@xormon/health/health.controller';
import { IsNull, Not } from "typeorm";
import { MailService } from '@xormon/mail/mail.service';
import { App } from '@xormon/service/configuration/App';

const INTERVAL = 60 * 60 * 1000; // 1 hour
const BE_PORT = process.env['APP_PORT'] ? +process.env['APP_PORT'] : 8443;

function compareArrays(a, b) {
  if ((a.length !== b.length)) {
    return false;
  }
  a = [...a].sort();
  b = [...b].sort();
  return a.every((element, index) => (element === b[index]));
}

async function makeRequest(protocol, port, method, url, options, data?): Promise<any> {
  const opts: any = {
    method,
    port,
    rejectUnauthorized: false,
    headers: {
      Accept: '*/*'
    },
  };

  if (typeof url === 'object') {
    Object.assign(opts, url);
    url = undefined;
  }

  if (data !== undefined) {
    data = JSON.stringify(data);
    Object.assign(
      opts.headers,
      {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      }
    );
  }

  for (const o in options) {
    if (typeof options[o] === 'object') {
      Object.assign(opts[o], options[o]);
    } else {
      opts[o] = options[o];
    }
  }

  return new Promise((resolve, reject) => {
    const handleResponse = (res) => {
      let responseBody = "";
      res.on('data', (chunk) => {
        responseBody += chunk;
      });
      res.on('end', () => {
        resolve({
          data: responseBody,
          headers: res.headers,
          status: res.statusCode,
        });
      });
    };

    const req = (url === undefined)
        ? ((protocol === "https")
            ? httpsRequest
            : httpRequest
          )(opts, handleResponse)
        : ((protocol === "https")
            ? httpsRequest
            : httpRequest
          )(url, opts, handleResponse);

    req.on('error', (error) => {
      reject(error);
    });

    if (data !== undefined) {
      req.write(data);
    }
    req.end();
  });
}

function Log(message: string) {
  return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      console.log(`${message} running...`);
      const result = await originalMethod.apply(this, args);
      console.log(`${message} complete.`);
      return result;
    };

    return descriptor;
  };
}

function escapeHtml(str: string): string {
  return (str ?? "")
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

abstract class HealthCheck {

  static mails = null;
  static smtpSettings = null;

  static lastState = null;
  static lastSendFailed = false;

  static async sendMail(data) {
    try {
      console.log("Sending email...");

      const hostname =  App.getHostname();
      const ip = App.getIp();
      const customTabKey = SettingKey.GLOB.get('INSTANCE_LABEL');
      const customTab = (await Settings.get( { keys: [customTabKey] }))[customTabKey] ?? ""; // string nebo undefined
      const instanceName = (customTab.length > 0) ? customTab : hostname;

      const { details, error } = data;
      const subject = `OpenStorMon Health Check, ${escapeHtml(instanceName)} (${ip}) ${(data.status === "ok") ? "OK" : "failed"}`;

      const body = `
      <html>
        <body>
          <p>OpenStorMon application Health Check for ${escapeHtml(instanceName)} (${ip}) ${(data.status === "ok") ? "OK" : "failed"}.</p>
          ${(data.status !== "ok")
              ? "<p>Health check failed for: " + Object.keys(error).join(", ") + "</p>"
              : ""}
          <p>Details:</p>
          <ol>${
            Object.keys(details).map(
              (key) => `<li>${error[key] ? `<span style="color:red">${key}</span>` : key}: ${[escapeHtml(details[key].message), details[key].status].find((x) => (x ?? "").length > 0)}</li>`
            ).join("")
          }</ol>
        </body>
      </html>`;

      console.dir({
        // smtp: HealthCheck.smtpSettings,
        targets: HealthCheck.mails,
        subject,
        body,
      });

      const mailService = new MailService();
      await mailService.refreshTransport(false, HealthCheck.smtpSettings);
      await mailService.send(
        HealthCheck.mails.map((x) => x.email),
        subject,
        body,
        [],
        false,
        undefined,
        HealthCheck.smtpSettings
      );
      HealthCheck.lastSendFailed = false;
    } catch (err) {
      HealthCheck.lastSendFailed = true;
      console.error(`Send email error: ${err.message}`);
      console.error(err);
    }
  }

  @Log("Health endpoint check")
  static async checkHealth() {
    const health = await makeRequest(
      "https",
      BE_PORT,
      "GET",
      {
        host: "127.0.0.1",
        path: "/health",
      },
      {}
    );
    const { status } = health;
    return JSON.parse(health.data);
  }

  static async getMails() {
    const ret = new Set<string>();

    const agKey = SettingKey.HEALTHMONITOR.get('ADMIN_GROUP');
    const includeAdminGroup = ((await Settings.get( { keys: [agKey] })).HEALTHMONITOR_ADMIN_GROUP === "true");

    if (includeAdminGroup) {
      const users = await getDataSource()
          .getRepository(User)
          .createQueryBuilder("user")
          .leftJoinAndSelect("user.groups", "group")
          .where("group.group_id = 1")
          .getMany();
      users.forEach(user => user.email && ret.add(user.email));
    }

    const mgKey = SettingKey.HEALTHMONITOR.get('EMAIL_GROUPS');
    const includeMailGroups = ((await Settings.get( { keys: [mgKey] })).HEALTHMONITOR_EMAIL_GROUPS === "true");
    if (includeMailGroups) {
      const mailgroups = await getDataSource().getRepository(HealthMonitorEmail).find({
        relations: {
          _mail_group: true,
        },
      });
      for (const mg of mailgroups) {
        const mails = mg._mail_group.mails;
        for (const mail of mails) {
          ret.add(mail);
        }
      }
    }

    return [...ret];
  }

  static async updateSMTP() {
    try {
      console.log("Updating target emails and smtp...");
      const mails = await HealthCheck.getMails();
      HealthCheck.mails = mails.map((email) => ({email}));
      HealthCheck.smtpSettings = await Settings.get({
        prefix: 'SMTP'
      });
    } catch (err) {
      console.error(`Target emails and smtp update error: ${err.message}`);
      console.error(err);
    } finally {
      console.log("Updating target emails and smtp done.");
    }
  }

  static updateState(data) {
    const oldState = HealthCheck.lastState;
    const newState = data;

    if ((oldState === null)) {
      HealthCheck.lastState = newState;
      return (newState.status !== "ok");
    }

    const shouldMail = (newState.status !== oldState.status)
        || (newState.status === "error");

    HealthCheck.lastState = newState;

    return shouldMail;
  }
}

function makeUnknownStatus(checks, message) {
  const ret: Record<string, any> = {
    status: "error",
    info: {},
    details: checks.reduce(
      (acc, cur) => {
        acc[cur] = (cur === "backend")
        ? {
          status: "down",
          message,
        } : {
          status: "unknown"
        };
        return acc;
      },
      {}
    ),
  };
  ret.error = ret.details;
  return ret;
}

async function mainLoop() {
  await HealthCheck.updateSMTP();

  try {
    console.log("Checking health...");
    let data = null;
    try {
      data = await HealthCheck.checkHealth();
    } catch (err) {
      data = makeUnknownStatus(Object.keys(HealthController.checks), err.message);
    }
    const shouldMail = (HealthCheck.updateState(data)
                          && ((HealthCheck.mails ?? []).length > 0));

    console.dir(data.details);

    if (shouldMail || HealthCheck.lastSendFailed) {
      await HealthCheck.sendMail(data);
    }
  } catch (err) {
    console.error(`Health check error: ${err.message}`);
    console.error(err);
  } finally {
    console.log("Health check done.");
  }
}

async function bootstrap() {
  await createDataSource();

  mainLoop();
  setInterval(mainLoop, INTERVAL);
}

setTimeout(bootstrap, 5 * 60 * 1000); // wait 5 minutes before first check
