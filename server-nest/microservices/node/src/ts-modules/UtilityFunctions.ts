import { createHash } from '@xormon/util/crypto';
import net from 'net';
import { request as httpsRequest } from 'https';
import { request as httpRequest } from 'http';
import { RequestBuilder, RequestMethod, RequestOptions } from "@xormon/request/request.builder";
import { PROTO } from "@dto/hostcfgs/hostcfgData.types";

export class UtilityFunctions {

  /**
   * Calculates the port number with a prefix if available.
   *
   * @param {number} defaultPort - The default port number.
   * @returns {number} - The calculated port with prefix or the default port.
   */
  public static checkPrefixPort(defaultPort: number): number {
    const prefixPort = process.env.MS_PORT_PREFIX ? parseInt(process.env.MS_PORT_PREFIX, 10) : undefined;
    /**
   * If `prefixPort` is defined, multiplies it by 1000 and adds the last three digits of `defaultPort`.
   * If `prefixPort` is not defined, returns `defaultPort`.
   */
    return prefixPort !== undefined
      ? (prefixPort * 1000) + (defaultPort % 1000)
      : defaultPort;
  }

  /**
   * Generates a hash key for a given input string.
   * Uses MD5 hashing algorithm and returns the first N characters of the hexadecimal hash.
   * @param {string} input - The input string to hash.
   * @param {number} endChars - The number representing end of substring. If set negative number will affect return value.
   * @returns {string} - The first N characters of the generated hash. If endChars is negative return whole hash.
   */
  public static createHashKey(input: string, endChars: number = 10): string {
    const hash = createHash('md5').update(input).digest('hex');
    return endChars <= 0 ? hash : hash.substring(0, endChars);
  }

  /**
  * Generates a hash key for a given input string.
  * Uses MD5 hashing algorithm and returns the whole hhexadecimalex hash.
  * @param {string} input - The input string to hash.
  * @returns {string} - The the whole generated hash.
  */
  public static createHashKeyLong(input: string): string {
    return this.createHashKey(input, -1);
  }

  /**
   * Formats a number based on the specified type.
   * - If the type is an integer (int, int2, int4, int8), it returns the number without decimal places.
   * - If the type is a float (float, float4, float8), it returns the number with up to four decimal places.
   * Unsupported types return an empty string.
   * @param {string} type - The data type for formatting ('int', 'float', etc.).
   * @param {number | string} value - The value to format.
   * @returns {string} - The formatted number as a string or an empty string for unsupported types.
   */
  public static formatNumberByType(type: string, value: number | string): string {
    // Check if value is defined, a valid number, and the type is specified
    if (value === undefined || value === '' || isNaN(Number(value)) || !type) {
      return '';
    }

    // Convert value to a number if provided as a string
    const numValue = typeof value === 'string' ? parseFloat(value) : value;

    switch (type) {
      case "int":
      case "int2":
      case "int4":
      case "int8":
        return numValue.toFixed(0); // Format as an integer
      case "float":
      case "float4":
      case "float8":
        return numValue.toFixed(4); // Format with four decimal places
      default:
        // Unsupported types
        return '';
    }
  }

  /**
 * Formats a number based on the specified type and returns it as a number.
 * - If the type is an integer (int, int2, int4, int8), it rounds the number to an integer.
 * - If the type is a float (float, float4, float8), it rounds to up to four decimal places.
 * Unsupported types return `NaN`.
 * @param {string} type - The data type for formatting ('int', 'float', etc.).
 * @param {number | string} value - The value to format.
 * @returns {number} - The formatted number or NaN for unsupported types.
 */
  public static formatNumberByTypeAsNumber(type: string, value: number | string): number {
    // Check if value is defined, a valid number, and the type is specified
    if (value === undefined || value === '' || isNaN(Number(value)) || !type) {
      return NaN;
    }

    // Convert value to a number if provided as a string
    const numValue = typeof value === 'string' ? parseFloat(value) : value;

    switch (type) {
      case "int":
      case "int2":
      case "int4":
      case "int8":
        return Math.round(numValue); // Return as an integer
      case "float":
      case "float4":
      case "float8":
        return parseFloat(numValue.toFixed(4)); // Return rounded to four decimal places
      default:
        // Unsupported types
        return NaN;
    }
  }


