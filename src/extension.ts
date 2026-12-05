import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  createSerialBackend, MockSerialBackend, PortInfo, SerialBackend, SerialOpenOptions, SerialSignals, TcpSerialBackend,
} from './backend';
import { formatHexDump, FramedPacket, FramingMode, PacketFramer, parseAnsiRuns, parseHexInput, parseTelemetryLine, unescapeTextInput, visualizeControlChars } from './protocol';
import { getMonitorHtml } from './webview';

interface TxMacro {
  name: string;
  payload: string;
  mode: 'text' | 'hex';
  lineEnding: 'none' | 'lf' | 'cr' | 'crlf';
  repeatMs?: number;
}

interface MonitorSettings {
  path?: string;
  baudRate?: number;
  dataBits?: 5 | 6 | 7 | 8;
  parity?: 'none' | 'even' | 'odd';
  stopBits?: '1' | '1.5' | '2';
  flowControl?: 'none' | 'rtscts' | 'xonxoff';
  framing?: FramingMode;
  viewMode?: 'text' | 'hex' | 'mixed';
  tsEnabled?: boolean;
  tsMode?: 'wall' | 'delta';
  lineEnding?: 'none' | 'lf' | 'cr' | 'crlf';
  autoReconnect?: boolean;
  clearOnConnect?: boolean;
  echoTx?: boolean;
  showCtrl?: boolean;
  catchEnabled?: boolean;
  unescapeTx?: boolean;
}

const MACROS_KEY = 'serialmap.macros';
const SETTINGS_KEY = 'serialmap.lastSettings';
const TCP_PORTS_KEY = 'serialmap.tcpPorts';

class MonitorSession {
  private readonly realBackend = createSerialBackend(false);
  private readonly simBackend = new MockSerialBackend();
  private readonly tcpBackend = new TcpSerialBackend();
  private activeBackend: SerialBackend = this.realBackend;
  private readonly framer = new PacketFramer('newline', 40);
  private readonly rawChunks: Uint8Array[] = [];
  private rawByteCount = 0;

  private lastConnectOpts: (SerialOpenOptions & { framing?: FramingMode }) | undefined;
  private intentionalClose = false;
  private reconnectTimer: ReturnType<typeof setInterval> | undefined;
  private hotplugTimer: ReturnType<typeof setInterval> | undefined;
  private lastPortsSig = '';
  private logStream: fs.WriteStream | undefined;
  private logFilePath = '';
  private lastLogTs = 0;
  private disposed = false;

  constructor(
    private readonly id: string,
    private readonly webview: vscode.Webview,
    private readonly context: vscode.ExtensionContext,
    private readonly out: vscode.LogOutputChannel,
    private readonly onStatusChange: () => void,
    private readonly onTitleChange?: (title: string) => void
  ) {
    this.wireBackend(this.realBackend);
    this.wireBackend(this.simBackend);
    this.wireBackend(this.tcpBackend);

    this.hotplugTimer = setInterval(async () => {
      if (this.disposed || this.activeBackend.isOpen()) return;
      try {
        const ports = await this.listAllPorts();
        const sig = ports.map((p) => p.path).join('|');
        if (sig !== this.lastPortsSig) {
          this.lastPortsSig = sig;
          this.post({ type: 'ports', ports });
        }
      } catch { /* ignore */ }
    }, 10000);
  }

  getLabel(): string {
    if (this.reconnectTimer && this.lastConnectOpts) return `Reconnecting ${this.lastConnectOpts.path}`;
    if (this.activeBackend.isOpen() && this.lastConnectOpts) return `${this.lastConnectOpts.path} @ ${this.lastConnectOpts.baudRate}`;
    return '';
  }

  isOpen(): boolean { return this.activeBackend.isOpen(); }

  private post(msg: unknown) {
    if (this.disposed) return;
    try { void this.webview.postMessage(msg); } catch { /* disposed */ }
  }

