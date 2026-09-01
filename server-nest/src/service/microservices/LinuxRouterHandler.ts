import * as net from 'net';
import { Logger } from "@nestjs/common";
import { Variables } from "../configuration/Variables";
import { App } from "../configuration/App";

export interface RouterTlsOptions {
  tls_cert_pem: string;
  tls_key_pem: string;
}

export interface RouterBaseConfig {
  listen_addr: string;
  legacy_plain: string;
  legacy_tls: string;
  grpc_plain: string;
  grpc_tls: string;
}

export interface RouterConfig extends RouterBaseConfig, Partial<RouterTlsOptions> { }

export const DEFAULT_ROUTER_CONFIG: RouterBaseConfig = {
  listen_addr: ":8162",
  legacy_plain: "127.0.0.1:8163",
  legacy_tls: "127.0.0.1:8163",
  grpc_plain: "127.0.0.1:8164",
  grpc_tls: "127.0.0.1:8165",
};

export const ROUTER_VARIABLE_KEYS = ['router_port', 'PORT', 'port', 'go_service_port', 'go_service_tls_port'];

export const LEGACY_PORT_VARIABLE_KEY = 'legacy_service_port';

export class LinuxRouterHandler {

  static async buildConfigFromVariables(): Promise<RouterConfig> {
    const vars = await Variables.get([...ROUTER_VARIABLE_KEYS, LEGACY_PORT_VARIABLE_KEY], 'linux');
    const { crt, key } = await App.getCert();

    const legacyAddr = vars['legacy_service_port']
      ? `127.0.0.1:${vars['legacy_service_port']}`
      : DEFAULT_ROUTER_CONFIG.legacy_plain;

    return {
      ...DEFAULT_ROUTER_CONFIG,
      listen_addr: vars['PORT'] || vars['port'] ? `:${vars['PORT'] || vars['port']}` : vars['router_port'] ? `:${vars['router_port']}` : DEFAULT_ROUTER_CONFIG.listen_addr,
      legacy_plain: legacyAddr,
      legacy_tls: legacyAddr,
      grpc_plain: vars['go_service_port'] ? `127.0.0.1:${vars['go_service_port']}` : DEFAULT_ROUTER_CONFIG.grpc_plain,
      grpc_tls: vars['go_service_tls_port'] ? `127.0.0.1:${vars['go_service_tls_port']}` : DEFAULT_ROUTER_CONFIG.grpc_tls,
      tls_cert_pem: crt,
      tls_key_pem: key,
    };
  }

  static async sendRouterConfig(config: RouterConfig, logger?: Logger): Promise<void> {
    console.log("Sending config to golang-router");
    await new Promise<void>((resolve, reject) => {
      const socket = net.createConnection(
        { host: "127.0.0.1", port: 8166 },
        () => {
          socket.write(JSON.stringify(config));
          socket.end();
        }
      );

      socket.on("error", (err) => {
        logger?.error("Failed to send config to golang-router");
        logger?.error(`[Golang Router Config]: ${err}`);
        reject(err);
      });

      socket.on("end", () => {
        resolve();
      });
    });
  }

}