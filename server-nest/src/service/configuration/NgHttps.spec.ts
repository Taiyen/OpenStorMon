import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { NG_HTTPS_CERT_FILE, ngHttpsPort, publishNgHttpsCertificate } from './NgHttps';

const CERT = '-----BEGIN CERTIFICATE-----\nMIIBleaf\n-----END CERTIFICATE-----';
const CHAIN = '-----BEGIN CERTIFICATE-----\nMIIBissuer\n-----END CERTIFICATE-----';
const KEY = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----';

describe('NG publishing its HTTPS certificate for the XBot agent', () => {
  let dir: string;
  let file: string;
  let warned: string[];
  const warn = (message: string) => warned.push(message);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ng-https-'));
    file = path.join(dir, 'ng-https.crt');
    warned = [];
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('writes the certificates as served, in order, and never the key beside them', () => {
    expect(publishNgHttpsCertificate(Buffer.from(`${KEY}\n${CERT}\n${CHAIN}\n`), file, warn)).toBe(true);

    const written = fs.readFileSync(file, 'utf8');
    expect(written).toBe(`${CERT}\n${CHAIN}\n`);
    expect(written).not.toContain('PRIVATE KEY');
    expect(warned).toEqual([]);
  });

  it('takes the certificate as a string or a list as well', () => {
    expect(publishNgHttpsCertificate(CERT, file, warn)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe(`${CERT}\n`);

    expect(publishNgHttpsCertificate([Buffer.from(CERT), CHAIN], file, warn)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe(`${CERT}\n${CHAIN}\n`);
  });

  it('replaces the file in one step and leaves nothing beside it', () => {
    fs.writeFileSync(file, 'an older certificate');
    const before = fs.statSync(file).ino;

    expect(publishNgHttpsCertificate(CERT, file, warn)).toBe(true);

    // a new inode means it was renamed into place, never rewritten where a reader could see half of it
    expect(fs.statSync(file).ino).not.toBe(before);
    expect(fs.readdirSync(dir)).toEqual(['ng-https.crt']);
  });

  it('makes the file readable to all whatever the umask', () => {
    const umask = process.umask(0o077);
    try {
      publishNgHttpsCertificate(CERT, file, warn);
    } finally {
      process.umask(umask);
    }

    expect(fs.statSync(file).mode & 0o777).toBe(0o644);
  });

  it('creates the folder it goes to', () => {
    const nested = path.join(dir, 'home', '.xormon', 'ng-https.crt');

    expect(publishNgHttpsCertificate(CERT, nested, warn)).toBe(true);
    expect(fs.readFileSync(nested, 'utf8')).toBe(`${CERT}\n`);
  });

  it('only warns when there is no certificate to publish, and names no key', () => {
    expect(publishNgHttpsCertificate(KEY, file, warn)).toBe(false);
    expect(publishNgHttpsCertificate(undefined, file, warn)).toBe(false);

    expect(fs.existsSync(file)).toBe(false);
    expect(warned).toHaveLength(2);
    expect(warned.join('\n')).not.toContain('MIIE');
  });

  it('only warns when the file cannot be written, and leaves no temporary file', () => {
    const blocked = path.join(dir, 'blocked');
    fs.writeFileSync(blocked, '');
    expect(() => publishNgHttpsCertificate(CERT, path.join(blocked, 'ng-https.crt'), warn)).not.toThrow();

    const inTheWay = path.join(dir, 'in-the-way');
    fs.mkdirSync(path.join(inTheWay, 'occupied'), { recursive: true });
    expect(publishNgHttpsCertificate(CERT, inTheWay, warn)).toBe(false);

    expect(warned).toHaveLength(2);
    expect(warned.every((line) => line.startsWith("[SSL] Could not publish NG's certificate"))).toBe(true);
    expect(fs.readdirSync(dir).sort()).toEqual(['blocked', 'in-the-way']);
  });

  it('warns on the console by default', () => {
    const spy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(publishNgHttpsCertificate(KEY, file)).toBe(false);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('lives in the manager\'s folder, where the agent is told to look', () => {
    expect(NG_HTTPS_CERT_FILE).toBe(path.join(os.homedir(), '.xormon', 'ng-https.crt'));
  });

  it.each([
    ['3001', 3001],
    [443, 443],
    [undefined, 8443],
    ['', 8443],
    ['https', 8443],
  ])('reads APP_PORT %p as port %p, as main.ts does', (appPort, port) => {
    expect(ngHttpsPort(appPort)).toBe(port);
  });
});