  private getSettings(): MonitorSettings {
    return this.context.workspaceState.get<MonitorSettings>(SETTINGS_KEY, {});
  }

  private async saveSettings(patch: Partial<MonitorSettings>) {
    await this.context.workspaceState.update(SETTINGS_KEY, { ...this.getSettings(), ...patch });
  }

  private getMacros(): TxMacro[] {
    return this.context.workspaceState.get<TxMacro[]>(MACROS_KEY, []);
  }

  private formatLogTs(ts: number): string {
    const s = this.getSettings();
    if (s.tsEnabled === false) return '';
    const mode = s.tsMode ?? 'wall';
    if (mode === 'delta') {
      const d = this.lastLogTs ? (ts - this.lastLogTs) : 0;
      this.lastLogTs = ts;
      return `[+${String(d).padStart(4, ' ')}ms] `;
    }
    const d = new Date(ts);
    const pad = (n: number, w = 2) => String(n).padStart(w, '0');
    const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
    return `[${dateStr}] `;
  }

  private emitInfo(text: string) {
    this.post({
      type: 'packet',
      entry: { dir: 'rx', ts: Date.now(), plainText: text, hexDump: '', runs: [{ text, fg: '#6cb6ff' }] },
    });
  }

  private emitPacket(pkt: FramedPacket, dir: 'rx' | 'tx') {
    const rawText = Buffer.from(pkt.data).toString('utf8');
    const plainText = rawText.replace(/\r?\n$/, '');
    const ctrlText = visualizeControlChars(rawText).replace(/\r?\n$/, '');
    const hexDump = formatHexDump(pkt.data);
    const runs = parseAnsiRuns(plainText);
    const telemetry = dir === 'rx' ? parseTelemetryLine(plainText) : undefined;
    const hasTelem = telemetry && Object.keys(telemetry).length > 0;
    if (this.logStream && !this.logStream.destroyed) {
      const prefix = this.formatLogTs(pkt.timestamp);
      const dirTag = dir === 'tx' ? '[TX >] ' : '[RX <] ';
      const lineOut = this.getSettings().showCtrl ? ctrlText : plainText;
      this.logStream.write(`${prefix}${dirTag}${lineOut}\n`);
    }
    this.post({
      type: 'packet',
      entry: { dir, ts: pkt.timestamp, plainText, ctrlText, hexDump, runs, crcOk: pkt.crcOk },
      telemetry: hasTelem ? telemetry : undefined,
    });
  }

  private stopReconnect() {
    if (this.reconnectTimer) { clearInterval(this.reconnectTimer); this.reconnectTimer = undefined; }
  }

  private static cachedRealPorts: PortInfo[] = [];
  private static inFlightPortScan: Promise<PortInfo[]> | undefined;

  private async listAllPorts(allowCachedImmediate = false): Promise<PortInfo[]> {
    const buildList = (real: PortInfo[]): PortInfo[] => {
      const showSim = vscode.workspace.getConfiguration('serialmap').get<boolean>('showSimulatedPort', false);
      const sim: PortInfo[] = showSim ? [{ path: 'SIM:Loopback', friendlyName: 'Simulated Loopback + Telemetry (Offline Demo)', isSim: true }] : [];
      const tcp = this.context.workspaceState.get<string[]>(TCP_PORTS_KEY, []).map((p) => ({
        path: p,
        friendlyName: 'TCP Socket UART Bridge',
      }));
      return [...real, ...tcp, ...sim];
    };
    if (allowCachedImmediate && MonitorSession.cachedRealPorts.length > 0) {
      return buildList(MonitorSession.cachedRealPorts);
    }
    if (!MonitorSession.inFlightPortScan) {
      MonitorSession.inFlightPortScan = this.realBackend.listPorts().then((res) => {
        if (res.length > 0 || MonitorSession.cachedRealPorts.length === 0) {
          MonitorSession.cachedRealPorts = res;
        }
        return MonitorSession.cachedRealPorts;
      }).finally(() => {
        MonitorSession.inFlightPortScan = undefined;
      });
    }
    const real = await MonitorSession.inFlightPortScan;
    return buildList(real);
  }

