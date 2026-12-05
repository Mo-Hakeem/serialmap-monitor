import * as cp from 'child_process';
import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import { EventEmitter } from 'events';

export interface PortInfo {
  path: string;
  friendlyName: string;
  manufacturer?: string;
  vendorId?: string;
  productId?: string;
  isSim?: boolean;
}

export interface SerialOpenOptions {
  path: string;
  baudRate: number;
  dataBits: 5 | 6 | 7 | 8;
  parity: 'none' | 'even' | 'odd';
  stopBits: '1' | '1.5' | '2';
  flowControl: 'none' | 'rtscts' | 'xonxoff';
  dtr?: boolean;
  rts?: boolean;
}

export interface SerialSignals {
  cts: boolean;
  dsr: boolean;
  dcd: boolean;
}

export interface SerialBackend extends EventEmitter {
  listPorts(): Promise<PortInfo[]>;
  open(opts: SerialOpenOptions): Promise<void>;
  close(): Promise<void>;
  write(data: Uint8Array): Promise<void>;
  setSignals(dtr: boolean, rts: boolean): Promise<void>;
  isOpen(): boolean;
}

export class MockSerialBackend extends EventEmitter implements SerialBackend {
  private opened = false;
  private simTimer: ReturnType<typeof setInterval> | undefined;
  private tick = 0;

  async listPorts(): Promise<PortInfo[]> {
    return [{ path: 'SIM:Loopback', friendlyName: 'Simulated Loopback + Telemetry (Offline Demo)', isSim: true }];
  }

  isOpen(): boolean { return this.opened; }

  async open(_opts: SerialOpenOptions): Promise<void> {
    this.opened = true;
    this.tick = 0;
    this.emit('signals', { cts: true, dsr: true, dcd: false } satisfies SerialSignals);
    const welcome = Buffer.from('\x1b[32m[SIM] Connected to SIM:Loopback. Send text/hex to echo, or type SIM:TELEM to stream telemetry.\x1b[0m\r\n', 'utf8');
    this.emit('data', new Uint8Array(welcome));
  }

  async close(): Promise<void> {
    if (this.simTimer) { clearInterval(this.simTimer); this.simTimer = undefined; }
    this.opened = false;
    this.emit('close');
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.opened) throw new Error('Port is not open');
    const txt = Buffer.from(data).toString('utf8').trim();
    if (txt === 'SIM:TELEM') {
      if (!this.simTimer) {
        this.simTimer = setInterval(() => {
          this.tick += 0.2;
          const sin = (Math.sin(this.tick) * 50 + 50).toFixed(2);
          const cos = (Math.cos(this.tick) * 30 + 50).toFixed(2);
          const line = `>sin:${sin},>cos:${cos}\r\n`;
          this.emit('data', new Uint8Array(Buffer.from(line, 'utf8')));
        }, 100);
      }
      return;
    }
    if (txt === 'SIM:STOP') {
      if (this.simTimer) { clearInterval(this.simTimer); this.simTimer = undefined; }
      return;
    }
    this.emit('data', new Uint8Array(data));
  }

  async setSignals(dtr: boolean, rts: boolean): Promise<void> {
    this.emit('signals', { cts: rts, dsr: dtr, dcd: dtr && rts } satisfies SerialSignals);
  }
}

