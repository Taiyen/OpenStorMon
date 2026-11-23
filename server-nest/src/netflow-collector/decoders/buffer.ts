export class DecodeError extends Error { }

// Bounds-checked big-endian reader over [start, end) of a buffer. Every read
// past the end throws DecodeError, so a truncated or malformed datagram is
// rejected as a whole instead of yielding garbage.
export class Reader {
  private pos: number;

  constructor(private readonly buf: Buffer, start = 0, private readonly end = buf.length) {
    if (end > buf.length || start > end) throw new DecodeError(`bad range ${start}-${end} of ${buf.length}`);
    this.pos = start;
  }

  get remaining(): number {
    return this.end - this.pos;
  }

  private take(n: number): number {
    if (n < 0 || this.pos + n > this.end) throw new DecodeError(`truncated: ${n} bytes needed at ${this.pos}, ${this.remaining} left`);
    const at = this.pos;
    this.pos += n;
    return at;
  }

  u8(): number { return this.buf.readUInt8(this.take(1)); }
  u16(): number { return this.buf.readUInt16BE(this.take(2)); }
  u32(): number { return this.buf.readUInt32BE(this.take(4)); }

  bytes(n: number): Buffer {
    const at = this.take(n);
    return this.buf.subarray(at, at + n);
  }

  skip(n: number): void {
    this.take(n);
  }

  // Reader over the next n bytes; this reader moves past them.
  sub(n: number): Reader {
    const at = this.take(n);
    return new Reader(this.buf, at, at + n);
  }
}

// Unsigned big-endian integer of 1-8 bytes. Values above 2^53 lose
// precision, irrelevant for byte/packet counters.
export function uint(b: Buffer | undefined): number | null {
  if (!b || b.length === 0 || b.length > 8) return null;
  let v = 0;
  for (const byte of b) v = v * 256 + byte;
  return v;
}

export function ipv4(b: Buffer): string {
  return `${b[0]}.${b[1]}.${b[2]}.${b[3]}`;
}

// RFC 5952 text form: lowercase, no leading zeros, longest run (>= 2) of zero
// groups collapsed to "::".
export function ipv6(b: Buffer): string {
  const groups: number[] = [];
  for (let i = 0; i < 16; i += 2) groups.push(b.readUInt16BE(i));

  let bestStart = -1, bestLen = 0;
  for (let i = 0; i < 8;) {
    if (groups[i] !== 0) { i++; continue; }
    let j = i;
    while (j < 8 && groups[j] === 0) j++;
    if (j - i > bestLen) { bestStart = i; bestLen = j - i; }
    i = j;
  }

  const hex = groups.map(g => g.toString(16));
  if (bestLen < 2) return hex.join(':');
  return `${hex.slice(0, bestStart).join(':')}::${hex.slice(bestStart + bestLen).join(':')}`;
}
