import { Client } from 'ssh2';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { ServiceLogger } from '../../ServiceLogger';
import * as fs from 'fs';

export interface SshOptions {
  host: string;
  port?: number;
  username: string;
  password?: string;
  privateKeyPath?: string;
  timeoutMs?: number;
}

export class SshTestingService {
  constructor() {}

  /**
   * Executes SSH command on remote host
   */
  public async execCommand(
    options: SshOptions,
    command: string
  ): Promise<BasicResponseDTO> {
    const timeout = options.timeoutMs ?? 15000;


    return new Promise((resolve) => {
      const conn = new Client();
      let stdout = '';
      let stderr = '';
      let resolved = false;

      const resolveOnce = (resp: BasicResponseDTO) => {
        if (resolved) return;
        resolved = true;
        try {
          conn.end();
        } catch {}
        resolve(resp);
      };

      const connectOptions: any = {
        host: options.host,
        port: options.port ?? 22,
        username: options.username,
        readyTimeout: timeout,
      };

      if (options.privateKeyPath) {
        connectOptions.privateKey = fs.readFileSync(options.privateKeyPath);
      } else if (options.password) {
        connectOptions.password = options.password;
      }

      conn
        .on('ready', () => {
          //this.logger.debug(`SSH ready: ${options.host}`, 2);

          conn.exec(command, (err, stream) => {
            if (err) {
              return resolveOnce(
                new BasicResponseDTO(500, err.message)
              );
            }

            stream
              .on('data', (data: Buffer) => {
                stdout += data.toString();
              })
              .stderr.on('data', (data: Buffer) => {
                stderr += data.toString();
              });

            stream.on('close', (code: number) => {
              /* this.logger.debug(
                `SSH command finished (${code}): ${command}`,
                2
              ); */
              console.log('stream close code:', code);
              console.log('stream stdout collected:', stdout);
              console.log('stream stderr collected:', stderr);

              if (code !== 0 && stderr) {
                return resolveOnce(
                  new BasicResponseDTO(500, stderr.trim())
                );
              }

              resolveOnce(
                new BasicResponseDTO(200, stdout.trim())
              );
            });
          });
        })
        .on('error', (err) => {
          //this.logger.error(`SSH error: ${err.message}`);
          resolveOnce(
            new BasicResponseDTO(500, err.message)
          );
        })
        .on('timeout', () => {
          //this.logger.error(`SSH timeout: ${options.host}`);
          resolveOnce(
            new BasicResponseDTO(408, 'SSH connection timeout')
          );
        })
        .connect(connectOptions);
    });
  }

  public async testConnection(options: SshOptions): Promise<BasicResponseDTO> {
    return this.execCommand(options, 'echo OK');
  }
}
