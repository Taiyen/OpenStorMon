import { getCACertificates } from 'node:tls';

/**
 * CA certificates trusted by the process: Node's bundled roots, the OS trust store
 * and `NODE_EXTRA_CA_CERTS`.
 *
 * Needed because passing `ca` to a TLS connection replaces the default store, which would
 * otherwise drop enterprise CAs installed only in the OS (typical for internal LDAPS/OIDC servers).
 */
export function trustedCACertificates(): string[] {
  const certs = new Set<string>();
  for (const type of ['default', 'system', 'extra'] as const) {
    try {
      getCACertificates(type).forEach(cert => certs.add(cert));
    } catch {
      // 'system' can be unavailable on some platforms
    }
  }
  return [...certs];
}
