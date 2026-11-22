import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// Kept free of Nest imports: the process manager loads this file too.

export const NG_DEFAULT_HTTPS_PORT = 8443;

/** The certificate NG serves, published for the XBot agent, which trusts exactly that one. Never the key. */
export const NG_HTTPS_CERT_FILE = path.join(os.homedir(), '.xormon', 'ng-https.crt');

export function ngHttpsPort(appPort: unknown): number {
  return Number(appPort ?? '') || NG_DEFAULT_HTTPS_PORT;
}

type Pem = string | Buffer | Array<string | Buffer> | undefined;

const CERTIFICATE_BLOCK = /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;

export function certificateBlocks(pem: Pem): string[] {
  const blocks: string[] = [];
  for (const part of Array.isArray(pem) ? pem : [pem]) {
    if (part !== undefined && part !== null) {
      blocks.push(...(String(part).match(CERTIFICATE_BLOCK) ?? []));
    }
  }
  return blocks;
}

/** Never throws: NG must start even when the certificate cannot be published. */
export function publishNgHttpsCertificate(
  cert: Pem,
  file: string = NG_HTTPS_CERT_FILE,
  warn: (message: string) => void = (message) => console.warn(message),
): boolean {
  let temp: string | null = null;
  try {
    // only certificate blocks, so a key kept in the same PEM never gets written
    const blocks = certificateBlocks(cert);
    if (blocks.length === 0) {
      warn(`[SSL] NG serves no PEM certificate, so none was published to ${file} for the XBot chat`);
      return false;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // write beside the target and rename, so the agent never reads half a file
    temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, `${blocks.join('\n')}\n`, { mode: 0o644 });
    fs.chmodSync(temp, 0o644); // the umask may have narrowed the mode above
    fs.renameSync(temp, file);
    return true;
  } catch (err) {
    if (temp) {
      try {
        fs.unlinkSync(temp);
      } catch {
        /* nothing left behind */
      }
    }
    const reason = err instanceof Error ? err.message : String(err);
    warn(`[SSL] Could not publish NG's certificate to ${file} for the XBot chat: ${reason}`);
    return false;
  }
}
