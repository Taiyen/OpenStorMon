import * as fs from 'fs';
import * as path from 'path';

export class LogWriter {
  private outStream: fs.WriteStream | null = null;
  private errStream: fs.WriteStream | null = null;

  constructor(
    private readonly outFile: string,
    private readonly errFile: string,
    private readonly timestamp = true,
    private readonly forwardOut?: NodeJS.WriteStream,
    private readonly forwardErr?: NodeJS.WriteStream,
    private readonly forwardPrefix = '',
  ) {}

  open(): void {
    fs.mkdirSync(path.dirname(this.outFile), { recursive: true });
    fs.mkdirSync(path.dirname(this.errFile), { recursive: true });
    this.outStream = fs.createWriteStream(this.outFile, { flags: 'a' });
    this.errStream = fs.createWriteStream(this.errFile, { flags: 'a' });
  }

  close(): void {
    this.outStream?.end();
    this.errStream?.end();
    this.outStream = null;
    this.errStream = null;
  }

  write(chunk: Buffer | string, isError = false): void {
    const stream = isError ? this.errStream : this.outStream;
    const fwdStream = isError ? this.forwardErr : this.forwardOut;
    const prefix = this.timestamp ? new Date().toISOString().replace('T', ' ').slice(0, 19) + ' ' : '';
    for (const line of chunk.toString().split('\n')) {
      if (line.trim()) {
        stream?.write(`${prefix}${line}\n`);
        fwdStream?.write(`${this.forwardPrefix}${line}\n`);
      }
    }
  }
}