  private async connectWithOpts(opts: SerialOpenOptions & { framing?: FramingMode }, fromReconnect = false) {
    this.stopReconnect();
    this.intentionalClose = true;
    await this.activeBackend.close();
    this.intentionalClose = false;
    this.framer.setMode(opts.framing ?? 'newline', 40);
    if (opts.path.startsWith('SIM:')) this.activeBackend = this.simBackend;
    else if (/^tcp:\/\//i.test(opts.path)) this.activeBackend = this.tcpBackend;
    else this.activeBackend = this.realBackend;

    this.lastConnectOpts = opts;
    this.out.info(`[${this.id}] ${fromReconnect ? 'Reconnecting' : 'Opening'} ${opts.path} @ ${opts.baudRate}`);
    await this.activeBackend.open(opts);
    this.onTitleChange?.(`SerialMap: ${opts.path}`);
    this.onStatusChange();
    this.post({ type: 'state', connected: true });
    if (fromReconnect) this.emitInfo(`[SerialMap] Reconnected to ${opts.path} @ ${opts.baudRate}`);
  }

  private startReconnectWatch() {
    this.stopReconnect();
    if (!this.lastConnectOpts || !this.getSettings().autoReconnect) return;
    const targetOpts = this.lastConnectOpts;
    this.onStatusChange();
    this.emitInfo(`[SerialMap] Connection lost. Waiting to auto-reconnect to ${targetOpts.path}...`);
    this.reconnectTimer = setInterval(async () => {
      if (this.disposed || this.activeBackend.isOpen()) { this.stopReconnect(); return; }
      try {
        const ports = await this.listAllPorts();
        if (ports.some((p) => p.path === targetOpts.path)) {
          await this.connectWithOpts(targetOpts, true);
        }
      } catch { /* retry next tick */ }
    }, 1500);
  }

  private wireBackend(b: SerialBackend) {
    b.on('data', (chunk: Uint8Array) => {
      if (b !== this.activeBackend) return;
      if (this.rawByteCount < 10 * 1024 * 1024) {
        this.rawChunks.push(chunk);
        this.rawByteCount += chunk.length;
      }
      this.framer.push(chunk, (pkt) => this.emitPacket(pkt, 'rx'));
    });
    b.on('signals', (sig: SerialSignals) => {
      if (b === this.activeBackend) this.post({ type: 'signals', ...sig });
    });
    b.on('error', (err: Error) => {
      if (b !== this.activeBackend) return;
      this.out.error(`[${this.id}] Serial error: ${err.message}`);
      this.post({ type: 'state', connected: false });
      this.onTitleChange?.('SerialMap Monitor');
      this.onStatusChange();
      if (!this.intentionalClose && this.getSettings().autoReconnect && this.lastConnectOpts) {
        this.startReconnectWatch();
      } else {
        vscode.window.showErrorMessage(`SerialMap: ${err.message}`);
      }
    });
    b.on('close', () => {
      if (b !== this.activeBackend) return;
      this.framer.flush((pkt) => this.emitPacket(pkt, 'rx'));
      this.out.info(`[${this.id}] Serial port closed`);
      this.post({ type: 'state', connected: false });
      this.onTitleChange?.('SerialMap Monitor');
      this.onStatusChange();
      if (!this.intentionalClose && this.getSettings().autoReconnect && this.lastConnectOpts) {
        this.startReconnectWatch();
      }
    });
  }

  async disconnect() {
    this.stopReconnect();
    this.intentionalClose = true;
    await this.activeBackend.close();
    this.intentionalClose = false;
    this.onTitleChange?.('SerialMap Monitor');
    this.onStatusChange();
    this.post({ type: 'state', connected: false });
  }

  async handleMessage(msg: any) {
    if (msg.type === 'ready' || msg.type === 'listPorts') {
      if (msg.type === 'ready' && MonitorSession.cachedRealPorts.length > 0) {
        const fastPorts = await this.listAllPorts(true);
        this.lastPortsSig = fastPorts.map((p) => p.path).join('|');
        this.post({ type: 'ports', ports: fastPorts });
        this.post({ type: 'settings', settings: this.getSettings() });
        this.post({ type: 'state', connected: this.activeBackend.isOpen() });
        this.post({ type: 'logState', logging: !!this.logStream, path: this.logFilePath });
        this.post({ type: 'macros', macros: this.getMacros() });
        // Background refresh in case a port changed
        void this.listAllPorts(false).then((fresh) => {
          const sig = fresh.map((p) => p.path).join('|');
          if (sig !== this.lastPortsSig) {
            this.lastPortsSig = sig;
            this.post({ type: 'ports', ports: fresh });
          }
        });
        return;
      }
      const ports = await this.listAllPorts(false);
      this.out.info(`[${this.id}] listPorts: found ${ports.length} port(s) [${ports.map((p) => p.path).join(', ')}]`);
      this.lastPortsSig = ports.map((p) => p.path).join('|');
      this.post({ type: 'ports', ports });
      this.post({ type: 'settings', settings: this.getSettings() });
      this.post({ type: 'state', connected: this.activeBackend.isOpen() });
      this.post({ type: 'logState', logging: !!this.logStream, path: this.logFilePath });
      this.post({ type: 'macros', macros: this.getMacros() });
    } else if (msg.type === 'saveSettings') {
      await this.saveSettings(msg.settings || {});
    } else if (msg.type === 'addTcpPort') {
      const ep = await vscode.window.showInputBox({
        prompt: 'Enter TCP serial bridge endpoint',
        placeHolder: 'tcp://127.0.0.1:4000',
        value: 'tcp://127.0.0.1:4000',
      });
      if (!ep || !/^tcp:\/\/[^:]+:\d+$/i.test(ep.trim())) return;
      const clean = ep.trim();
      const prev = this.context.workspaceState.get<string[]>(TCP_PORTS_KEY, []);
      if (!prev.includes(clean)) {
        await this.context.workspaceState.update(TCP_PORTS_KEY, [...prev, clean]);
      }
      await this.saveSettings({ path: clean });
      const ports = await this.listAllPorts();
      this.post({ type: 'ports', ports });
      this.post({ type: 'settings', settings: this.getSettings() });
    } else if (msg.type === 'connect') {
      const opts = msg.options as SerialOpenOptions & { framing?: FramingMode };
      await this.saveSettings({
        path: opts.path,
        baudRate: opts.baudRate,
        dataBits: opts.dataBits,
        parity: opts.parity,
        stopBits: opts.stopBits,
        flowControl: opts.flowControl,
        framing: opts.framing,
      });
      try {
        await this.connectWithOpts(opts, false);
      } catch (err) {
        const em = err instanceof Error ? err.message : String(err);
        this.out.error(`[${this.id}] Failed to open ${opts.path}: ${em}`);
        vscode.window.showErrorMessage(`SerialMap: Failed to open ${opts.path} — ${em}`);
        this.post({ type: 'state', connected: false });
        this.onStatusChange();
      }
    } else if (msg.type === 'disconnect') {
      await this.disconnect();
    } else if (msg.type === 'signals') {
      await this.activeBackend.setSignals(!!msg.dtr, !!msg.rts);
    } else if (msg.type === 'setFraming') {
      this.framer.setMode(msg.framing as FramingMode, 40);
      await this.saveSettings({ framing: msg.framing });
    } else if (msg.type === 'send') {
      if (!this.activeBackend.isOpen()) return;
      let buf: Uint8Array;
      if (msg.mode === 'hex') {
        buf = parseHexInput(String(msg.payload ?? ''));
        if (!buf.length) {
          vscode.window.showWarningMessage('SerialMap: No valid hex bytes in TX input (e.g. "01 03 0A FF")');
          return;
        }
      } else {
        const rawPayload = String(msg.payload ?? '');
        const textPayload = msg.unescape ? unescapeTextInput(rawPayload) : rawPayload;
        const suffix = msg.lineEnding === 'crlf' ? '\r\n' : msg.lineEnding === 'lf' ? '\n' : msg.lineEnding === 'cr' ? '\r' : '';
        buf = new Uint8Array(Buffer.from(textPayload + suffix, 'utf8'));
      }
      if (!buf.length) return;
      await this.activeBackend.write(buf);
      if (this.getSettings().echoTx !== false) {
        this.emitPacket({ data: buf, timestamp: Date.now() }, 'tx');
      }
    } else if (msg.type === 'toggleLogFile') {
      if (this.logStream) {
        this.logStream.end();
        this.logStream = undefined;
        this.out.info(`[${this.id}] Stopped logging to ${this.logFilePath}`);
        this.emitInfo(`[Log] Stopped logging (${this.logFilePath})`);
        this.logFilePath = '';
        this.post({ type: 'logState', logging: false, path: '' });
      } else {
        const uri = await vscode.window.showSaveDialog({
          filters: { 'Log files': ['log', 'txt'] },
          defaultUri: vscode.Uri.file(`serial_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.log`),
        });
        if (!uri) return;
        this.logFilePath = uri.fsPath;
        this.lastLogTs = 0;
        this.logStream = fs.createWriteStream(this.logFilePath, { flags: 'a', encoding: 'utf8' });
        this.out.info(`[${this.id}] Logging serial stream to ${this.logFilePath}`);
        this.emitInfo(`[Log] Live logging started (mirrored in panel) → ${this.logFilePath}`);
        this.post({ type: 'logState', logging: true, path: this.logFilePath });
      }
    } else if (msg.type === 'openTab') {
      await vscode.commands.executeCommand('serialmap.openTab');
    } else if (msg.type === 'clearCapture') {
      this.rawChunks.length = 0;
      this.rawByteCount = 0;
    } else if (msg.type === 'saveLog') {
      const uri = await vscode.window.showSaveDialog({ filters: { 'Log files': ['log', 'txt'] }, defaultUri: vscode.Uri.file('serial_capture.log') });
      if (uri) fs.writeFileSync(uri.fsPath, String(msg.text ?? ''), 'utf8');
    } else if (msg.type === 'saveBin') {
      const uri = await vscode.window.showSaveDialog({ filters: { 'Binary capture': ['bin'] }, defaultUri: vscode.Uri.file('serial_capture.bin') });
      if (uri) fs.writeFileSync(uri.fsPath, Buffer.concat(this.rawChunks.map((c) => Buffer.from(c))));
    } else if (msg.type === 'openHexMap') {
      const tmp = path.join(os.tmpdir(), `serialmap_capture_${Date.now()}.bin`);
      fs.writeFileSync(tmp, Buffer.concat(this.rawChunks.map((c) => Buffer.from(c))));
      try {
        await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.file(tmp), 'hexviewer.hexView');
      } catch {
        await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(tmp));
      }
    } else if (msg.type === 'saveMacros') {
      await this.context.workspaceState.update(MACROS_KEY, msg.macros);
      this.post({ type: 'macros', macros: msg.macros });
    } else if (msg.type === 'promptMacro') {
      const name = await vscode.window.showInputBox({ prompt: 'Macro button label', placeHolder: 'e.g. Read Status' });
      if (!name) return;
      const modePick = await vscode.window.showQuickPick(['text', 'hex'], { placeHolder: 'Payload mode' }) as 'text' | 'hex' | undefined;
      if (!modePick) return;
      const payload = await vscode.window.showInputBox({ prompt: `Payload (${modePick})`, placeHolder: modePick === 'hex' ? '01 03 00 00 00 02 C4 0B' : 'status' });
      if (payload === undefined) return;
      const repStr = await vscode.window.showInputBox({ prompt: 'Auto-repeat interval in ms (optional, 0 = manual)', value: '0' });
      const repeatMs = repStr ? Math.max(0, parseInt(repStr, 10) || 0) : 0;
      const next = [...this.getMacros(), { name, payload, mode: modePick, lineEnding: modePick === 'text' ? 'crlf' : 'none', repeatMs } satisfies TxMacro];
      await this.context.workspaceState.update(MACROS_KEY, next);
      this.post({ type: 'macros', macros: next });
    }
  }

  dispose() {
    this.disposed = true;
    if (this.hotplugTimer) clearInterval(this.hotplugTimer);
    this.stopReconnect();
    if (this.logStream) { this.logStream.end(); this.logStream = undefined; }
    void this.realBackend.close();
    void this.simBackend.close();
    void this.tcpBackend.close();
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const out = vscode.window.createOutputChannel('SerialMap', { log: true });
  context.subscriptions.push(out);
  const extVer = String(context.extension?.packageJSON?.version ?? '0.5.0');
  out.info(`SerialMap v${extVer} activated (platform=${process.platform})`);

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 40);
  statusBar.command = 'serialmap.openMonitor';
  context.subscriptions.push(statusBar);

  const sessions = new Set<MonitorSession>();
  let nextId = 1;

  const updateStatusBar = () => {
    const activeLabels = [...sessions].map((s) => s.getLabel()).filter(Boolean);
    if (activeLabels.length) {
      statusBar.text = `$(plug) ${activeLabels.join(' | ')}`;
      statusBar.tooltip = 'SerialMap: Active port(s) (click to focus Serial Monitor)';
    } else {
      statusBar.text = '$(plug) SerialMap';
      statusBar.tooltip = 'SerialMap: Open Serial Monitor';
    }
    statusBar.show();
  };
  updateStatusBar();

  const attachSession = (
    webview: vscode.Webview,
    onDispose: (fn: () => void) => void,
    onTitleChange?: (title: string) => void
  ) => {
    const defaultBaud = vscode.workspace.getConfiguration('serialmap').get<number>('defaultBaudRate', 115200);
    const nonce = crypto.randomBytes(16).toString('hex');
    webview.options = { enableScripts: true };
    webview.html = getMonitorHtml(nonce, defaultBaud);
    const session = new MonitorSession(`M${nextId++}`, webview, context, out, updateStatusBar, onTitleChange);
    sessions.add(session);
    const sub = webview.onDidReceiveMessage((m) => void session.handleMessage(m));
    onDispose(() => {
      sessions.delete(session);
      sub.dispose();
      session.dispose();
      updateStatusBar();
    });
  };

  const provider: vscode.WebviewViewProvider = {
    resolveWebviewView(webviewView) {
      attachSession(webviewView.webview, (fn) => webviewView.onDidDispose(fn));
    },
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('serialmap.monitorView', provider, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand('serialmap.openMonitor', async () => {
      await vscode.commands.executeCommand('serialmap.monitorView.focus');
    }),
    vscode.commands.registerCommand('serialmap.openTab', () => {
      const panel = vscode.window.createWebviewPanel('serialmap.tab', 'SerialMap Monitor', vscode.ViewColumn.One, {
        enableScripts: true, retainContextWhenHidden: true,
      });
      attachSession(panel.webview, (fn) => panel.onDidDispose(fn), (t) => { panel.title = t; });
    }),
    vscode.commands.registerCommand('serialmap.disconnect', async () => {
      for (const s of sessions) await s.disconnect();
    }),
    {
      dispose: () => {
        for (const s of sessions) s.dispose();
        sessions.clear();
      },
    }
  );
}

export function deactivate(): void {}
