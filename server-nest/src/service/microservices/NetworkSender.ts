import { NetworkType } from '@dto/networkTypes.dto';
import * as winston from 'winston';
import { logFormat } from '@xormon/service/log/Format';
import { EventEmitter } from 'events';

// Create a single shared logger instance
const sharedLogger = winston.createLogger({
  format: winston.format.combine(winston.format.timestamp(), logFormat),
  transports: [
    new winston.transports.File({ filename: 'logs/microservices-error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/microservices.log' }),
  ],
});

export class NetworkSender extends EventEmitter {
  private networkType: NetworkType;
  private host: string;
  private port: number;
  private microservice: string;
  private client: any = null;
  private logger: winston.Logger;

  constructor(networkType: NetworkType, host: string, port: number, microservice: string) {
    super();
    this.networkType = networkType;
    this.host = host;
    this.port = port;
    this.microservice = microservice;
    this.logger = sharedLogger;
  }

  // One-way communication - sends data and immediately closes the connection
  async sendData(data: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
      try {
        const base = typeof data === 'string' ? JSON.parse(data) : data;
        const payload = JSON.stringify({ ...base, mode: 'oneway' });
        switch (this.networkType) {
          case NetworkType.TCP:
            this._sendDataTCPOneWay(payload, () => resolve(true), reject);
            break;
          case NetworkType.WS:
            this._sendDataWSOneWay(payload, () => resolve(true), reject);
            break;
          case NetworkType.SocketIO:
            this._sendDataSocketIOOneWay(payload, () => resolve(true), reject);
            break;
          default:
            throw new Error(`Unsupported network type: ${this.networkType}`);
        }
      } catch (error) {
        this.logger.log('error', `[${this.microservice}] Error in sending data: ${error}`);
        this.destroyClient();
        reject(error);
      }
    });
  }

  // Two-way communication - sends data and waits for a response...
  async sendDataTwoWay(data: string): Promise<any> {
    return new Promise((resolve, reject) => {
      let receivedData: any[] = [];

      this.once('data', (data) => {
        receivedData.push(data);
      });

      this.once('error', (error) => {
        reject(error);
      });

      this.once('close', () => {
        resolve(receivedData);
      });

      const base = typeof data === 'string' ? JSON.parse(data) : data;
      const payload = JSON.stringify({ ...base, mode: 'twoway' });
      this._initiateTwoWayConnection(payload);
    });
  }

  // Methods for one-way communication
  private _sendDataTCPOneWay(data: string, onSuccess: () => void, onError: (error: any) => void) {
    const net = require('net');
    const client = new net.Socket();

    client.connect(this.port, this.host, () => {
      client.write(data + "\n", () => {
        this.logger.log('info', `[${this.microservice}] Data sent via TCP`);
        // Wait 100ms before disconnecting to ensure message delivery
        setTimeout(() => {
          this.destroyClient(client);
          onSuccess();
        }, 100);
      });
    });

    client.on('error', (error) => {
      this.logger.log('error', `[${this.microservice}] TCP Error: ${error}`);
      this.destroyClient(client);
      onError(error);
    });
  }

  private _sendDataWSOneWay(data: string, onSuccess: () => void, onError: (error: any) => void) {
    const WebSocket = require('ws');
    const client = new WebSocket(`ws://${this.host}:${this.port}`);

    client.on('open', () => {
      client.send(data, (error) => {
        if (error) {
          this.logger.log('error', `[${this.microservice}] Error sending data via WebSocket: ${error}`);
          this.destroyClient(client);
          onError(error);
          return;
        }

        this.logger.log('info', `[${this.microservice}] Data sent via WebSocket`);
        // Wait 100ms before disconnecting to ensure message delivery
        setTimeout(() => {
          this.destroyClient(client);
          onSuccess();
        }, 100);
      });
    });

    client.on('error', (error) => {
      this.logger.log('error', `[${this.microservice}] WebSocket Error: ${error.message}`);
      this.destroyClient(client);
      onError(error);
    });
  }

  private _sendDataSocketIOOneWay(data: string, onSuccess: () => void, onError: (error: any) => void) {
    const io = require('socket.io-client');
    const socketClient = io(`http://${this.host}:${this.port}`, {
      transports: ['websocket']
    });

    socketClient.on('connect', () => {
      // Emit message
      socketClient.emit('message', data);
      this.logger.log('info', `[${this.microservice}] Data sent via Socket.IO`);

      // Wait 100ms before disconnecting to ensure message delivery
      setTimeout(() => {
        this.destroyClient(socketClient);
        onSuccess();
      }, 100);
    });

    socketClient.on('connect_error', (error) => {
      this.logger.log('error', `[${this.microservice}] Socket.IO Error: ${error.message}`);
      try {
        socketClient.disconnect();
      } catch (e) {
        // Ignore disconnection errors
      }
      onError(error);
    });
  }

  // Methods for two-way communication
  private _initiateTwoWayConnection(data: string) {
    switch (this.networkType) {
      case NetworkType.TCP:
        this._sendDataTCPTwoWay(data);
        break;
      case NetworkType.WS:
        this._sendDataWSTwoWay(data);
        break;
      case NetworkType.SocketIO:
        this._sendDataSocketIOTwoWay(data);
        break;
      default:
        throw new Error(`Unsupported network type: ${this.networkType}`);
    }
  }

  private _sendDataTCPTwoWay(data: string) {
    const net = require('net');
    this.client = new net.Socket();

    this.client.connect(this.port, this.host, () => {
      this.client.write(data + "\n");
      this.logger.log('info', `[${this.microservice}] Connected via TCP`);
    });

    this.client.on('data', (data) => {
      this.logger.log('info', `[${this.microservice}] Received via TCP: ${data}`);
      this.emit('data', data.toString());
    });

    this.client.on('close', () => {
      this.emit('close');
    });

    this.client.on('error', (error) => {
      this.logger.log('error', `[${this.microservice}] Error: ${error}`);
      this.emit('error', error);
    });
  }

  private _sendDataWSTwoWay(data: string) {
    const WebSocket = require('ws');
    this.client = new WebSocket(`ws://${this.host}:${this.port}`);

    this.client.on('open', () => {
      this.client.send(data);
      this.logger.log('info', `[${this.microservice}] Connected via WebSocket`);
    });

    this.client.on('message', (message) => {
      this.logger.log('info', `[${this.microservice}] Received via WebSocket: ${message}`);
      this.emit('data', message.toString());
    });

    this.client.on('close', () => {
      this.emit('close');
    });

    this.client.on('error', (error) => {
      this.logger.log('error', `[${this.microservice}] Error: ${error.message}`);
      this.emit('error', error);
    });
  }

  private _sendDataSocketIOTwoWay(data: string) {
    const io = require('socket.io-client');
    this.client = io(`http://${this.host}:${this.port}`, {
      transports: ['websocket']
    });

    this.client.on('connect', () => {
      this.client.emit('message', data);
      this.logger.log('info', `[${this.microservice}] Connected via Socket.IO`);
    });

    this.client.on('response', (response) => {
      this.logger.log('info', `[${this.microservice}] Received via Socket.IO: ${response}`);
      this.emit('data', response);
    });

    this.client.on('disconnect', () => {
      this.emit('close');
    });

    this.client.on('connect_error', (error) => {
      this.logger.log('error', `[${this.microservice}] Error: ${error.message}`);
      this.emit('error', error);
    });
  }

  destroyClient(client?: any) {
    client = client || this.client;
    if (client) {
      try {
        if (this.networkType === NetworkType.TCP && client.destroy) {
          client.destroy();
        } else if (this.networkType === NetworkType.WS && client.close) {
          client.close();
        } else if (this.networkType === NetworkType.SocketIO && client.disconnect) {
          client.disconnect();
        }
        this.logger.log('info', `[${this.microservice}] Connection closed`);
      } catch (error) {
        this.logger.log('error', `[${this.microservice}] Error closing connection: ${error.message}`);
      }
      client = null;
    }
  }
}
