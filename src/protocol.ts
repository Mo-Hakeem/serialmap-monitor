export type FramingMode = 'none' | 'newline' | 'timeout' | 'slip' | 'cobs' | 'stx_etx' | 'modbus_rtu';

export interface FramedPacket {
  data: Uint8Array;
  timestamp: number;
  crcOk?: boolean;
  crcExpected?: number;
  crcActual?: number;
}

export interface AnsiRun {
  text: string;
  fg?: string;
  bold?: boolean;
}

const CTRL_NAMES: Record<number, string> = {
  0x00: '<NUL>', 0x01: '<SOH>', 0x02: '<STX>', 0x03: '<ETX>', 0x04: '<EOT>',
  0x05: '<ENQ>', 0x06: '<ACK>', 0x07: '<BEL>', 0x08: '<BS>',  0x09: '<TAB>',
  0x0a: '<LF>',  0x0b: '<VT>',  0x0c: '<FF>',  0x0d: '<CR>',  0x0e: '<SO>',
  0x0f: '<SI>',  0x10: '<DLE>', 0x11: '<DC1>', 0x12: '<DC2>', 0x13: '<DC3>',
  0x14: '<DC4>', 0x15: '<NAK>', 0x16: '<SYN>', 0x17: '<ETB>', 0x18: '<CAN>',
  0x19: '<EM>',  0x1a: '<SUB>', 0x1b: '<ESC>', 0x1c: '<FS>',  0x1d: '<GS>',
  0x1e: '<RS>',  0x1f: '<US>',  0x7f: '<DEL>',
};

export function visualizeControlChars(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (CTRL_NAMES[code]) {
      out += CTRL_NAMES[code];
      if (code === 0x0a) out += '\n';
    } else {
      out += text[i];
    }
  }
  return out;
}

export function unescapeTextInput(text: string): string {
  return text.replace(/\\(x[0-9a-fA-F]{2}|n|r|t|0|\\)/g, (_m, seq: string) => {
    if (seq === 'n') return '\n';
    if (seq === 'r') return '\r';
    if (seq === 't') return '\t';
    if (seq === '0') return '\0';
    if (seq === '\\') return '\\';
    if (seq.startsWith('x')) return String.fromCharCode(parseInt(seq.slice(1), 16));
    return _m;
  });
}

const ANSI_FG: Record<number, string> = {
  30: '#4e545c', 31: '#f14c4c', 32: '#23d18b', 33: '#f5f543',
  34: '#3b8eea', 35: '#d670d6', 36: '#29b8db', 37: '#e5e5e5',
  90: '#767676', 91: '#ff6b6b', 92: '#4ec9b0', 93: '#ffd166',
  94: '#6cb6ff', 95: '#e699e6', 96: '#66d9ef', 97: '#ffffff',
};

export function parseHexInput(text: string): Uint8Array {
  const cleaned = text.replace(/0x/gi, '').replace(/[^0-9a-fA-F\s,;:-]/g, ' ').trim();
  if (!cleaned) return new Uint8Array(0);
  const tokens = cleaned.split(/[\s,;:-]+/).filter(Boolean);
  const bytes: number[] = [];
  for (const tok of tokens) {
    if (tok.length <= 2) {
      const v = parseInt(tok, 16);
      if (!Number.isNaN(v)) bytes.push(v & 0xff);
    } else {
      for (let i = 0; i < tok.length; i += 2) {
        const sub = tok.slice(i, i + 2);
        const v = parseInt(sub, 16);
        if (!Number.isNaN(v)) bytes.push(v & 0xff);
      }
    }
  }
  return new Uint8Array(bytes);
}

export function formatHexDump(buf: Uint8Array, baseOffset = 0): string {
  if (!buf.length) return '';
  const lines: string[] = [];
  for (let i = 0; i < buf.length; i += 16) {
    const off = (baseOffset + i).toString(16).padStart(6, '0').toUpperCase();
    const slice = buf.subarray(i, Math.min(i + 16, buf.length));
    const hexParts: string[] = [];
    let ascii = '';
    for (let j = 0; j < 16; j++) {
      if (j < slice.length) {
        const b = slice[j];
        hexParts.push(b.toString(16).padStart(2, '0').toUpperCase());
        ascii += (b >= 0x20 && b <= 0x7e) ? String.fromCharCode(b) : '.';
      } else {
        hexParts.push('  ');
      }
      if (j === 7) hexParts.push('');
    }
    lines.push(`${off}  ${hexParts.join(' ')}  |${ascii}|`);
  }
  return lines.join('\n');
}

export function parseAnsiRuns(text: string): AnsiRun[] {
  const runs: AnsiRun[] = [];
  const re = /\x1b\[([0-9;]*)m/g;
  let last = 0;
  let fg: string | undefined;
  let bold = false;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) {
      runs.push({ text: text.slice(last, m.index), fg, bold });
    }
    const codes = m[1] ? m[1].split(';').map((s) => parseInt(s, 10)) : [0];
    for (const c of codes) {
      if (c === 0) { fg = undefined; bold = false; }
      else if (c === 1) { bold = true; }
      else if (c === 22) { bold = false; }
      else if (c === 39) { fg = undefined; }
      else if (ANSI_FG[c]) { fg = ANSI_FG[c]; }
    }
    last = re.lastIndex;
  }
  if (last < text.length) {
    runs.push({ text: text.slice(last), fg, bold });
  }
  return runs;
}