const WIN32_WORKER_SCRIPT = `
param(
  [string]$PortName,
  [int]$BaudRate,
  [int]$DataBits,
  [string]$Parity,
  [string]$StopBits,
  [string]$Handshake,
  [bool]$Dtr,
  [bool]$Rts
)
$ErrorActionPreference = 'Stop'
$sp = New-Object System.IO.Ports.SerialPort $PortName, $BaudRate, $Parity, $DataBits, $StopBits
$sp.Handshake = $Handshake
$sp.DtrEnable = $Dtr
$sp.RtsEnable = $Rts
$sp.ReadTimeout = 50
$sp.Open()
Write-Output '{"type":"open"}'
[Console]::Out.Flush()

$inTask = [Console]::In.ReadLineAsync()
$buf = New-Object byte[] 4096
$lastSig = ""

while ($sp.IsOpen) {
  try {
    $avail = $sp.BytesToRead
    if ($avail -gt 0) {
      $n = $sp.Read($buf, 0, [Math]::Min($avail, $buf.Length))
      if ($n -gt 0) {
        $b64 = [Convert]::ToBase64String($buf, 0, $n)
        Write-Output ('{"type":"data","b64":"' + $b64 + '"}')
        [Console]::Out.Flush()
      }
    }
    $sig = "$($sp.CtsHolding),$($sp.DsrHolding),$($sp.CDHolding)"
    if ($sig -ne $lastSig) {
      $lastSig = $sig
      $cts = $sp.CtsHolding.ToString().ToLower()
      $dsr = $sp.DsrHolding.ToString().ToLower()
      $dcd = $sp.CDHolding.ToString().ToLower()
      Write-Output ('{"type":"signals","cts":' + $cts + ',"dsr":' + $dsr + ',"dcd":' + $dcd + '}')
      [Console]::Out.Flush()
    }
    if ($inTask.IsCompleted) {
      $line = $inTask.Result
      if ($null -eq $line) { break }
      $cmd = $line | ConvertFrom-Json
      if ($cmd.cmd -eq 'close') { break }
      elseif ($cmd.cmd -eq 'write') {
        $bytes = [Convert]::FromBase64String($cmd.b64)
        $sp.Write($bytes, 0, $bytes.Length)
      } elseif ($cmd.cmd -eq 'signals') {
        $sp.DtrEnable = [bool]$cmd.dtr
        $sp.RtsEnable = [bool]$cmd.rts
      }
      $inTask = [Console]::In.ReadLineAsync()
    }
    Start-Sleep -Milliseconds 10
  } catch {
    $errMsg = $_.Exception.Message -replace '"', '\\"'
    Write-Output ('{"type":"error","message":"' + $errMsg + '"}')
    [Console]::Out.Flush()
    break
  }
}
if ($sp.IsOpen) { $sp.Close() }
$sp.Dispose()
`;

export class Win32SerialBackend extends EventEmitter implements SerialBackend {
  private proc: cp.ChildProcess | undefined;
  private opened = false;
  private stdoutBuf = '';

  isOpen(): boolean { return this.opened; }

  async listPorts(): Promise<PortInfo[]> {
    const map = new Map<string, PortInfo>();

    // 1) Fast registry scan (~20ms) so ports appear even if WMI/PowerShell is slow
    await new Promise<void>((resolve) => {
      cp.execFile('reg.exe', ['query', 'HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM'], { timeout: 3000 }, (err, stdout) => {
        if (!err && stdout) {
          for (const line of stdout.split(/\r?\n/)) {
            const m = /\bREG_SZ\s+(COM\d+)\b/i.exec(line);
            if (m) {
              const p = m[1].toUpperCase();
              map.set(p, { path: p, friendlyName: p });
            }
          }
        }
        resolve();
      });
    });

    // 2) Enrich with friendly names, VID/PID, manufacturer, and virtual COM ports via PowerShell
    const ps = `
      $map = @{}
      foreach ($n in [System.IO.Ports.SerialPort]::GetPortNames()) {
        $u = $n.Trim().ToUpper()
        if ($u -match '^COM\\d+$') { $map[$u] = [pscustomobject]@{ path=$u; friendlyName=$u; manufacturer=$null; vendorId=$null; productId=$null } }
      }
      $pnp = Get-CimInstance Win32_PnPEntity -Filter "Name LIKE '%(COM%'" -ErrorAction SilentlyContinue | Select-Object Name, Manufacturer, PNPDeviceID
      foreach ($item in $pnp) {
        if ($item.Name -match '\\((COM\\d+)\\)') {
          $p = $Matches[1].ToUpper()
          $vid = $null; $pidHex = $null
          if ($item.PNPDeviceID -match 'VID_([0-9A-Fa-f]{4}).*PID_([0-9A-Fa-f]{4})') {
            $vid = $Matches[1].ToUpper(); $pidHex = $Matches[2].ToUpper()
          }
          $map[$p] = [pscustomobject]@{ path=$p; friendlyName=$item.Name; manufacturer=$item.Manufacturer; vendorId=$vid; productId=$pidHex }
        }
      }
      $map.Values | ConvertTo-Json -Compress
    `;
    const encoded = Buffer.from(ps, 'utf16le').toString('base64');
    await new Promise<void>((resolve) => {
      cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { timeout: 12000 }, (err, stdout) => {
        if (!err && stdout.trim()) {
          try {
            const raw = JSON.parse(stdout.trim());
            const arr = Array.isArray(raw) ? raw : [raw];
            for (const x of arr) {
              if (x && x.path) map.set(String(x.path).toUpperCase(), x);
            }
          } catch { /* ignore */ }
        }
        resolve();
      });
    });

