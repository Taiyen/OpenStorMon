import { LdapService } from './ldap.service';

export abstract class LdapUtil {
  /** RFC 4514: characters that need a backslash in an RDN value. */
  private static readonly dnEscapeChars: Record<string, string> = {
    '\u005c': '\\\\', // \
    '\u0022': '\\"', // "
    '\u0023': '\\#', // #
    '\u002b': '\\+', // +
    '\u002c': '\\,', // ,
    '\u003b': '\\;', // ;
    '\u003c': '\\<', // <
    '\u003d': '\\=', // =
    '\u003e': '\\>', // >
    '\u0000': '\\00', // NUL
  } as const;
  /** RFC 4515: characters that need hex escaping in a filter value. */
  private static readonly filterEscapeChars: Record<string, string> = {
    '\u005c': '\\5c', // \   backslash is already escaped in DN
    '\u0000': '\\00', // NUL
    '\u0028': '\\28', // (
    '\u0029': '\\29', // )
    '\u002a': '\\2a', // *
  } as const;

  private static replaceChars(str: string, chars: Record<string, string>) {
    for (const unescaped in chars) {
      str = str.replaceAll(unescaped, chars[unescaped]);
    }
    return str;
  }

  /**
   * Escape a raw value for use as an RDN value (RFC 4514), e.g. the login in `cn=<login>,<base>`.
   * Config fields are entered already escaped (see the form note) and must not go through this.
   * @param value raw attribute value
   * @returns escaped RDN value
   */
  static escapeDN(value: string) {
    if (!value) return value;
    // leading and trailing spaces are significant only when escaped
    return LdapUtil.replaceChars(value, LdapUtil.dnEscapeChars).replace(/^ /, '\\ ').replace(/ $/, '\\ ');
  }

  /**
   * Escape a value for use in a search filter (RFC 4515). A DN-escaped value stays valid, its backslashes become `\5c`.
   * @param value raw or DN-escaped value
   * @returns filter-escaped value
   */
  static escapeFilter(value: string) {
    if (!value) return value;
    return LdapUtil.replaceChars(value, LdapUtil.filterEscapeChars);
  }

  /** Normalizes a DN for comparison: whitespace around RDN parts is dropped, escaped separators are kept. */
  static trimDN(dn: string) {
    return dn.split(/(?<!(?:\\5c|\\)),/).map(rdn => {
      const pair = rdn.split(/(?<!(?:\\5c|\\))=/);
      if (pair.length !== 2) LdapService.logger.warn('No pair!', dn, pair);
      return pair.map(part => part.trim()).join('=');
    }).join(',');
  }

  /** Binary objectSid to its `S-1-5-...` string form, after https://github.com/jstewmon/security-identifier */
  static sidBufferToString(buf: Buffer): string {
    const revision = buf.readUInt8(0);
    const subAuthCount = buf.readUInt8(1);
    const authorityValue = buf.readUIntBE(2, 6);
    const authority = authorityValue < 2 ** 32 ? authorityValue.toString(10) : `0x${buf.toString('hex', 2, 8).toUpperCase()}`;
    const subAuthorities = Array.from({ length: subAuthCount }, (_, i) => buf.readUInt32LE(8 + 4 * i));
    return `S-${revision}-${authority}-${subAuthorities.join('-')}`;
  }
}