export function parseTelemetryLine(line: string): Record<string, number> {
  const clean = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
  const out: Record<string, number> = {};
  if (!clean) return out;

  // Teleplot format: >name:value
  if (clean.startsWith('>')) {
    for (const part of clean.split(/[,;\s]+/)) {
      const m = /^>([A-Za-z_][\w.-]*):([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)$/.exec(part.trim());
      if (m) out[m[1]] = Number(m[2]);
    }
    if (Object.keys(out).length) return out;
  }

  // key=value or key:value pairs
  let foundKv = false;
  for (const m of clean.matchAll(/([A-Za-z_][\w.-]*)\s*[:=]\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/g)) {
    const val = Number(m[2]);
    if (Number.isFinite(val)) {
      out[m[1]] = val;
      foundKv = true;
    }
  }
  if (foundKv) return out;

  // Plain CSV numeric line: e.g. "12.5, 34.1, -0.5"
  const parts = clean.split(/[\s,;]+/).filter(Boolean);
  if (parts.length > 0 && parts.every((p) => /^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(p))) {
    parts.forEach((p, idx) => {
      out[`ch${idx}`] = Number(p);
    });
  }
  return out;
}

export function modbusCrc16(buf: Uint8Array): number {
  let crc = 0xffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let b = 0; b < 8; b++) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0xa001) : (crc >>> 1);
    }
  }
  return crc & 0xffff;
}

export function decodeSlip(frame: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < frame.length; i++) {
    const b = frame[i];
    if (b === 0xdb && i + 1 < frame.length) {
      const nxt = frame[++i];
      if (nxt === 0xdc) out.push(0xc0);
      else if (nxt === 0xdd) out.push(0xdb);
      else out.push(nxt);
    } else if (b !== 0xc0) {
      out.push(b);
    }
  }
  return new Uint8Array(out);
}

export function decodeCobs(frame: Uint8Array): Uint8Array | null {
  if (!frame.length) return new Uint8Array(0);
  const out: number[] = [];
  let idx = 0;
  while (idx < frame.length) {
    const code = frame[idx++];
    if (code === 0) return null;
    for (let i = 1; i < code; i++) {
      if (idx >= frame.length) return null;
      out.push(frame[idx++]);
    }
    if (code < 0xff && idx < frame.length) {
      out.push(0);
    }
  }
  return new Uint8Array(out);
}

export class PacketFramer {
  private buf: number[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inStx = false;

  constructor(
    public mode: FramingMode = 'newline',
    public timeoutMs = 40
  ) {}

  setMode(mode: FramingMode, timeoutMs = 40): void {
    this.clearTimer();
    this.buf = [];
    this.inStx = false;
    this.mode = mode;
    this.timeoutMs = Math.max(5, timeoutMs);
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  push(chunk: Uint8Array, onPacket: (pkt: FramedPacket) => void): void {
    const now = Date.now();
    if (!chunk.length) return;

    if (this.mode === 'none') {
      onPacket({ data: new Uint8Array(chunk), timestamp: now });
      return;
    }

    if (this.mode === 'timeout' || this.mode === 'modbus_rtu') {
      for (let i = 0; i < chunk.length; i++) this.buf.push(chunk[i]);
      this.clearTimer();
      this.timer = setTimeout(() => {
        this.flush(onPacket);
      }, this.timeoutMs);
      return;
    }

    if (this.mode === 'newline') {
      this.clearTimer();
      for (let i = 0; i < chunk.length; i++) {
        const b = chunk[i];
        this.buf.push(b);
        if (b === 0x0a) {
          onPacket({ data: new Uint8Array(this.buf), timestamp: now });
          this.buf = [];
        }
      }
      if (this.buf.length > 0) {
        this.timer = setTimeout(() => {
          this.flush(onPacket);
        }, Math.max(80, this.timeoutMs));
      }
      return;
    }

    if (this.mode === 'slip') {
      for (let i = 0; i < chunk.length; i++) {
        const b = chunk[i];
        if (b === 0xc0) {
          if (this.buf.length > 0) {
            onPacket({ data: decodeSlip(new Uint8Array(this.buf)), timestamp: now });
            this.buf = [];
          }
        } else {
          this.buf.push(b);
        }
      }
      return;
    }

    if (this.mode === 'cobs') {
      for (let i = 0; i < chunk.length; i++) {
        const b = chunk[i];
        if (b === 0x00) {
          if (this.buf.length > 0) {
            const decoded = decodeCobs(new Uint8Array(this.buf));
            onPacket({ data: decoded ?? new Uint8Array(this.buf), timestamp: now, crcOk: decoded !== null });
            this.buf = [];
          }
        } else {
          this.buf.push(b);
        }
      }
      return;
    }

    if (this.mode === 'stx_etx') {
      for (let i = 0; i < chunk.length; i++) {
        const b = chunk[i];
        if (b === 0x02) {
          this.buf = [];
          this.inStx = true;
        } else if (b === 0x03 && this.inStx) {
          onPacket({ data: new Uint8Array(this.buf), timestamp: now });
          this.buf = [];
          this.inStx = false;
        } else if (this.inStx) {
          this.buf.push(b);
        }
      }
    }
  }

  flush(onPacket: (pkt: FramedPacket) => void): void {
    this.clearTimer();
    if (!this.buf.length) return;
    const raw = new Uint8Array(this.buf);
    this.buf = [];
    const now = Date.now();
    if (this.mode === 'modbus_rtu' && raw.length >= 4) {
      const expected = modbusCrc16(raw.subarray(0, raw.length - 2));
      const actual = raw[raw.length - 2] | (raw[raw.length - 1] << 8);
      onPacket({ data: raw, timestamp: now, crcOk: expected === actual, crcExpected: expected, crcActual: actual });
      return;
    }
    onPacket({ data: raw, timestamp: now });
  }
}
