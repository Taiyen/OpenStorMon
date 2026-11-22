import { HttpStatus } from "@nestjs/common";
import * as utils from "../redfishapi/utils";
import { RedfishClient, RedfishError } from "../redfishapi/RedfishClient";

export class OMEClient extends RedfishClient {
  async login() {
    if (this.token !== null) {
      throw new RedfishError("Already logged in.");
    }

    const response: any = await this.post("/api/SessionService/Sessions", {
      UserName: this.username,
      Password: this.password,
      SessionType: "API",
    });

    this.checkStatus(response, HttpStatus.CREATED);

    this.token = utils.getCaseInsensitive(response.headers, "x-auth-token");
    if (!this.token) {
      throw new RedfishError("OME did not return an X-Auth-Token header.");
    }

    const location = utils.getCaseInsensitive(response.headers, "location");
    this.location = ((typeof location === "string") && location.startsWith("/"))
        ? { host: this.host, path: location }
        : location;
  }

}
