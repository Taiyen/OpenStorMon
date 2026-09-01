import { LdapService } from "./ldap.service";

export abstract class LdapUtil {
  private readonly dnEscapeChars = {
    '\u005c': '\\\\', // \
    '\u0022': '\\"', // "
    '\u0023': '\\#', // #
    '\u002b': '\\+', // +
    '\u002c': '\\,', // ,
    '\u003b': '\\;', // ;
    '\u003c': '\\<', // <
    '\u003d': '\\=', // =
    '\u003e': '\\>', // >
  } as const;
  private static readonly filterEscapeChars: Record<string, string> = {
    '\u005c': '\\5c', // \   backslash is already escaped in DN
    '\u0000': '\\00', // NUL
    '\u0028': '\\28', // (
    '\u0029': '\\29', // )
    '\u002a': '\\2a', // *
  } as const;
  /**
   * LdapJS lib requires these DN chars to be escaped like this
   */
  private static readonly dnExtraChars: Record<string, RegExp> = {
    '\\5c\\22': /(?<!\\5c)\\5c"/g,
    '\\5c\\2c': /(?<!\\5c)\\5c,/g,
    '\\5c\\3b': /(?<!\\5c)\\5c;/g,
  } as const;

  /**
   * Escape DN string for use in filter
   * @param dn DN to escape
   * @returns escaped DN string
   */
  static escapeFilter(dn: string) {
    if (!dn) return dn;
    let str = dn;
    for (const unescaped in LdapUtil.filterEscapeChars) {
      const escaped = LdapUtil.filterEscapeChars[unescaped];
      str = str.replaceAll(unescaped, escaped);
    }
    // for (const escaped in LdapUtil.dnExtraChars) {
    //   const unescaped = LdapUtil.dnExtraChars[escaped];
    //   str = str.replaceAll(unescaped, escaped);
    // }
    return str;
  }

  static trimDN(dn: string) {
    let result = "";
    const RDNs = dn.split(/(?<!(?:\\5c|\\)),/);
    for (const rdn of RDNs) {
      const pair = rdn?.split(/(?<!(?:\\5c|\\))=/);
      if (!pair) {
        LdapService.logger.error("Pair missing!", dn);
        continue;
      }
      if (pair.length !== 2)
        LdapService.logger.warn("No pair!", dn, pair);
      result += ',' + pair[0]?.trim() + '=' + pair[1]?.trim();
    }
    return result.substring(1);
  }

  //#region ObjectSID

  // https://github.com/jstewmon/security-identifier

  static sidBufferToString(buf: Buffer): string {
    const revision = buf.readUInt8(0);
    const subAuthCount = buf.readUInt8(1);
    const identifierAuthorityValue = buf.readUIntBE(2, 6);
    const identifierAuthority =
      identifierAuthorityValue < 2 ** 32
        ? identifierAuthorityValue.toString(10)
        : `0x${buf.toString('hex', 2, 8).toUpperCase()}`;
    const subAuthorities: number[] = [];
    for (let i = 0; i < subAuthCount; i++) {
      subAuthorities.push(buf.readUInt32LE(8 + 4 * i));
    }
    return `S-${revision}-${identifierAuthority}-${subAuthorities.join('-')}`;
  }

  static sidStringToBuffer(sid: string): Buffer {
    const [, revision, identifierAuthority, ...subAuthorities] = sid.split('-');
    const buf = Buffer.allocUnsafe(8 + 4 * subAuthorities.length);
    buf.writeUInt8(Number.parseInt(revision, 10), 0);
    buf.writeUInt8(subAuthorities.length, 1);
    buf.writeUIntBE(
      Number.parseInt(
        identifierAuthority,
        identifierAuthority[0] === '0' ? 16 : 10,
      ),
      2,
      6,
    );
    for (let i = 0; i < subAuthorities.length; i++) {
      buf.writeUInt32LE(Number.parseInt(subAuthorities[i], 10), 8 + i * 4);
    }
    return buf;
  }

  //#endregion
}