    return [...map.values()].sort((a, b) => {
      const na = parseInt(a.path.replace(/\D+/g, ''), 10) || 0;
      const nb = parseInt(b.path.replace(/\D+/g, ''), 10) || 0;
      return na - nb || a.path.localeCompare(b.path);
    });
  }

  async open(opts: SerialOpenOptions): Promise<void> {
    await this.close();
    const parityMap = { none: 'None', even: 'Even', odd: 'Odd' } as const;
    const stopMap = { '1': 'One', '1.5': 'OnePointFive', '2': 'Two' } as const;
    const flowMap = { none: 'None', rtscts: 'RequestToSend', xonxoff: 'XOnXOff' } as const;

    const encoded = Buffer.from(WIN32_WORKER_SCRIPT, 'utf16le').toString('base64');
    const args = [
      '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded,
      '-PortName', opts.path,
      '-BaudRate', String(opts.baudRate),
      '-DataBits', String(opts.dataBits),
      '-Parity', parityMap[opts.parity],
      '-StopBits', stopMap[opts.stopBits],
      '-Handshake', flowMap[opts.flowControl],
      '-Dtr', opts.dtr ? 'true' : 'false',
      '-Rts', opts.rts ? 'true' : 'false',
    ];

    return new Promise((resolve, reject) => {
      let settled = false;
      const proc = cp.spawn('powershell.exe', args, { stdio: ['pipe', 'pipe', 'pipe'] });
      this.proc = proc;
      this.stdoutBuf = '';

      proc.stdout?.on('data', (chunk: Buffer) => {
        this.stdoutBuf += chunk.toString('utf8');
        let nl: number;
        while ((nl = this.stdoutBuf.indexOf('\n')) >= 0) {
          const line = this.stdoutBuf.slice(0, nl).trim();
          this.stdoutBuf = this.stdoutBuf.slice(nl + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === 'open') {
              this.opened = true;
              if (!settled) { settled = true; resolve(); }
            } else if (msg.type === 'data' && msg.b64) {
              this.emit('data', new Uint8Array(Buffer.from(msg.b64, 'base64')));
            } else if (msg.type === 'signals') {
              this.emit('signals', { cts: !!msg.cts, dsr: !!msg.dsr, dcd: !!msg.dcd } satisfies SerialSignals);
            } else if (msg.type === 'error') {
              const err = new Error(msg.message || 'Serial error');
              if (!settled) { settled = true; reject(err); }
              else this.emit('error', err);
            }
          } catch { /* ignore non-json */ }
        }
      });

      let stderr = '';
      proc.stderr?.on('data', (d: Buffer) => { stderr += d.toString('utf8'); });
      proc.on('error', (err) => {
        this.opened = false;
        if (!settled) { settled = true; reject(err); }
        else this.emit('error', err);
      });
      proc.on('close', () => {
        const wasOpen = this.opened;
        this.opened = false;
        this.proc = undefined;
        if (!settled) {
          settled = true;
          reject(new Error(stderr.trim() || `Failed to open ${opts.path}`));
        } else if (wasOpen) {
          this.emit('close');
        }
      });
    });
  }

  async close(): Promise<void> {
    const proc = this.proc;
    this.opened = false;
    this.proc = undefined;
    if (!proc) return;
    try { proc.stdin?.write('{"cmd":"close"}\n'); } catch { /* ignore */ }
    setTimeout(() => { try { proc.kill(); } catch { /* ignore */ } }, 300);
    this.emit('close');
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.opened || !this.proc?.stdin) throw new Error('Port is not open');
    const b64 = Buffer.from(data).toString('base64');
    this.proc.stdin.write(JSON.stringify({ cmd: 'write', b64 }) + '\n');
  }

  async setSignals(dtr: boolean, rts: boolean): Promise<void> {
    if (!this.opened || !this.proc?.stdin) return;
    this.proc.stdin.write(JSON.stringify({ cmd: 'signals', dtr, rts }) + '\n');
  }
}

export class PosixSerialBackend extends EventEmitter implements SerialBackend {
  private rs: fs.ReadStream | undefined;
  private ws: fs.WriteStream | undefined;
  private opened = false;

  isOpen(): boolean { return this.opened; }

  async listPorts(): Promise<PortInfo[]> {
    const out: PortInfo[] = [];
    const seen = new Set<string>();
    const addDir = (dir: string, re: RegExp) => {
      try {
        for (const f of fs.readdirSync(dir)) {
          if (re.test(f)) {
            const full = path.join(dir, f);
            if (!seen.has(full)) { seen.add(full); out.push({ path: full, friendlyName: f }); }
          }
        }
      } catch { /* ignore */ }
    };
    addDir('/dev', /^(ttyUSB|ttyACM|ttyS|cu\.usb|tty\.usb)/);
    try {
      for (const f of fs.readdirSync('/dev/serial/by-id')) {
        const real = fs.realpathSync(path.join('/dev/serial/by-id', f));
        const existing = out.find((p) => p.path === real);
        if (existing) existing.friendlyName = `${f} (${path.basename(real)})`;
        else out.push({ path: real, friendlyName: f });
      }
    } catch { /* ignore */ }
    return out;
  }

