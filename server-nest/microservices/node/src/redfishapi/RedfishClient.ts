import { HttpStatus } from "@nestjs/common";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import * as utils from "./utils";

export class RedfishError extends Error {
  constructor(message: string|any) {
    super((typeof message === "string") ? message : JSON.stringify(message));
  }
}

export class RedfishClient {

  host: string;
  username: string;
  password: string;
  protocol: string;
  port: string;
  logger: ServiceLogger;

  auth: string = "X-Auth-Token";
  token: string = null;
  location: string|{host: string, path: string} = null;
  tls: string = "TLSv1.2";

  constructor (protocol, host, port, username, password, logger, auth?, token?, location?, tls?) {
    this.protocol = protocol;
    this.host = host;
    this.port = port;
    this.username = username;
    this.password = password;
    this.logger = logger;
    if (auth !== undefined) {
      this.auth = auth;
    }
    if (token !== undefined) {
      this.token = token;
    }
    if (location !== undefined) {
      this.location = location;
    }
    if (tls !== undefined) {
      this.tls = tls;
    }
  }

  getHeaders(): Record<string, string> {
    this.checkLoggedIn();
    return {
      [this.auth]: this.token,
    };
  }

  checkStatus(response, statusCodes) {
    statusCodes = utils.arrayify(statusCodes);
    for (const statusCode of statusCodes) {
      if (response.status === statusCode) {
        return;
      }
    }
    throw new RedfishError(response);
  }

  checkLoggedIn() {
    if (this.token === null) {
      throw new RedfishError("Not logged in.");
    }
  }

  async login() {
    if (this.token !== null) {
      throw new RedfishError("Already logged in.");
    }

    const data = {
      UserName: this.username,
      Password: this.password,
    };

    const response: any = await this.post("/redfish/v1/SessionService/Sessions/", data);

    this.checkStatus(response, HttpStatus.CREATED);

    this.token = utils.getCaseInsensitive(response.headers, "x-auth-token");
    const location = utils.getCaseInsensitive(response.headers, "location");

    this.location = location.startsWith("/redfish")
        ? { host: this.host, path: location }
        : location;
  }

  async post(path, data = {}) {
    this.logger.info(`POSTing to '${path}'`);
    return await UtilityFunctions.makeRequestWithRedirects(
      this.protocol,
      this.port,
      "POST",
      {
        host: this.host,
        path,
      },
      {
        tlsVersion: this.tls,
      },
      data
    );
  }

  async logout() {
    this.checkLoggedIn();

    const response = await UtilityFunctions.makeRequestWithRedirects(
      this.protocol,
      this.port,
      "DELETE",
      this.location,
      {
        headers: this.getHeaders(),
        tlsVersion: this.tls,
      }
    );

    this.checkStatus(response, [HttpStatus.OK, HttpStatus.NO_CONTENT]);
  }

  async getResponse(path, attempts = 0) {
    this.logger.info(`Fetching '${path}' with ${JSON.stringify(this.getHeaders())} (${attempts})`);
    try {
      const response = await UtilityFunctions.makeRequestWithRedirects(
        this.protocol,
        this.port,
        "GET",
        {
          host: this.host,
          path: path,
        },
        {
          headers: this.getHeaders(),
          tlsVersion: this.tls,
        }
      );
      this.checkStatus(response, HttpStatus.OK);
      this.logger.debug(response.data, 1);
      response.data = JSON.parse(response.data);
      return response;
    } catch (err) {
      if (attempts < 1) {
        const pauseDuration = 1000;
        await new Promise((resolve, reject) => setTimeout(() => resolve(1), pauseDuration));
        return await this.getResponse(path, attempts + 1);
      }
      throw err;
    }
  }

  async getData(path) {
    const fragmentIndex = path.indexOf("#");
    if (fragmentIndex !== -1) {
      const topPath = path.substring(0, fragmentIndex);
      const fragment = path.substring(fragmentIndex + 1);
      this.logger.info(`Fetching fragment '${fragment}' from '${topPath}'`);
      const data = (await this.getResponse(topPath)).data;
      const p = fragment.split("/").filter(x => x.length > 0);
      return utils.getByPath(data, p);
    }
    return (await this.getResponse(path)).data;
  }

  async tryGetData(path) {
    try {
      return await this.getData(path)
    } catch (err) {
      if (!(err instanceof RedfishError)) {
        throw err;
      }
      this.logger.error(`Cannot GET '${path}': ${err.message}`);
      return {};
    }
  }

}

export class CachedRedfishClient extends RedfishClient {

  cache: Record<string, any> = {};

  constructor (client) {
    super(
      client.protocol,
      client.host,
      client.port,
      client.username,
      client.password,
      client.logger,
      client.auth,
      client.token,
      client.location,
      client.tls
    );
  }

  async getResponse(path, attempt = 0) {
    if ((this.cache[path] === undefined) || (attempt > 0)) {
      this.cache[path] = await super.getResponse(path, attempt);
    } else {
      this.logger.info(`Using cache for '${path}'`);
    }
    return this.cache[path];
  }

}