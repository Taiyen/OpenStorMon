import { HttpStatus } from "@nestjs/common";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import * as utils from "../redfishapi/utils";
import { RedfishClient, RedfishError } from "../redfishapi/RedfishClient";

export class OneViewClient extends RedfishClient {

  private domain: string = "Local";

  constructor (client, domain?) {
    super(
      client.protocol,
      client.host,
      client.port,
      client.username,
      client.password,
      client.logger,
      "Auth",
      client.token,
      client.location,
      client.tls
    );
    this.domain = domain ?? "Local";
  }

  async login() {
    if (this.token !== null) {
      throw new RedfishError("Already logged in.");
    }

    const data = {
      authLoginDomain: this.domain,
      userName: this.username,
      password: this.password,
    };

    const response: any = await this.post("/rest/login-sessions", data);

    this.checkStatus(response, HttpStatus.OK);

    this.token = JSON.parse(response.data).sessionID;
  }

  async logout() {
    this.checkLoggedIn();

    const response = await UtilityFunctions.makeRequestWithRedirects(
      this.protocol,
      this.port,
      "DELETE",
      {
        host: this.host,
        path: "/rest/login-sessions",
      },
      {
        headers: this.getHeaders(),
      }
    );

    this.checkStatus(response, [HttpStatus.OK, HttpStatus.NO_CONTENT]);
  }

}
