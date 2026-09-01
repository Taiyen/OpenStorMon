import * as net from 'net';
import { Logger } from "@nestjs/common";

export interface LinuxServiceRuntimeConfig {
  metrics_batch_size?: number;
  metrics_flush_interval_sec?: number;
  arch_batch_size?: number;
  arch_flush_interval_sec?: number;
  arch_http_chunk_size?: number;
  config_batch_size?: number;
  config_flush_interval_sec?: number;
  config_flush_offset_sec?: number;
  syslog_batch_size?: number;
  syslog_flush_interval_sec?: number;
}

export const DEFAULT_RUNTIME_CONFIG: Required<LinuxServiceRuntimeConfig> = {
  metrics_batch_size: 50000,
  metrics_flush_interval_sec: 600,
  arch_batch_size: 10000,
  arch_flush_interval_sec: 600,
  arch_http_chunk_size: 500,
  config_batch_size: 500,
  config_flush_interval_sec: 600,
  config_flush_offset_sec: 10,
  syslog_batch_size: 10000,
  syslog_flush_interval_sec: 600,
};

export const DEFAULT_LINUX_SERVICE_CONTROL_PORT = 9091;

export class LinuxServiceConfigHandler {

  static async sendRuntimeConfig(
    config: Partial<LinuxServiceRuntimeConfig>,
    port: number = DEFAULT_LINUX_SERVICE_CONTROL_PORT,
    logger?: Logger,
  ): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const socket = net.createConnection(
        { host: "127.0.0.1", port },
        () => {
          socket.write(JSON.stringify(config));
          socket.end();
        }
      );

      socket.on("error", (err) => {
        logger?.error("Failed to send runtime config to linux-service");
        logger?.error(`[Linux Service Config]: ${err}`);
        reject(err);
      });

      socket.on("end", () => {
        resolve();
      });
    });
  }

}
