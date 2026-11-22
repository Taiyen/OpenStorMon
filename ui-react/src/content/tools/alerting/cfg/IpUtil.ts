import { CustomIp } from "@const/alerting.constants";

export class IpUtil {

  /** Upper bound of addresses produced by a single {@link IpUtil.expandRanges} call */
  static readonly MAX_RANGE_SIZE = 1024;

  private static readonly IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

  /**
   * Converts IPv4 address into its numeric representation
   * @param address e.g. 10.0.0.10
   * @returns number or null when address is not a valid IPv4 address
   */
  static ipToNumber(address: string): number {
    const match = IpUtil.IPV4_PATTERN.exec(address?.trim() ?? '');
    if (!match) {
      return null;
    }
    let result = 0;
    for (let i = 1; i <= 4; i++) {
      const octet = Number(match[i]);
      if (octet > 255) {
        return null;
      }
      result = result * 256 + octet;
    }
    return result;
  }

  static numberToIp(address: number): string {
    return [address >>> 24, (address >>> 16) & 255, (address >>> 8) & 255, address & 255].join('.');
  }

  static isIpV4(address: string): boolean {
    return IpUtil.ipToNumber(address) != null;
  }

  /**
   * Expands IP address ranges into a list of addresses.
   * Accepts single addresses (10.0.0.10), last octet ranges (10.0.0.10-15),
   * full ranges (10.0.0.250-10.0.1.5) and any comma or whitespace separated combination of those.
   * @param input one or more addresses/ranges
   * @returns unique addresses in the order they were entered
   * @throws Error with a message for the user when the input cannot be expanded
   */
  static expandRanges(input: string): string[] {
    const parts = (input ?? '').split(/[,;\s]+/).filter(part => part);
    if (!parts.length) {
      throw new Error('Enter an IP address or a range');
    }
    const addresses: string[] = [];
    for (const part of parts) {
      addresses.push(...IpUtil.expandRange(part));
      if (addresses.length > IpUtil.MAX_RANGE_SIZE) {
        throw new Error(`Cannot generate more than ${IpUtil.MAX_RANGE_SIZE} IP addresses at once`);
      }
    }
    return [...new Set(addresses)];
  }

  private static expandRange(range: string): string[] {
    const [from, to, ...rest] = range.split('-').map(part => part.trim());
    if (rest.length) {
      throw new Error(`Invalid range: ${range}`);
    }
    const start = IpUtil.ipToNumber(from);
    if (start == null) {
      throw new Error(`Invalid IP address: ${from}`);
    }
    if (to == null) {
      return [from];
    }
    // 10.0.0.10-15 - the range end holds the last octet only
    const end = IpUtil.ipToNumber(to.includes('.') ? to : from.replace(/\d+$/, to));
    if (end == null) {
      throw new Error(`Invalid range end: ${range}`);
    }
    if (end < start) {
      throw new Error(`Range end is lower than its start: ${range}`);
    }
    if (end - start >= IpUtil.MAX_RANGE_SIZE) {
      throw new Error(`Cannot generate more than ${IpUtil.MAX_RANGE_SIZE} IP addresses at once`);
    }
    const addresses: string[] = [];
    for (let address = start; address <= end; address++) {
      addresses.push(IpUtil.numberToIp(address));
    }
    return addresses;
  }


  /**
   * Pairs addresses with generated names, e.g. ip-camera-01/10.0.0.10, ip-camera-02/10.0.0.11, ...
   * @param addresses IP addresses to name
   * @param namePrefix name part before the index, no index is appended when empty
   * @param startIndex index of the first address
   * @param digits index is left padded with zeros up to this length
   */
  static generateCustomIps(addresses: string[], namePrefix: string, startIndex = 1, digits = 1): CustomIp[] {
    const prefix = namePrefix?.trim() ?? '';
    return addresses.map((ip, i) => ({
      name: prefix
        ? `${prefix}${String(startIndex + i).padStart(Math.max(digits, 1), '0')}`
        : String(startIndex + i).padStart(Math.max(digits, 1), '0'),
      ip
    }));
  }
}