  /**
   * Formats a WWN (World Wide Name) string by removing colons, spaces, and converting to uppercase.
   * @param {string | undefined} wwn - The WWN string to format.
   * @returns {string} - The formatted WWN string or an empty string if the input is undefined.
   */
  public static formatWWN(wwn: string | undefined): string {
    if (!wwn) {
      return '';
    }

    // Remove colons and spaces, then convert to uppercase
    return wwn.replace(/[:\s]/g, '').toUpperCase();
  }

  /**
   * Check if WWN is valid (not null/empty/all-zeros)
   * @param {string | null | undefined} wwn - The WWN string to validate
   * @returns {boolean} - True if WWN is valid, false otherwise
   */
  public static isValidWWN(wwn: string | null | undefined): boolean {
    if (!wwn) {
      return false;
    }
    // Reject null WWNs (all zeros) - indicates port not connected or drive issue
    const normalized = wwn.replace(/[:\s]/g, '').toUpperCase();
    return normalized !== '' && normalized !== '0000000000000000';
  }

  /**
   * MAC address regex mirrored from server-side ConfigurationService.isMAC.
   * Accepts colon-separated (aa:bb:cc:dd:ee:ff), dash-separated (aa-bb-cc-dd-ee-ff)
   * and Cisco dotted (aabb.ccdd.eeff) notations. Keep in sync with the server.
   */
  private static readonly MAC_REGEX = /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$|^[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}$/;

  /**
   * Check whether the value is a valid IPv4 or IPv6 address.
   * Delegates to Node's net.isIP which is what server-side saveItemProperties uses.
   * @param {string | null | undefined} value - The IP string to validate
   * @returns {boolean} - True for valid IPv4/IPv6, false otherwise
   */
  public static isValidIP(value: string | null | undefined): boolean {
    if (!value || typeof value !== 'string') {
      return false;
    }
    return net.isIP(value.trim()) !== 0;
  }

  /**
   * Check whether the value is a valid MAC address (Postgres macaddr-compatible).
   * @param {string | null | undefined} value - The MAC string to validate
   * @returns {boolean} - True for valid MAC, false otherwise
   */
  public static isValidMAC(value: string | null | undefined): boolean {
    if (!value || typeof value !== 'string') {
      return false;
    }
    return this.MAC_REGEX.test(value.trim());
  }

  /**
   * Return a lowercased, trimmed MAC string, or null when input is invalid.
   * Useful before sending to Postgres macaddr columns (case-insensitive but
   * uniform output helps deduplication on the application side).
   * @param {string | null | undefined} value - The MAC string to normalize
   * @returns {string | null} - Normalized MAC or null
   */
  public static normalizeMAC(value: string | null | undefined): string | null {
    if (!this.isValidMAC(value)) {
      return null;
    }
    return value!.trim().toLowerCase();
  }

  /**
   * Return a trimmed IP string, or null when input is not a valid IPv4/IPv6.
   * @param {string | null | undefined} value - The IP string to normalize
   * @returns {string | null} - Normalized IP or null
   */
  public static normalizeIP(value: string | null | undefined): string | null {
    if (!this.isValidIP(value)) {
      return null;
    }
    return value!.trim();
  }

