export class Certificate {
  static valid(keyFile: string, crtFile: string): boolean {
    const fs = require('fs');
    const { X509Certificate, createPrivateKey } = require('crypto');
    try {
      const crtBuffer = fs.readFileSync(crtFile);
      const keyBuffer = fs.readFileSync(keyFile);
      const crt = new X509Certificate(crtBuffer);
      if (new Date(crt.validTo).getTime() < Date.now()) {
        console.error(`[SSL] Certificate has expired: ${crt.validTo}`);
        return false;
      }

      const key = createPrivateKey(keyBuffer);
      if (!crt.checkPrivateKey(key)) {
        console.error(`[SSL] Private key does not match the certificate`);
        return false;
      }

      const tlsError = Certificate.tlsError(keyBuffer, crtBuffer);
      if (tlsError) {
        console.error(`[SSL] ${tlsError}, falling back to the default certificate`);
        return false;
      }
    } catch (e) {
      console.error(`[SSL] Failed to parse certificate or key: ${e}`);
      return false;
    }

    return true;
  }

  /**
   * Loads the key and certificate the same way the HTTPS server does. OpenSSL 3 rejects
   * certificates that parse fine but are too weak (e.g. signed with MD5/SHA-1 → "ca md too weak",
   * RSA key < 2048 bits → "ee key too small"), which would otherwise crash the server at startup.
   * Returns a readable error, or null when the certificate is usable.
   */
  static tlsError(key: Buffer, crt: Buffer): string | null {
    const tls = require('tls');
    try {
      tls.createSecureContext({ key, cert: crt });
      return null;
    } catch (e) {
      const reason: string = e?.reason || e?.message || String(e);
      if (/md too weak/i.test(reason)) {
        return `Certificate is signed with a weak hash algorithm (MD5/SHA-1), use a certificate signed with SHA-256 or stronger (${reason})`;
      }
      if (/key too small/i.test(reason)) {
        return `Certificate key is too small, use an RSA key of at least 2048 bits (${reason})`;
      }
      return `Certificate cannot be used for HTTPS (${reason})`;
    }
  }
}