  async open(opts: SerialOpenOptions): Promise<void> {
    await this.close();
    const flag = process.platform === 'darwin' ? '-f' : '-F';
    const parity = opts.parity === 'even' ? 'parenb -parodd' : opts.parity === 'odd' ? 'parenb parodd' : '-parenb';
    const stop = opts.stopBits === '2' ? 'cstopb' : '-cstopb';
    const flow = opts.flowControl === 'rtscts' ? 'crtscts -ixon -ixoff' : opts.flowControl === 'xonxoff' ? '-crtscts ixon ixoff' : '-crtscts -ixon -ixoff';
    const sttyArgs = [flag, opts.path, String(opts.baudRate), `cs${opts.dataBits}`, parity, stop, flow, 'raw', '-echo'];
    await new Promise<void>((resolve, reject) => {
      cp.execFile('stty', sttyArgs, (err) => (err ? reject(err) : resolve()));
    });
    this.rs = fs.createReadStream(opts.path);
    this.ws = fs.createWriteStream(opts.path);
    this.opened = true;
    this.rs.on('data', (d: Buffer | string) => {
      const buf = typeof d === 'string' ? Buffer.from(d, 'utf8') : d;
      this.emit('data', new Uint8Array(buf));
    });
    this.rs.on('error', (err) => this.emit('error', err));
    this.rs.on('close', () => {
      if (this.opened) { this.opened = false; this.emit('close'); }
    });
  }

  async close(): Promise<void> {
    this.opened = false;
    try { this.rs?.destroy(); } catch { /* ignore */ }
    try { this.ws?.destroy(); } catch { /* ignore */ }
    this.rs = undefined;
    this.ws = undefined;
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.opened || !this.ws) throw new Error('Port is not open');
    await new Promise<void>((resolve, reject) => {
      this.ws!.write(Buffer.from(data), (err) => (err ? reject(err) : resolve()));
    });
  }

  async setSignals(_dtr: boolean, _rts: boolean): Promise<void> {
    // Not supported via pure POSIX stream without native ioctl
  }
}

export class TcpSerialBackend extends EventEmitter implements SerialBackend {
  private sock: net.Socket | undefined;
  private opened = false;

  async listPorts(): Promise<PortInfo[]> {
    return [];
  }

  isOpen(): boolean { return this.opened; }

  async open(opts: SerialOpenOptions): Promise<void> {
    await this.close();
    const m = /^tcp:\/\/([^:]+):(\d+)$/i.exec(opts.path.trim());
    if (!m) throw new Error(`Invalid TCP endpoint "${opts.path}" (expected tcp://host:port)`);
    const host = m[1];
    const port = parseInt(m[2], 10);
    return new Promise((resolve, reject) => {
      let settled = false;
      const sock = net.createConnection({ host, port });
      this.sock = sock;
      sock.once('connect', () => {
        this.opened = true;
        if (!settled) { settled = true; resolve(); }
      });
      sock.on('data', (d: Buffer) => this.emit('data', new Uint8Array(d)));
      sock.on('error', (err) => {
        this.opened = false;
        if (!settled) { settled = true; reject(err); }
        else this.emit('error', err);
      });
      sock.on('close', () => {
        const was = this.opened;
        this.opened = false;
        this.sock = undefined;
        if (was) this.emit('close');
      });
    });
  }

  async close(): Promise<void> {
    const s = this.sock;
    this.opened = false;
    this.sock = undefined;
    if (s) {
      try { s.destroy(); } catch { /* ignore */ }
    }
  }

  async write(data: Uint8Array): Promise<void> {
    if (!this.opened || !this.sock) throw new Error('TCP socket is not open');
    await new Promise<void>((resolve, reject) => {
      this.sock!.write(Buffer.from(data), (err) => (err ? reject(err) : resolve()));
    });
  }

  async setSignals(_dtr: boolean, _rts: boolean): Promise<void> {}
}

export function createSerialBackend(useMock = false): SerialBackend {
  if (useMock) return new MockSerialBackend();
  return process.platform === 'win32' ? new Win32SerialBackend() : new PosixSerialBackend();
}