  /**
   * Pick valid IPs from an arbitrary list, skipping invalid/null/duplicate
   * entries. Order is preserved; the first occurrence wins.
   * @param {Array<string | null | undefined>} values - Source list
   * @returns {string[]} - Deduplicated list of valid IPs
   */
  public static collectValidIPs(values: Array<string | null | undefined>): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const v of values) {
      const ip = this.normalizeIP(v);
      if (ip && !seen.has(ip)) {
        seen.add(ip);
        result.push(ip);
      }
    }
    return result;
  }

  public static isSuccessStatusCode(statusCode: number): boolean {
    return statusCode >= 200 && statusCode < 300;
  }

  public static async makeRequestWithRedirects(protocol, port, method, url, options, data?): Promise<any> {
    const locations = [];
    while (true) {
      const ret = await UtilityFunctions.makeRequest(protocol, port, method, url, options, data);
      if (ret.status >= 300 && ret.status < 400) {
        const { location } = ret.headers;
        if (locations.includes(location)) {
          throw new Error(`Cyclic redirect: ${[...locations, location].join(" -> ")}`);
        }
        if (locations.length > 10) {
          throw new Error(`Too many redirects: ${[...locations, location].join(" -> ")}`);
        }
        locations.push(location);
        const proto = location.match(/(?<protocol>http|https):\/\/.+/)?.groups?.protocol;
        protocol = proto ?? protocol;
        url = proto ? location : {...url, path: location};
        continue;
      }
      return ret;
    }
  }

  public static async makeRequest(protocol, port, method, url, options, data?): Promise<any> {
    const opts: RequestOptions = {
      protocol: (protocol === "http") ? PROTO.HTTP : PROTO.HTTPS,
      url,
      method,
      headers: {
        Accept: "*/*",
      },
    };
    for (const o in options) {
      if (typeof options[o] === 'object') {
        Object.assign(opts[o], options[o]);
      } else {
        opts[o] = options[o];
      }
    }
    if (data !== undefined) {
      if (opts["Content-Type"] === undefined) {
        data = JSON.stringify(data);
        Object.assign(
          opts.headers,
          {
            'Content-Type': 'application/json',
          }
        );
      }
      Object.assign(
        opts.headers,
        {
          'Content-Length': Buffer.byteLength(data),
        }
      );
      opts.body = data;
    }
    if (typeof url === 'object') {
      opts.url = protocol + "://" + url.host + ":" + port + url.path;
    } else {
      // TODO AI slop, verify if correct
      try {
        const parsedUrl = new URL(url);
        parsedUrl.port = port;
        opts.url = parsedUrl.toString();
      } catch (error) {
        opts.url = `${url}:${port}`;
      }
    }
    const res = await RequestBuilder.simpleRequest(
      opts,
      true,
      undefined,
      undefined,
      0
    );

    return {
      data: res.body,
      headers: res.headers,
      status: res.statusCode,
    };

  }

  // ============= FORMAT DETECTION UTILITIES =============

  /**
   * Supported data formats
   */
  public static readonly DataFormat = {
    XML: 'xml' as const,
    JSON: 'json' as const,
    UNKNOWN: 'unknown' as const
  } as const;

  /**
   * Detect data format from raw string input
   */
  public static detectFormat(data: string | Buffer): string {
    const rawData = Buffer.isBuffer(data) ? data.toString('utf8') : data;
    const trimmedData = rawData.trim();

    // Check for empty data
    if (!trimmedData) {
      return this.DataFormat.UNKNOWN;
    }

    // Check if it's valid JSON first
    if (this.isValidJSON(trimmedData)) {
      return this.DataFormat.JSON;
    }

    // Check if it looks like XML
    if (this.looksLikeXML(trimmedData)) {
      return this.DataFormat.XML;
    }

    return this.DataFormat.UNKNOWN;
  }

  /**
   * Check if data looks like XML based on simple patterns
   */
  private static looksLikeXML(data: string): boolean {
    // XML declaration
    if (/^\s*<\?xml/i.test(data)) {
      return true;
    }

    // Basic XML tag structure (support namespace prefixes)
    if (/^\s*<[\w:]+[^>]*>/.test(data) && data.includes('</')) {
      return true;
    }

    // Self-closing XML tags (support namespace prefixes)
    if (/^\s*<[\w:]+[^>]*\/>/.test(data)) {
      return true;
    }

    return false;
  }

  /**
   * Check if data is valid JSON structure
   */
  public static isValidJSON(data: string): boolean {
    try {
      JSON.parse(data);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Check if data looks like XML (public method)
   */
  public static isValidXML(data: string): boolean {
    return this.looksLikeXML(data);
  }

  /**
   * Extract content type from HTTP headers or similar
   */
  public static detectFromContentType(contentType: string): string {
    const normalizedType = contentType.toLowerCase();

    if (normalizedType.includes('xml')) {
      return this.DataFormat.XML;
    }

    if (normalizedType.includes('json')) {
      return this.DataFormat.JSON;
    }

    return this.DataFormat.UNKNOWN;
  }

  /**
   * Format tape library type to display name
   * Converts lowercase library type (e.g., 'ibmts4300') to formatted name (e.g., 'IBM TS4300')
   * @param {string} libraryType - The library type string to format
   * @returns {string} - The formatted library type name
   */
  public static formatLibraryTypeName(libraryType: string): string {
    if (!libraryType) {
      return '';
    }

    // Map library types to their display names
    const libraryTypeNames: Record<string, string> = {
      'ibmts4300': 'IBM TS4300',
      'ibmts4500': 'IBM TS4500',
      'quantumscalar': 'Quantum Scalar'
    };

    // Return mapped name or fallback to uppercase
    return libraryTypeNames[libraryType.toLowerCase()] || libraryType.toUpperCase();
  }
}
