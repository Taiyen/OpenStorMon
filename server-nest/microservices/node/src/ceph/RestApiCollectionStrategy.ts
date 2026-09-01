import * as http from "http";
import * as https from "https";

/**
 * Strategy class for collecting data from REST APIs, specifically Prometheus metrics.
 * Handles authentication and attempts to collect data from multiple IP addresses.
 */
export class RestApiCollectionStrategy {
  private ipAddresses: string[];
  private ipOrder: string[] = [];
  private port: number;
  private token: string | null = null;
  private username?: string;
  private password?: string;
  private availableIp: string | null = null;

  /**
   * Creates an instance of RestApiCollectionStrategy.
   *
   * @param ipAddresses - Array of IP addresses to collect data from.
   * @param port - Port number to use for connections.
   * @param username - Optional username for authentication.
   * @param password - Optional password for authentication.
   */
  constructor(ipAddresses: string[], port: number, username?: string, password?: string) {
    this.ipAddresses = ipAddresses;
    this.port = port;
    this.username = username;
    this.password = password;
    this.initializeIpOrder();
  }

  /**
   * Initializes the order of IP addresses to be used for data collection.
   */
  private initializeIpOrder(): void {
    this.ipOrder = [...this.ipAddresses];
  }

  /**
   * Authenticates with the given IP address to retrieve a token, if credentials are provided.
   *
   * @param ip - IP address to authenticate with.
   * @param shouldThrow - Whether to throw an error if authentication fails. Defaults to true.
   */
  private async authenticate(ip: string, shouldThrow: boolean = true): Promise<void> {
    if (!this.username || !this.password) {
      return;
    }

    const authUrl = `https://${ip}/api/authenticate`;
    try {
      const response = await fetch(authUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: this.username, password: this.password })
      });

      if (!response.ok) throw new Error("Failed to authenticate");

      const data = await response.json();
      this.token = data.token;
    } catch (error) {
      console.error(`Authentication error for ${ip}:`, error);
      if (shouldThrow) {
        throw new Error(`Failed to authenticate with ${ip}`);
      }
    }
  }

  public getAvailableIp(): string | null {
    return this.availableIp;
  }
  /**
   * Attempts to collect metrics from the list of IP addresses and returns the data as a raw string.
   *
   * @returns A promise that resolves to the raw Prometheus metrics data.
   * @throws Error if data collection fails from all IP addresses.
   */
  public async collect(): Promise<string> {
    let attempts = 0;
    let response: string | null = null;

    while (attempts < this.ipOrder.length) {
      const ip = this.ipOrder[0];
      attempts++;

      // Authenticate if needed
      if (!this.token && this.username && this.password) {
        await this.authenticate(ip);
      }

      try {
        response = await this.tryCollectFromIp(ip);

        if (response) {
          //console.log("Data received from IP:", ip);
          this.availableIp = ip;
          break;
        } else {
          //console.log("No data received from IP:", ip);
        }
      } catch (error) {
        // Log the error and proceed to the next IP address
        //console.error("Error collecting data from IP:", ip, error);
      }

      // Move the current IP to the end of the list and try the next one
      //console.log("Trying next IP...");
      this.ipOrder.push(this.ipOrder.shift()!);
    }

    if (!this.availableIp) {
      //console.error(`No IP addresses responded successfully.`);
      throw new Error(`Failed to collect data.`);
    }

    return response!;
  }

  /**
   * Tries to collect metrics from a specific IP address.
   *
   * @param ip - IP address to collect data from.
   * @returns A promise that resolves to the raw data string, or null if collection fails.
   */

  // private async tryCollectFromIp(ip: string): Promise<string | null> {
  //   const isHttps = this.port === 443;
  //   const url = isHttps
  //     ? `https://${ip}/`
  //     : `http://${ip}:${this.port}/metrics`;

  //   try {
  //     // Dynamicky volí HTTP nebo HTTPS agenta
  //     const agent = isHttps
  //       ? new https.Agent({ rejectUnauthorized: false }) // HTTPS agent ignoruje certifikát
  //       : new http.Agent(); // HTTP agent pro HTTP dotazy

  //     const headers: Record<string, string> = {
  //       'Content-Type': 'text/plain',
  //     };

  //     if (this.token) {
  //       headers['Authorization'] = `Bearer ${this.token}`;
  //     }

  //     // Přidání agenta do fetch
  //     const response = await fetch(url, { headers, agent } as any);

  //     if (!response.ok) throw new Error("Failed to fetch data");

  //     const data = await response.text();
  //     console.log("DATA", data)
  //     return data;

  //   } catch (error) {
  //     if (error instanceof TypeError && error.message.includes('Invalid URL')) {
  //       throw new Error(`Invalid URL: ${url}`);
  //     }
  //     throw new Error(`Failed to collect metrics from ${ip}: ${error.message || error}`);
  //   }
  // }


  private async tryCollectFromIp(ip: string): Promise<string | null> {
    const isHttps = this.port === 443;
    const url = isHttps
      ? `https://${ip}/metrics`
      : `http://${ip}:${this.port}/metrics`;

    return new Promise((resolve, reject) => {
      const options = {
        method: 'GET',
        headers: {
          'Content-Type': 'text/plain',
        },
        agent: isHttps
          ? new https.Agent({ rejectUnauthorized: false }) // HTTPS agent
          : new http.Agent(), // HTTP agent
      };

      if (this.token) {
        options.headers['Authorization'] = `Bearer ${this.token}`;
      }

      const httpModule = isHttps ? https : http;

      const req = httpModule.request(url, options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve(data);
          } else {
            reject(
              new Error(
                `Failed to fetch data. Status: ${res.statusCode}, Response: ${data}`
              )
            );
          }
        });
      });

      req.on('error', (error) => {
        reject(new Error(`Failed to collect metrics from ${ip}: ${error.message}`));
      });

      req.end();
    });
  }
}
