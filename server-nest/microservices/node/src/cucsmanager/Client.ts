import { XMLNode } from './XMLNode';
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

export class Client {

  private protocol;
  private host;
  private port;
  private username;
  private password;
  private tls;
  private logger;
  private cookie;

  constructor(protocol, host, port, username, password, tls, logger, cookie?) {
    this.protocol = protocol;
    this.host = host;
    this.port = port;
    this.username = username;
    this.password = password;
    this.tls = tls;
    this.logger = logger;
    this.cookie = cookie;
  }

  async postXml(xml) {
    if (xml.getParam("cookie") === undefined) {
      xml.param("cookie", this.cookie);
    }
    const res = await this.post(xml.stringify());
    if (res.status !== 200) {
      throw new Error(res);
    }
    const { data } = res;
    const parsed = XMLNode.parse(data);
    if (parsed.getParam("errorCode") !== undefined) {
      throw new Error(parsed.getParam("errorDescr"));
    }
    return parsed;
  }

  async post(body) {
    const response = await UtilityFunctions.makeRequestWithRedirects(
      this.protocol,
      this.port,
      "POST",
      {
        host: this.host,
        path: "/nuova",
      },
      {
        "Content-Type": "text/plain;charset=UTF-8",
        tlsVersion: this.tls,
      },
      body
    );
    return response;
  }

  /**
   * Login to Cisco UCS Manager.
   *
   * @param refresh true if logging in because cookie has expired
   */
  async login(refresh?) {
    if (refresh === undefined) {
      refresh = false;
    }

    if ((this.cookie !== undefined) && !refresh) {
      throw new Error("Already logged in.");
    }

    const payload = new XMLNode(
      "aaaLogin",
      {
        inName: this.username,
        inPassword: this.password,
      }
    );

    const res = await this.postXml(payload);

    if (res.getParam("outCookie") === undefined) {
      throw new Error(`No cookie received: ${res.stringify()}`);
    }
    this.cookie = res.getParam("outCookie");
  }

  async logout() {
    if (this.cookie === undefined) {
      throw new Error("Not logged in.");
    }

    const payload = new XMLNode(
      "aaaLogout",
      {
        inCookie: this.cookie,
      }
    );

    const res = await this.postXml(payload);

    if (res.getParam("outStatus") !== "success") {
      throw new Error(`Error while logging out: ${res.stringify()}`);
    }
  }

}