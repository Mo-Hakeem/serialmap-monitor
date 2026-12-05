import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  createSerialBackend, MockSerialBackend, PortInfo, SerialBackend, SerialOpenOptions, SerialSignals, TcpSerialBackend,
} from './backend';
import {
  formatHexDump, FramedPacket, FramingMode, PacketFramer, parseAnsiRuns, parseHexInput, parseTelemetryLine, unescapeTextInput, visualizeControlChars,
} from './protocol';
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

export function activate(context: vscode.ExtensionContext): void {
  const out = vscode.window.createOutputChannel('SerialMap', { log: true });
  context.subscriptions.push(out);
  const extVer = String(context.extension?.packageJSON?.version ?? '0.2.0');
  out.info(`SerialMap v${extVer} activated (platform=${process.platform})`);

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 40);
  statusBar.command = 'serialmap.openMonitor';
  context.subscriptions.push(statusBar);

  const realBackend = createSerialBackend(false);
  const simBackend = new MockSerialBackend();
  const tcpBackend = new TcpSerialBackend();
  let activeBackend: SerialBackend = realBackend;
  const framer = new PacketFramer('newline', 40);
  const rawChunks: Uint8Array[] = [];
  let rawByteCount = 0;

  let lastConnectOpts: (SerialOpenOptions & { framing?: FramingMode }) | undefined;
  let intentionalClose = false;
  let reconnectTimer: ReturnType<typeof setInterval> | undefined;
  let lastPortsSig = '';
  let logStream: fs.WriteStream | undefined;
  let logFilePath = '';
  let lastLogTs = 0;

  const getSettings = (): MonitorSettings => context.workspaceState.get<MonitorSettings>(SETTINGS_KEY, {});
  const saveSettings = async (patch: Partial<MonitorSettings>) => {
    const merged = { ...getSettings(), ...patch };
    await context.workspaceState.update(SETTINGS_KEY, merged);
  };

  const updateStatusBar = (state: 'disconnected' | 'connected' | 'reconnecting', label?: string) => {
    if (state === 'connected') {
      statusBar.text = `$(plug) ${label ?? lastConnectOpts?.path ?? 'Connected'} @ ${lastConnectOpts?.baudRate ?? ''}`;
      statusBar.tooltip = 'SerialMap: Connected (click to focus Serial Monitor)';
    } else if (state === 'reconnecting') {
      statusBar.text = `$(sync~spin) SerialMap: Reconnecting ${lastConnectOpts?.path ?? ''}...`;
      statusBar.tooltip = 'SerialMap: Waiting for port to reappear';
    } else {
      statusBar.text = '$(plug) SerialMap';
      statusBar.tooltip = 'SerialMap: Open Serial Monitor';
    }
    statusBar.show();
  };
  updateStatusBar('disconnected');

  const views = new Set<vscode.Webview>();
  const postAll = (msg: unknown) => {
    for (const w of views) {
      try { void w.postMessage(msg); } catch { /* disposed */ }
    }
  };

  const emitInfo = (text: string) => {
    postAll({
      type: 'packet',
      entry: { dir: 'rx', ts: Date.now(), plainText: text, hexDump: '', runs: [{ text, fg: '#6cb6ff' }] },
    });
  };

  const formatLogTs = (ts: number): string => {
    const s = getSettings();
    if (s.tsEnabled === false) return '';
    const mode = s.tsMode ?? 'wall';
    if (mode === 'delta') {
      const d = lastLogTs ? (ts - lastLogTs) : 0;
      lastLogTs = ts;
      return `[+${String(d).padStart(4, ' ')}ms] `;
    }
    return `[${new Date(ts).toISOString().slice(11, 23)}] `;
  };

  const emitPacket = (pkt: FramedPacket, dir: 'rx' | 'tx') => {
    const rawText = Buffer.from(pkt.data).toString('utf8');
    const plainText = rawText.replace(/\r?\n$/, '');
    const ctrlText = visualizeControlChars(rawText).replace(/\r?\n$/, '');
    const hexDump = formatHexDump(pkt.data);
    const runs = parseAnsiRuns(plainText);
    const telemetry = dir === 'rx' ? parseTelemetryLine(plainText) : undefined;
    const hasTelem = telemetry && Object.keys(telemetry).length > 0;
    if (logStream && !logStream.destroyed) {
      const prefix = formatLogTs(pkt.timestamp);
      const dirTag = dir === 'tx' ? '[TX] ' : '';
      const lineOut = getSettings().showCtrl ? ctrlText : plainText;
      logStream.write(`${prefix}${dirTag}${lineOut}\n`);
    }
    postAll({
      type: 'packet',
      entry: {
        dir,
        ts: pkt.timestamp,
        plainText,
        ctrlText,
        hexDump,
        runs,
        crcOk: pkt.crcOk,
      },
      telemetry: hasTelem ? telemetry : undefined,
    });
  };

  const stopReconnect = () => {
    if (reconnectTimer) { clearInterval(reconnectTimer); reconnectTimer = undefined; }
  };

  const listAllPorts = async (): Promise<PortInfo[]> => {
    const real = await realBackend.listPorts();
    const showSim = vscode.workspace.getConfiguration('serialmap').get<boolean>('showSimulatedPort', false);
    const sim = showSim ? await simBackend.listPorts() : [];
    const tcp = context.workspaceState.get<string[]>(TCP_PORTS_KEY, []).map((p) => ({
      path: p,
      friendlyName: 'TCP Socket UART Bridge',
    }));
    return [...real, ...tcp, ...sim];
  };

  const connectWithOpts = async (opts: SerialOpenOptions & { framing?: FramingMode }, fromReconnect = false) => {
    stopReconnect();
    intentionalClose = true;
    await activeBackend.close();
    intentionalClose = false;
    framer.setMode(opts.framing ?? 'newline', 40);
    if (opts.path.startsWith('SIM:')) activeBackend = simBackend;
    else if (/^tcp:\/\//i.test(opts.path)) activeBackend = tcpBackend;
    else activeBackend = realBackend;

    lastConnectOpts = opts;
    out.info(`${fromReconnect ? 'Reconnecting' : 'Opening'} ${opts.path} @ ${opts.baudRate}`);
    await activeBackend.open(opts);
    updateStatusBar('connected', opts.path);
    postAll({ type: 'state', connected: true });
    if (fromReconnect) emitInfo(`[SerialMap] Reconnected to ${opts.path} @ ${opts.baudRate}`);
  };

  const startReconnectWatch = () => {
    stopReconnect();
    if (!lastConnectOpts || !getSettings().autoReconnect) return;
    const targetOpts = lastConnectOpts;
    updateStatusBar('reconnecting');
    emitInfo(`[SerialMap] Connection lost. Waiting to auto-reconnect to ${targetOpts.path}...`);
    reconnectTimer = setInterval(async () => {
      if (activeBackend.isOpen()) { stopReconnect(); return; }
      try {
        const ports = await listAllPorts();
        if (ports.some((p) => p.path === targetOpts.path)) {
          await connectWithOpts(targetOpts, true);
        }
      } catch { /* retry next tick */ }
    }, 1500);
  };

  const wireBackend = (b: SerialBackend) => {
    b.on('data', (chunk: Uint8Array) => {
      if (rawByteCount < 10 * 1024 * 1024) {
        rawChunks.push(chunk);
        rawByteCount += chunk.length;
      }
      framer.push(chunk, (pkt) => emitPacket(pkt, 'rx'));
    });
    b.on('signals', (sig: SerialSignals) => postAll({ type: 'signals', ...sig }));
    b.on('error', (err: Error) => {
      out.error(`Serial error: ${err.message}`);
      postAll({ type: 'state', connected: false });
      updateStatusBar('disconnected');
      if (!intentionalClose && getSettings().autoReconnect && lastConnectOpts) {
        startReconnectWatch();
      } else {
        vscode.window.showErrorMessage(`SerialMap: ${err.message}`);
      }
    });
    b.on('close', () => {
      framer.flush((pkt) => emitPacket(pkt, 'rx'));
      out.info('Serial port closed');
      postAll({ type: 'state', connected: false });
      updateStatusBar('disconnected');
      if (!intentionalClose && getSettings().autoReconnect && lastConnectOpts) {
        startReconnectWatch();
      }
    });
  };
  wireBackend(realBackend);
  wireBackend(simBackend);
  wireBackend(tcpBackend);

  // Periodic hot-plug port scan when disconnected and a view is open
  const hotplugTimer = setInterval(async () => {
    if (views.size === 0 || activeBackend.isOpen()) return;
    try {
      const ports = await listAllPorts();
      const sig = ports.map((p) => p.path).join('|');
      if (sig !== lastPortsSig) {
        lastPortsSig = sig;
        postAll({ type: 'ports', ports });
      }
    } catch { /* ignore */ }
  }, 3000);

  const getMacros = (): TxMacro[] => context.workspaceState.get<TxMacro[]>(MACROS_KEY, []);

  const handleMessage = async (msg: any, webview: vscode.Webview) => {
    if (msg.type === 'ready' || msg.type === 'listPorts') {
      const ports = await listAllPorts();
      out.info(`listPorts: found ${ports.length} port(s) [${ports.map((p) => p.path).join(', ')}]`);
      lastPortsSig = ports.map((p) => p.path).join('|');
      void webview.postMessage({ type: 'ports', ports });
      void webview.postMessage({ type: 'settings', settings: getSettings() });
      void webview.postMessage({ type: 'state', connected: activeBackend.isOpen() });
      void webview.postMessage({ type: 'logState', logging: !!logStream, path: logFilePath });
      void webview.postMessage({ type: 'macros', macros: getMacros() });
    } else if (msg.type === 'saveSettings') {
      await saveSettings(msg.settings || {});
    } else if (msg.type === 'addTcpPort') {
      const ep = await vscode.window.showInputBox({
        prompt: 'Enter TCP serial bridge endpoint',
        placeHolder: 'tcp://127.0.0.1:4000',
        value: 'tcp://127.0.0.1:4000',
      });
      if (!ep || !/^tcp:\/\/[^:]+:\d+$/i.test(ep.trim())) return;
      const clean = ep.trim();
      const prev = context.workspaceState.get<string[]>(TCP_PORTS_KEY, []);
      if (!prev.includes(clean)) {
        await context.workspaceState.update(TCP_PORTS_KEY, [...prev, clean]);
      }
      await saveSettings({ path: clean });
      const ports = await listAllPorts();
      postAll({ type: 'ports', ports });
      postAll({ type: 'settings', settings: getSettings() });
    } else if (msg.type === 'connect') {
      const opts = msg.options as SerialOpenOptions & { framing?: FramingMode };
      await saveSettings({
        path: opts.path,
        baudRate: opts.baudRate,
        dataBits: opts.dataBits,
        parity: opts.parity,
        stopBits: opts.stopBits,
        flowControl: opts.flowControl,
        framing: opts.framing,
      });
      try {
        await connectWithOpts(opts, false);
      } catch (err) {
        const em = err instanceof Error ? err.message : String(err);
        out.error(`Failed to open ${opts.path}: ${em}`);
        vscode.window.showErrorMessage(`SerialMap: Failed to open ${opts.path} — ${em}`);
        postAll({ type: 'state', connected: false });
        updateStatusBar('disconnected');
      }
    } else if (msg.type === 'disconnect') {
      stopReconnect();
      intentionalClose = true;
      await activeBackend.close();
      intentionalClose = false;
      updateStatusBar('disconnected');
      postAll({ type: 'state', connected: false });
    } else if (msg.type === 'signals') {
      await activeBackend.setSignals(!!msg.dtr, !!msg.rts);
    } else if (msg.type === 'setFraming') {
      framer.setMode(msg.framing as FramingMode, 40);
      await saveSettings({ framing: msg.framing });
    } else if (msg.type === 'send') {
      if (!activeBackend.isOpen()) return;
      let buf: Uint8Array;
      if (msg.mode === 'hex') {
        buf = parseHexInput(String(msg.payload ?? ''));
      } else {
        const rawPayload = String(msg.payload ?? '');
        const textPayload = msg.unescape ? unescapeTextInput(rawPayload) : rawPayload;
        const suffix = msg.lineEnding === 'crlf' ? '\r\n' : msg.lineEnding === 'lf' ? '\n' : msg.lineEnding === 'cr' ? '\r' : '';
        buf = new Uint8Array(Buffer.from(textPayload + suffix, 'utf8'));
      }
      if (!buf.length) return;
      await activeBackend.write(buf);
      if (getSettings().echoTx !== false) {
        emitPacket({ data: buf, timestamp: Date.now() }, 'tx');
      }
    } else if (msg.type === 'toggleLogFile') {
      if (logStream) {
        logStream.end();
        logStream = undefined;
        out.info(`Stopped logging to ${logFilePath}`);
        emitInfo(`[Log] Stopped logging (${logFilePath})`);
        logFilePath = '';
        postAll({ type: 'logState', logging: false, path: '' });
      } else {
        const uri = await vscode.window.showSaveDialog({
          filters: { 'Log files': ['log', 'txt'] },
          defaultUri: vscode.Uri.file(`serial_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.log`),
        });
        if (!uri) return;
        logFilePath = uri.fsPath;
        lastLogTs = 0;
        logStream = fs.createWriteStream(logFilePath, { flags: 'a', encoding: 'utf8' });
        out.info(`Logging serial stream to ${logFilePath}`);
        emitInfo(`[Log] Live logging started (mirrored in panel) → ${logFilePath}`);
        postAll({ type: 'logState', logging: true, path: logFilePath });
      }
    } else if (msg.type === 'openTab') {
      await vscode.commands.executeCommand('serialmap.openTab');
    } else if (msg.type === 'clearCapture') {
      rawChunks.length = 0;
      rawByteCount = 0;
    } else if (msg.type === 'saveLog') {
      const uri = await vscode.window.showSaveDialog({ filters: { 'Log files': ['log', 'txt'] }, defaultUri: vscode.Uri.file('serial_capture.log') });
      if (uri) fs.writeFileSync(uri.fsPath, String(msg.text ?? ''), 'utf8');
    } else if (msg.type === 'saveBin') {
      const uri = await vscode.window.showSaveDialog({ filters: { 'Binary capture': ['bin'] }, defaultUri: vscode.Uri.file('serial_capture.bin') });
      if (uri) fs.writeFileSync(uri.fsPath, Buffer.concat(rawChunks.map((c) => Buffer.from(c))));
    } else if (msg.type === 'openHexMap') {
      const tmp = path.join(os.tmpdir(), `serialmap_capture_${Date.now()}.bin`);
      fs.writeFileSync(tmp, Buffer.concat(rawChunks.map((c) => Buffer.from(c))));
      try {
        await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.file(tmp), 'hexviewer.hexView');
      } catch {
        await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(tmp));
      }
    } else if (msg.type === 'saveMacros') {
      await context.workspaceState.update(MACROS_KEY, msg.macros);
      postAll({ type: 'macros', macros: msg.macros });
    } else if (msg.type === 'promptMacro') {
      const name = await vscode.window.showInputBox({ prompt: 'Macro button label', placeHolder: 'e.g. Read Status' });
      if (!name) return;
      const modePick = await vscode.window.showQuickPick(['text', 'hex'], { placeHolder: 'Payload mode' }) as 'text' | 'hex' | undefined;
      if (!modePick) return;
      const payload = await vscode.window.showInputBox({ prompt: `Payload (${modePick})`, placeHolder: modePick === 'hex' ? '01 03 00 00 00 02 C4 0B' : 'status' });
      if (payload === undefined) return;
      const repStr = await vscode.window.showInputBox({ prompt: 'Auto-repeat interval in ms (optional, 0 = manual)', value: '0' });
      const repeatMs = repStr ? Math.max(0, parseInt(repStr, 10) || 0) : 0;
      const next = [...getMacros(), { name, payload, mode: modePick, lineEnding: modePick === 'text' ? 'crlf' : 'none', repeatMs } satisfies TxMacro];
      await context.workspaceState.update(MACROS_KEY, next);
      postAll({ type: 'macros', macros: next });
    }
  };

  const attachWebview = (webview: vscode.Webview, onDispose: (fn: () => void) => void) => {
    const defaultBaud = vscode.workspace.getConfiguration('serialmap').get<number>('defaultBaudRate', 115200);
    const nonce = crypto.randomBytes(16).toString('hex');
    webview.options = { enableScripts: true };
    webview.html = getMonitorHtml(nonce, defaultBaud);
    views.add(webview);
    const sub = webview.onDidReceiveMessage((m) => void handleMessage(m, webview));
    onDispose(() => { views.delete(webview); sub.dispose(); });
  };

  const provider: vscode.WebviewViewProvider = {
    resolveWebviewView(webviewView) {
      attachWebview(webviewView.webview, (fn) => webviewView.onDidDispose(fn));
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
      attachWebview(panel.webview, (fn) => panel.onDidDispose(fn));
    }),
    vscode.commands.registerCommand('serialmap.disconnect', async () => {
      stopReconnect();
      intentionalClose = true;
      await activeBackend.close();
      intentionalClose = false;
      updateStatusBar('disconnected');
      postAll({ type: 'state', connected: false });
    }),
    {
      dispose: () => {
        clearInterval(hotplugTimer);
        stopReconnect();
        if (logStream) { logStream.end(); logStream = undefined; }
        void realBackend.close();
        void simBackend.close();
        void tcpBackend.close();
      },
    }
  );
}

export function deactivate(): void {}
