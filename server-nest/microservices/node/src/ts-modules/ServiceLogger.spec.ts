import { ServiceLogger } from './ServiceLogger';
import * as fs from 'fs';
import * as path from 'path';

// Mocking, every mkdirSync etc (from instance of ServiceLogger) are only simulated!
jest.mock('fs');
jest.mock('path');

describe('ServiceLogger', () => {
  const hwType = 'test__dir';
  const deviceUUID = '6379eefa-0ff0-40f5-995b-05c6ba6808b3';
  const alias = 'alias-device';
  const baseDir = '/home/xormon/nextgen/server-nest/ts-modules/logs';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('should create log directory if it does not exist', () => {
    (path.join as jest.Mock).mockImplementation((...args) => args.join('/'));
    (fs.existsSync as jest.Mock).mockReturnValue(false);
    const mkdirSyncMock = (fs.mkdirSync as jest.Mock).mockImplementation(() => { });

    const logger = new ServiceLogger(hwType, deviceUUID, alias);

    expect(mkdirSyncMock).toHaveBeenCalledWith(`${baseDir}/${hwType}`, { recursive: true });
  });

  test('should not create log directory if it already exists', () => {
    (path.join as jest.Mock).mockImplementation((...args) => args.join('/'));
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    const mkdirSyncMock = (fs.mkdirSync as jest.Mock).mockImplementation(() => { });

    // Instantiate the logger
    const logger = new ServiceLogger(hwType, deviceUUID, alias);

    expect(mkdirSyncMock).not.toHaveBeenCalled();
  });

  test('should create alias file if it does not exist', () => {
    (path.join as jest.Mock).mockImplementation((...args) => args.join('/'));
    (fs.existsSync as jest.Mock).mockReturnValue(false);
    const writeFileSyncMock = (fs.writeFileSync as jest.Mock).mockImplementation(() => { });

    // Instantiate the logger
    const logger = new ServiceLogger(hwType, deviceUUID, alias);

    expect(writeFileSyncMock).toHaveBeenCalledWith(`${baseDir}/${hwType}/${deviceUUID}_${alias}.alias`, '');
  });

  test('should log an info message', () => {
    (path.join as jest.Mock).mockImplementation((...args) => args.join('/'));
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    const writeStreamMock = {
      write: jest.fn(), // strem
    };
    (fs.createWriteStream as jest.Mock).mockReturnValue(writeStreamMock);

    const logger = new ServiceLogger(hwType, deviceUUID, alias);

    // Test
    logger.info('Test message');

    expect(writeStreamMock.write).toHaveBeenCalledWith(expect.stringContaining('Test message'));
  });


  test('should log an info message with color if coloredOutput is enabled', () => {
    (path.join as jest.Mock).mockImplementation((...args) => args.join('/'));
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    const writeStreamMock = {
      write: jest.fn(),
    };
    (fs.createWriteStream as jest.Mock).mockReturnValue(writeStreamMock);

    const logger = new ServiceLogger(hwType, deviceUUID, alias, true); // Enable coloredOutput

    // Test
    logger.info('Test message');

    expect(writeStreamMock.write).toHaveBeenCalledWith(expect.stringContaining('\x1b[32m')); // Green color
    expect(writeStreamMock.write).toHaveBeenCalledWith(expect.stringContaining('\x1b[0m')); // Reset color
  });

  test('should log an info message without color if coloredOutput is disabled', () => {
    (path.join as jest.Mock).mockImplementation((...args) => args.join('/'));
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    const writeStreamMock = {
      write: jest.fn(),
    };
    (fs.createWriteStream as jest.Mock).mockReturnValue(writeStreamMock);

    const logger = new ServiceLogger(hwType, deviceUUID, alias, false); // Disable coloredOutput

    // Test
    logger.info('Test message');

    expect(writeStreamMock.write).not.toHaveBeenCalledWith(expect.stringContaining('\x1b[32m')); // No green color
    expect(writeStreamMock.write).not.toHaveBeenCalledWith(expect.stringContaining('\x1b[0m')); // No reset color
  });
});
