/**
 * Normalize Morpheus ISO-8601 timestamps to the XORMON display standard:
 * YYYY-MM-DD HH:mm:ss (UTC, matching Morpheus API timezone).
 */
export class MorpheusDateHelper {
  static format(value: string | undefined | null): string {
    if (value == null) {
      return '';
    }
    const trimmed = String(value).trim();
    if (!trimmed) {
      return '';
    }
    const parsed = Date.parse(trimmed);
    if (Number.isNaN(parsed)) {
      return trimmed;
    }
    const d = new Date(parsed);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} `
      + `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  }
}
