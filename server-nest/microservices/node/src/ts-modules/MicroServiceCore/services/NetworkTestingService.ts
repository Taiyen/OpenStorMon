import { MicroserviceTaskDataDTO } from '@xormon/common/microserviceTaskData.dto';
import { ApiService } from '../ApiService';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import * as http from 'http'; // For HTTP
import * as https from 'https'; // For HTTPS
import { execSync } from 'child_process';
import { ServiceLogger } from '../../ServiceLogger';

export class NetworkTestingService {
  private apiService: ApiService;

  /**
   * Creates an instance of NetworkTestingService.
   * @param baseUrl - The base URL for the API.
   * @param props - Properties containing data needed for API access.
   * @param logger - Instance of logger
   */
  constructor(private baseUrl: string, private props: MicroserviceTaskDataDTO, private logger: ServiceLogger) {
    this.apiService = new ApiService(baseUrl, props.jwt);
  }

  /**
   * Tests a TCP connection to a specific host and port.
   * @param host - The IP address or hostname of the server.
   * @param port - The port number to connect to.
   * @returns A promise that resolves with a BasicResponseDTO:
   *   - status 200 if the connection was successful,
   *   - status 500 if there was an error,
   *   - status 408 if the connection timed out.
   */
  public async connTestTCP(host: string, port: number): Promise<BasicResponseDTO> {
    const net = require('net');
    return new Promise((resolve) => {
      const sock = net.createConnection({ host, port }, () => {
        sock.destroy();
        resolve(new BasicResponseDTO(200));
      });
      sock.on('error', (err: Error) => {
        resolve(new BasicResponseDTO(500, err.message));
      });
      setTimeout(() => {
        sock.end();
        resolve(new BasicResponseDTO(408, 'Connection timed out'));
      }, 5000); // 5-second timeout
    });
  }

  /**
   * Tests a UDP connection to a specific host and port.
   * @param host - The IP address or hostname of the server.
   * @param port - The port number to send data to.
   * @returns A promise that resolves with a BasicResponseDTO:
   *   - status 200 if the UDP message was successfully sent,
   *   - status 500 if there was an error,
   *   - status 408 if the connection timed out.
   */
  public async connTestUDP(host: string, port: number): Promise<BasicResponseDTO> {
    const dgram = require('dgram');
    const socket = dgram.createSocket('udp4');
    let resolved = false; // Flag to prevent double resolution

    return new Promise((resolve) => {
      const cleanup = () => {
        try {
          if (!socket.destroyed) {
            socket.close();
          }
        } catch (error) {
          // Ignore errors during cleanup
        }
      };

      socket.send('Hello', 0, 'Hello'.length, port, host, (err: Error) => {
        if (resolved) return; // Already resolved by timeout
        resolved = true;

        if (err) {
          resolve(new BasicResponseDTO(500, err.message));
        } else {
          resolve(new BasicResponseDTO(200));
        }
        cleanup();
      });

      setTimeout(() => {
        if (resolved) return; // Already resolved by send callback
        resolved = true;
        resolve(new BasicResponseDTO(408, 'Connection timed out'));
        cleanup();
      }, 5000); // 5-second timeout
    });
  }

  /**
   * Performs an API connection test by sending a request to the given API endpoint.
   * @param url - The full API URL to test.
   * @param method - The HTTP method to use (GET, POST, etc.). Defaults to GET.
   * @param headers - Optional headers to include in the request.
   * @param data - Optional data to send with POST requests.
   * @returns A promise that resolves to a BasicResponseDTO with:
   *   - status 200 if the request was successful (for GET),
   *   - status 201 if the request was successful (for POST),
   *   - status 500 if there was an error.
   */
  public async apiTest(url: string, method: string = 'GET', headers: Record<string, string> = {}, data?: any): Promise<BasicResponseDTO> {
    return new Promise((resolve) => {
      try {
        const isHttps = url.startsWith('https');
        const requestModule = isHttps ? https : http;

        // Define agents
        const agent = isHttps
          ? new https.Agent({ rejectUnauthorized: false }) // HTTPS agent, allow self signed cerf, or expired
          : new http.Agent(); // HTTP agent

        // Prepare request body for POST
        const postData = method === 'POST' && data ? JSON.stringify(data) : undefined;

        // Define request options with proper headers for JSON API
        const options: https.RequestOptions | http.RequestOptions = {
          method: method.toUpperCase(),
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            ...(postData && { 'Content-Length': Buffer.byteLength(postData).toString() }),
            ...headers // Add custom headers
          },
          agent: agent,
          timeout: 30000, // 30 second timeout
        };

        // Enhanced logging for debugging
        const requestInfo = {
          method,
          url,
          headers: options.headers
        };

        // Log complete request details
        this.logger.debug(`Making request: ${JSON.stringify(requestInfo, null, 2)}`, 2);

        const req = requestModule.request(url, options, (res) => {
          let data = '';

          res.on('data', (chunk) => {
            data += chunk;
          });

          res.on('end', () => {
            // Enhanced response logging
            const responseInfo = {
              url,
              statusCode: res.statusCode,
              headers: res.headers,
              data: data.substring(0, 1000) // Limit data length in logs
            };

            if (res.statusCode === 401) {
              this.logger.error(`Authentication failed: ${JSON.stringify(responseInfo, null, 2)}`);
            } else {
              this.logger.debug(`Response received: ${JSON.stringify(responseInfo, null, 2)}`, 2);
            }

            resolve(new BasicResponseDTO(res.statusCode || 0, data));
          });
        });

        req.on('error', (err: Error) => {
          this.logger.error(`API Request error for ${url}: ${err.message}`);
          resolve(new BasicResponseDTO(500, err.message));
        });

        req.on('timeout', () => {
          req.destroy();
          this.logger.error(`API Request timeout for ${url}`);
          resolve(new BasicResponseDTO(408, 'Request timeout'));
        });

        // Send POST data if available
        if (postData) {
          req.write(postData);
        }

        req.end();
      } catch (error: any) {
        this.logger.error(`API Request failed for ${url}: ${error.message}`);
        resolve(new BasicResponseDTO(500, error.message));
      }
    });
  }

  /**
   * Checks if a UDP scan can reach a specific address and port.
   * @param address - The IP address of the host.
   * @param port - The UDP port to scan.
   * @returns A promise resolving to true if the port responds, false otherwise.
   */
  public async scanUDP(address: string, port: number): Promise<boolean> {
    const dgram = require('dgram');
    return new Promise((resolve) => {
      const socket = dgram.createSocket('udp4');

      socket.send('Hello', port, address, (error) => {
        if (error) {
          socket.close();
          resolve(false);
        }
      });

      socket.once('message', () => {
        socket.close();
        resolve(true);
      });

      socket.on('error', () => {
        socket.close();
        resolve(false);
      });

      setTimeout(() => {
        socket.close();
        resolve(false);
      }, 1000); // Timeout after 1 second if no response
    });
  }

  /**
   * Checks if a specific TCP port is open on the local machine.
   * @param port - The TCP port to check.
   * @returns True if the port is open, false if the port is in LISTEN state.
   */
  public isPortOpen(port: number): boolean {
    try {
      const netstatOutput = execSync(`netstat -an | grep "LISTEN" | grep ":${port} "`).toString();
      return !netstatOutput.includes(port.toString()); // Returns false if port is in LISTEN state
    } catch {
      return true; // Returns true if netstat fails (assuming port is closed)
    }
  }
}
