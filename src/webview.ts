export function getMonitorHtml(nonce: string, defaultBaud: number): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  :root {
    --bg: var(--vscode-editor-background, #1e1e1e);
    --fg: var(--vscode-editor-foreground, #cccccc);
    --panel: var(--vscode-sideBar-background, #252526);
    --border: var(--vscode-panel-border, #3c3c3c);
    --input-bg: var(--vscode-input-background, #3c3c3c);
    --input-fg: var(--vscode-input-foreground, #cccccc);
    --btn-bg: var(--vscode-button-background, #0e639c);
    --btn-fg: var(--vscode-button-foreground, #ffffff);
    --btn-sec: var(--vscode-button-secondaryBackground, #3a3d41);
    --accent: var(--vscode-focusBorder, #007fd4);
    --ok: #23d18b;
    --warn: #cca700;
    --err: #f14c4c;
  }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; font-family: var(--vscode-font-family, sans-serif); font-size: 12px; color: var(--fg); background: var(--bg); display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 5px 8px; background: var(--panel); border-bottom: 1px solid var(--border); }
  select, input, button { background: var(--input-bg); color: var(--input-fg); border: 1px solid var(--border); border-radius: 3px; padding: 3px 6px; font-size: 11px; }
  button { background: var(--btn-sec); cursor: pointer; }
  button.primary { background: var(--btn-bg); color: var(--btn-fg); border-color: transparent; }
  button.danger { background: #8b2020; color: #fff; border-color: transparent; }
  button.active { outline: 1px solid var(--accent); background: #2d4f6c; color: #fff; }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  .sep { width: 1px; height: 18px; background: var(--border); margin: 0 2px; }
  .led { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; opacity: 0.75; padding: 2px 5px; border-radius: 3px; border: 1px solid var(--border); }
  .led .dot { width: 7px; height: 7px; border-radius: 50%; background: #555; }
  .led.on { opacity: 1; }
  .led.on .dot { background: var(--ok); box-shadow: 0 0 5px var(--ok); }
  .main { flex: 1; display: flex; min-height: 0; overflow: hidden; }
  .console-wrap { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .console { flex: 1; overflow-y: auto; padding: 6px 8px; font-family: var(--vscode-editor-font-family, Consolas, monospace); font-size: 12px; line-height: 1.4; white-space: pre-wrap; word-break: break-all; }
  .line { display: flex; gap: 6px; padding: 1px 0; border-bottom: 1px solid rgba(255,255,255,0.03); }
  .line.tx { background: rgba(0, 127, 212, 0.08); }
  label.chk { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; cursor: pointer; user-select: none; padding: 2px 5px; border: 1px solid var(--border); border-radius: 3px; background: var(--input-bg); }
  label.chk input { margin: 0; padding: 0; }
  .log-banner { display: none; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 8px; background: rgba(241, 76, 76, 0.14); border-bottom: 1px solid rgba(241, 76, 76, 0.4); font-size: 11px; }
  .log-banner.visible { display: flex; }
  .line.matched { background: rgba(204, 167, 0, 0.16); border-left: 2px solid var(--warn); padding-left: 4px; }
  mark.hit { background: rgba(255, 213, 0, 0.35); color: #fff; border-radius: 2px; padding: 0 1px; }
  .ts { color: #888; font-size: 10px; flex-shrink: 0; user-select: none; }
  .badge { font-size: 10px; padding: 0 4px; border-radius: 2px; flex-shrink: 0; height: 16px; line-height: 16px; }
  .badge.ok { background: rgba(35,209,139,0.2); color: var(--ok); }
  .badge.bad { background: rgba(241,76,76,0.2); color: var(--err); }
  .plotter-pane { width: 42%; min-width: 260px; border-left: 1px solid var(--border); display: none; flex-direction: column; background: #181818; }
  .plotter-pane.visible { display: flex; }
  .plotter-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 8px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .plotter-legend { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 8px; font-size: 11px; border-bottom: 1px solid var(--border); }
  .legend-item { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
  .legend-swatch { width: 10px; height: 10px; border-radius: 2px; }
  canvas { flex: 1; width: 100%; height: 100%; display: block; }
  .macros-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 4px 8px; background: var(--panel); border-top: 1px solid var(--border); }
  .macro-chip { display: inline-flex; align-items: center; gap: 4px; background: #2d2d30; border: 1px solid var(--border); border-radius: 3px; padding: 2px 6px; font-size: 11px; }
  .macro-chip .del { cursor: pointer; color: #999; margin-left: 2px; }
  .macro-chip .del:hover { color: var(--err); }
  .tx-bar { display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: var(--panel); border-top: 1px solid var(--border); }
  .tx-bar input[type="text"] { flex: 1; font-family: var(--vscode-editor-font-family, monospace); }
</style>
</head>
<body>
  <div class="bar">
    <select id="portSelect" style="min-width:170px" title="Serial Port"></select>
    <button id="refreshPorts" title="Refresh Serial Ports">&#x21bb;</button>
    <button id="addTcpBtn" title="Add TCP UART Bridge (tcp://host:port)">+ TCP</button>
    <select id="baudSelect" title="Baud Rate">
      <option>9600</option><option>19200</option><option>38400</option><option>57600</option>
      <option selected>${defaultBaud}</option><option>230400</option><option>460800</option><option>921600</option>
      <option value="custom">Custom...</option>
    </select>
    <input id="customBaud" type="number" placeholder="Baud" style="width:72px;display:none" value="${defaultBaud}">
    <select id="dataBits" title="Data Bits"><option value="8" selected>8</option><option value="7">7</option><option value="6">6</option><option value="5">5</option></select>
    <select id="parity" title="Parity"><option value="none" selected>N</option><option value="even">E</option><option value="odd">O</option></select>
    <select id="stopBits" title="Stop Bits"><option value="1" selected>1</option><option value="1.5">1.5</option><option value="2">2</option></select>
    <select id="flow" title="Flow Control"><option value="none" selected>No Flow</option><option value="rtscts">RTS/CTS</option><option value="xonxoff">XON/XOFF</option></select>
    <button id="connectBtn" class="primary">Connect</button>
    <div class="sep"></div>
    <button id="dtrBtn" title="Toggle DTR">DTR</button>
    <button id="rtsBtn" title="Toggle RTS">RTS</button>
    <span id="ctsLed" class="led"><span class="dot"></span>CTS</span>
    <span id="dsrLed" class="led"><span class="dot"></span>DSR</span>
    <span id="dcdLed" class="led"><span class="dot"></span>DCD</span>
  </div>

  <div class="bar">
    <select id="viewMode" title="Display Mode">
      <option value="text" selected>Text</option>
      <option value="hex">Hex Dump</option>
      <option value="mixed">Mixed</option>
    </select>
    <select id="framingMode" title="Packet Framing">
      <option value="newline" selected>Newline</option>
      <option value="none">Raw</option>
      <option value="timeout">Timeout (40ms)</option>
      <option value="slip">SLIP (0xC0)</option>
      <option value="cobs">COBS (0x00)</option>
      <option value="stx_etx">STX / ETX</option>
      <option value="modbus_rtu">Modbus-RTU (CRC16)</option>
    </select>
    <select id="tsMode" title="Timestamps">
      <option value="off">No TS</option>
      <option value="wall" selected>Wall Clock</option>
      <option value="delta">Delta (ms)</option>
    </select>
    <input id="filterInput" type="text" placeholder="Filter (text or /regex/)" style="width:130px">
    <label class="chk" title="Visualize ASCII control chars (<TAB>, <CR>, <LF>, <NUL>, <ESC>)"><input id="showCtrlChk" type="checkbox"> Show Ctrl</label>
    <label class="chk" title="Show/hide Catch & Highlight controls"><input id="catchChk" type="checkbox"> Catch</label>
    <span id="catchGroup" style="display:none;align-items:center;gap:4px">
      <input id="catchInput" type="text" placeholder="Catch (e.g. \\t, ERR)" style="width:135px" title="Highlight & catch specific chars/patterns (supports \\t, \\r, \\n, \\xHH, or /regex/)">
      <span id="catchCount" class="badge ok" style="display:none">0</span>
      <button id="stopOnMatchBtn" title="Auto-pause scrolling when Catch pattern matches">Stop on Match</button>
    </span>
    <button id="pauseBtn">Pause</button>
    <button id="clearBtn">Clear</button>
    <button id="copyBtn" title="Copy visible console output">Copy</button>
    <button id="autoReconnectBtn" title="Auto-reconnect if USB serial port resets">Auto-Reconnect</button>
    <button id="clearOnConnBtn" title="Clear console on connect">Clear on Connect</button>
    <button id="echoTxBtn" class="active" title="Show sent TX packets in console">Echo TX</button>
    <button id="plotToggleBtn">Plotter</button>
    <div class="sep"></div>
    <button id="logFileBtn" title="Stream live log directly to a .log file (respects timestamp setting)">Log File</button>
    <button id="saveLogBtn">Save .log</button>
    <button id="saveBinBtn">Save .bin</button>
    <button id="openHexMapBtn" title="Open capture in HexMap">HexMap</button>
  </div>

  <div id="logBanner" class="log-banner">
    <span id="logBannerText">&#9679; Mirroring to log file...</span>
    <button id="stopLogBannerBtn">Stop Log</button>
  </div>
  <div class="main">
    <div class="console-wrap">
      <div id="console" class="console"></div>
    </div>
    <div id="plotterPane" class="plotter-pane">
      <div class="plotter-head">
        <strong>Telemetry Plotter</strong>
        <div>
          <button id="plotPauseBtn">Pause Plot</button>
          <button id="plotClearBtn">Clear Plot</button>
        </div>
      </div>
      <div id="plotLegend" class="plotter-legend"></div>
      <canvas id="plotCanvas"></canvas>
    </div>
  </div>

  <div class="macros-bar" id="macrosBar">
    <span style="opacity:0.7;font-size:11px">Macros:</span>
    <button id="addMacroBtn">+ Add Macro</button>
  </div>

  <div class="tx-bar">
    <select id="txMode"><option value="text" selected>Text</option><option value="hex">Hex</option></select>
    <button id="unescapeTxBtn" class="active" title="Interpret \\t, \\r, \\n, \\0, \\xHH escape sequences in Text mode">Esc</button>
    <select id="lineEnding"><option value="crlf" selected>CRLF</option><option value="lf">LF</option><option value="cr">CR</option><option value="none">None</option></select>
    <input id="txInput" type="text" placeholder="Type command (Up/Down for history, \\t for tab) or hex bytes (e.g. 01 03 00 00 00 02 C4 0B)...">
    <button id="sendBtn" class="primary" disabled>Send</button>
  </div>

<script nonce="${nonce}">
(function(){
  const vscode = acquireVsCodeApi();
  const el = (id) => document.getElementById(id);
  const portSelect = el('portSelect'), baudSelect = el('baudSelect'), customBaud = el('customBaud');
  const connectBtn = el('connectBtn'), sendBtn = el('sendBtn'), consoleEl = el('console');
  const dtrBtn = el('dtrBtn'), rtsBtn = el('rtsBtn');
  const ctsLed = el('ctsLed'), dsrLed = el('dsrLed'), dcdLed = el('dcdLed');
  const viewMode = el('viewMode'), framingMode = el('framingMode'), tsMode = el('tsMode');
  const filterInput = el('filterInput'), catchInput = el('catchInput'), catchCountEl = el('catchCount'), catchGroup = el('catchGroup');
  const pauseBtn = el('pauseBtn'), plotToggleBtn = el('plotToggleBtn'), logFileBtn = el('logFileBtn');
  const stopOnMatchBtn = el('stopOnMatchBtn'), showCtrlChk = el('showCtrlChk'), catchChk = el('catchChk'), unescapeTxBtn = el('unescapeTxBtn');
  const logBanner = el('logBanner'), logBannerText = el('logBannerText');
  const autoReconnectBtn = el('autoReconnectBtn'), clearOnConnBtn = el('clearOnConnBtn'), echoTxBtn = el('echoTxBtn');
  const plotterPane = el('plotterPane'), plotCanvas = el('plotCanvas'), plotLegend = el('plotLegend');
  const txInput = el('txInput'), txMode = el('txMode'), lineEnding = el('lineEnding'), macrosBar = el('macrosBar');

  let connected = false, paused = false, plotPaused = false, dtr = true, rts = true;
  let autoReconnect = false, clearOnConnect = false, echoTx = true, showCtrl = false, catchEnabled = false, unescapeTx = true, stopOnMatch = false;
  let catchHits = 0;
  let savedPort = '';
  let lastTs = 0, entries = [], txHistory = [], histIdx = -1, macros = [], repeatTimers = {};
  const series = new Map(); // name -> { color, hidden, values: number[] }
  const COLORS = ['#4ec9b0','#ce9178','#569cd6','#dcdcaa','#c586c0','#f14c4c','#9cdcfe'];
  let colorIdx = 0;

  function renderPorts(ports) {
    const prev = portSelect.value || savedPort;
    portSelect.innerHTML = '';
    for (const p of ports) {
      const opt = document.createElement('option');
      opt.value = p.path;
      opt.textContent = p.friendlyName && p.friendlyName !== p.path ? p.path + ' — ' + p.friendlyName : p.path;
      portSelect.appendChild(opt);
    }
    if (prev && [...portSelect.options].some(o => o.value === prev)) portSelect.value = prev;
  }

  baudSelect.addEventListener('change', () => {
    customBaud.style.display = baudSelect.value === 'custom' ? 'inline-block' : 'none';
  });

  el('refreshPorts').addEventListener('click', () => vscode.postMessage({ type: 'listPorts' }));
  el('addTcpBtn').addEventListener('click', () => vscode.postMessage({ type: 'addTcpPort' }));
  connectBtn.addEventListener('click', () => {
    if (connected) { vscode.postMessage({ type: 'disconnect' }); return; }
    if (clearOnConnect) { entries = []; consoleEl.innerHTML = ''; lastTs = 0; vscode.postMessage({ type: 'clearCapture' }); }
    const baud = baudSelect.value === 'custom' ? Number(customBaud.value || 115200) : Number(baudSelect.value);
    vscode.postMessage({
      type: 'connect',
      options: {
        path: portSelect.value,
        baudRate: baud,
        dataBits: Number(el('dataBits').value),
        parity: el('parity').value,
        stopBits: el('stopBits').value,
        flowControl: el('flow').value,
        dtr, rts,
        framing: framingMode.value
      }
    });
  });

  dtrBtn.classList.toggle('active', dtr);
  rtsBtn.classList.toggle('active', rts);
  dtrBtn.addEventListener('click', () => { dtr = !dtr; dtrBtn.classList.toggle('active', dtr); vscode.postMessage({ type: 'signals', dtr, rts }); });
  rtsBtn.addEventListener('click', () => { rts = !rts; rtsBtn.classList.toggle('active', rts); vscode.postMessage({ type: 'signals', dtr, rts }); });

  framingMode.addEventListener('change', () => vscode.postMessage({ type: 'setFraming', framing: framingMode.value }));
  viewMode.addEventListener('change', () => { vscode.postMessage({ type: 'saveSettings', settings: { viewMode: viewMode.value } }); renderAll(); });
  tsMode.addEventListener('change', () => { vscode.postMessage({ type: 'saveSettings', settings: { tsMode: tsMode.value } }); renderAll(); });
  lineEnding.addEventListener('change', () => vscode.postMessage({ type: 'saveSettings', settings: { lineEnding: lineEnding.value } }));
  filterInput.addEventListener('input', renderAll);

  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.classList.toggle('active', paused);
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  });
  autoReconnectBtn.addEventListener('click', () => {
    autoReconnect = !autoReconnect;
    autoReconnectBtn.classList.toggle('active', autoReconnect);
    vscode.postMessage({ type: 'saveSettings', settings: { autoReconnect } });
  });
  clearOnConnBtn.addEventListener('click', () => {
    clearOnConnect = !clearOnConnect;
    clearOnConnBtn.classList.toggle('active', clearOnConnect);
    vscode.postMessage({ type: 'saveSettings', settings: { clearOnConnect } });
  });
  echoTxBtn.addEventListener('click', () => {
    echoTx = !echoTx;
    echoTxBtn.classList.toggle('active', echoTx);
    vscode.postMessage({ type: 'saveSettings', settings: { echoTx } });
  });
  showCtrlChk.addEventListener('change', () => {
    showCtrl = showCtrlChk.checked;
    vscode.postMessage({ type: 'saveSettings', settings: { showCtrl } });
    renderAll();
  });
  catchChk.addEventListener('change', () => {
    catchEnabled = catchChk.checked;
    catchGroup.style.display = catchEnabled ? 'inline-flex' : 'none';
    vscode.postMessage({ type: 'saveSettings', settings: { catchEnabled } });
    renderAll();
  });
  unescapeTxBtn.addEventListener('click', () => {
    unescapeTx = !unescapeTx;
    unescapeTxBtn.classList.toggle('active', unescapeTx);
    vscode.postMessage({ type: 'saveSettings', settings: { unescapeTx } });
  });
  stopOnMatchBtn.addEventListener('click', () => {
    stopOnMatch = !stopOnMatch;
    stopOnMatchBtn.classList.toggle('active', stopOnMatch);
  });
  catchInput.addEventListener('input', () => { catchHits = 0; renderAll(); });
  logFileBtn.addEventListener('click', () => vscode.postMessage({ type: 'toggleLogFile' }));
  el('stopLogBannerBtn').addEventListener('click', () => vscode.postMessage({ type: 'toggleLogFile' }));
  el('copyBtn').addEventListener('click', () => {
    if (navigator.clipboard) navigator.clipboard.writeText(consoleEl.innerText || '');
  });
  el('clearBtn').addEventListener('click', () => { entries = []; consoleEl.innerHTML = ''; lastTs = 0; vscode.postMessage({ type: 'clearCapture' }); });
  el('saveLogBtn').addEventListener('click', () => vscode.postMessage({ type: 'saveLog', text: entries.map(e => e.plainText).join('\\n') }));
  el('saveBinBtn').addEventListener('click', () => vscode.postMessage({ type: 'saveBin' }));
  el('openHexMapBtn').addEventListener('click', () => vscode.postMessage({ type: 'openHexMap' }));

  plotToggleBtn.addEventListener('click', () => {
    plotterPane.classList.toggle('visible');
    plotToggleBtn.classList.toggle('active', plotterPane.classList.contains('visible'));
    drawPlot();
  });
  el('plotPauseBtn').addEventListener('click', () => {
    plotPaused = !plotPaused;
    el('plotPauseBtn').textContent = plotPaused ? 'Resume Plot' : 'Pause Plot';
  });
  el('plotClearBtn').addEventListener('click', () => { series.clear(); plotLegend.innerHTML = ''; drawPlot(); });

  function matchesFilter(str) {
    const q = filterInput.value.trim();
    if (!q) return true;
    if (q.startsWith('/') && q.lastIndexOf('/') > 0) {
      const last = q.lastIndexOf('/');
      try { return new RegExp(q.slice(1, last), q.slice(last + 1)).test(str); } catch {}
    }
    return str.toLowerCase().includes(q.toLowerCase());
  }

  function formatTs(ts) {
    const mode = tsMode.value;
    if (mode === 'off') return '';
    if (mode === 'delta') {
      const d = lastTs ? (ts - lastTs) : 0;
      lastTs = ts;
      return '+' + String(d).padStart(4, ' ') + 'ms';
    }
    const d = new Date(ts);
    return d.toISOString().slice(11, 23);
  }

  function buildCatchRegex() {
    if (!catchEnabled) return null;
    let q = catchInput.value;
    if (!q) return null;
    if (q.startsWith('/') && q.lastIndexOf('/') > 0) {
      const last = q.lastIndexOf('/');
      try { return new RegExp(q.slice(1, last), q.slice(last + 1).includes('g') ? q.slice(last + 1) : q.slice(last + 1) + 'g'); } catch { return null; }
    }
    q = q.replace(/\\\\t/g, showCtrl ? '<TAB>' : '\\t').replace(/\\\\r/g, showCtrl ? '<CR>' : '\\r').replace(/\\\\n/g, showCtrl ? '<LF>' : '\\n').replace(/\\\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    const esc = q.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
    return new RegExp(esc, 'g');
  }

  function renderEntry(e) {
    const mode = viewMode.value;
    const textVal = showCtrl ? (e.ctrlText ?? e.plainText) : e.plainText;
    const bodyText = mode === 'hex' ? e.hexDump : mode === 'mixed' ? (textVal + '\\n' + e.hexDump) : textVal;
    if (!matchesFilter(bodyText)) return null;
    const catchRe = buildCatchRegex();
    const isHit = catchRe ? catchRe.test(bodyText) : false;
    if (catchRe) catchRe.lastIndex = 0;

    const row = document.createElement('div');
    row.className = 'line' + (e.dir === 'tx' ? ' tx' : '') + (isHit ? ' matched' : '');
    const tsStr = formatTs(e.ts);
    if (tsStr) {
      const tsEl = document.createElement('span');
      tsEl.className = 'ts';
      tsEl.textContent = '[' + tsStr + ']';
      row.appendChild(tsEl);
    }
    if (e.crcOk !== undefined) {
      const b = document.createElement('span');
      b.className = 'badge ' + (e.crcOk ? 'ok' : 'bad');
      b.textContent = e.crcOk ? 'CRC OK' : 'CRC ERR';
      row.appendChild(b);
    }
    const body = document.createElement('span');
    if (isHit && catchRe) {
      let last = 0, m;
      while ((m = catchRe.exec(bodyText))) {
        if (m.index > last) body.appendChild(document.createTextNode(bodyText.slice(last, m.index)));
        const mk = document.createElement('mark');
        mk.className = 'hit';
        mk.textContent = m[0] === '\t' ? '\\t' : m[0];
        body.appendChild(mk);
        last = catchRe.lastIndex;
        if (!m[0]) break;
      }
      if (last < bodyText.length) body.appendChild(document.createTextNode(bodyText.slice(last)));
    } else if (mode === 'text' && !showCtrl && e.runs && e.runs.length) {
      for (const r of e.runs) {
        const sp = document.createElement('span');
        sp.textContent = r.text;
        if (r.fg) sp.style.color = r.fg;
        if (r.bold) sp.style.fontWeight = 'bold';
        body.appendChild(sp);
      }
    } else {
      body.textContent = bodyText;
    }
    row.appendChild(body);
    return { row, isHit };
  }

  function renderAll() {
    lastTs = 0;
    catchHits = 0;
    consoleEl.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const e of entries) {
      const res = renderEntry(e);
      if (res) {
        if (res.isHit) catchHits++;
        frag.appendChild(res.row);
      }
    }
    catchCountEl.style.display = catchInput.value ? 'inline-block' : 'none';
    catchCountEl.textContent = String(catchHits);
    consoleEl.appendChild(frag);
    if (!paused) consoleEl.scrollTop = consoleEl.scrollHeight;
  }

  function sendPayload(payload, mode, ending) {
    if (!connected || !payload) return;
    vscode.postMessage({ type: 'send', payload, mode, lineEnding: ending, unescape: unescapeTx });
  }

  function sendCurrent() {
    const val = txInput.value;
    if (!val && lineEnding.value === 'none') return;
    if (val) { txHistory.unshift(val); if (txHistory.length > 100) txHistory.pop(); histIdx = -1; }
    sendPayload(val, txMode.value, lineEnding.value);
    txInput.value = '';
  }
  el('sendBtn').addEventListener('click', sendCurrent);
  txInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { sendCurrent(); }
    else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (histIdx + 1 < txHistory.length) { histIdx++; txInput.value = txHistory[histIdx]; }
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (histIdx > 0) { histIdx--; txInput.value = txHistory[histIdx]; }
      else { histIdx = -1; txInput.value = ''; }
    }
  });

  function renderMacros() {
    macrosBar.querySelectorAll('.macro-chip').forEach(n => n.remove());
    for (let i = 0; i < macros.length; i++) {
      const m = macros[i];
      const chip = document.createElement('span');
      chip.className = 'macro-chip';
      const btn = document.createElement('button');
      btn.textContent = m.name + (m.repeatMs ? ' (' + m.repeatMs + 'ms)' : '');
      btn.addEventListener('click', () => {
        if (m.repeatMs && m.repeatMs > 0) {
          if (repeatTimers[i]) { clearInterval(repeatTimers[i]); delete repeatTimers[i]; btn.classList.remove('active'); }
          else {
            sendPayload(m.payload, m.mode, m.lineEnding);
            repeatTimers[i] = setInterval(() => sendPayload(m.payload, m.mode, m.lineEnding), m.repeatMs);
            btn.classList.add('active');
          }
        } else {
          sendPayload(m.payload, m.mode, m.lineEnding);
        }
      });
      const del = document.createElement('span');
      del.className = 'del';
      del.textContent = '×';
      del.addEventListener('click', () => {
        if (repeatTimers[i]) { clearInterval(repeatTimers[i]); delete repeatTimers[i]; }
        macros.splice(i, 1);
        vscode.postMessage({ type: 'saveMacros', macros });
        renderMacros();
      });
      chip.appendChild(btn);
      chip.appendChild(del);
      macrosBar.insertBefore(chip, el('addMacroBtn'));
    }
  }
  el('addMacroBtn').addEventListener('click', () => vscode.postMessage({ type: 'promptMacro' }));

  function updateLegend() {
    plotLegend.innerHTML = '';
    for (const [name, s] of series.entries()) {
      const item = document.createElement('span');
      item.className = 'legend-item';
      item.style.opacity = s.hidden ? '0.4' : '1';
      const sw = document.createElement('span');
      sw.className = 'legend-swatch';
      sw.style.background = s.color;
      const lbl = document.createElement('span');
      const lastV = s.values.length ? s.values[s.values.length - 1] : '';
      lbl.textContent = name + ': ' + lastV;
      item.appendChild(sw); item.appendChild(lbl);
      item.addEventListener('click', () => { s.hidden = !s.hidden; updateLegend(); drawPlot(); });
      plotLegend.appendChild(item);
    }
  }

  function drawPlot() {
    if (!plotterPane.classList.contains('visible')) return;
    const rect = plotCanvas.getBoundingClientRect();
    plotCanvas.width = Math.max(100, rect.width);
    plotCanvas.height = Math.max(100, rect.height);
    const ctx = plotCanvas.getContext('2d');
    const w = plotCanvas.width, h = plotCanvas.height;
    ctx.clearRect(0, 0, w, h);
    let min = Infinity, max = -Infinity;
    for (const s of series.values()) {
      if (s.hidden) continue;
      for (const v of s.values) { if (v < min) min = v; if (v > max) max = v; }
    }
    if (!Number.isFinite(min)) return;
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.1; min -= pad; max += pad;

    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = (h * g) / 4;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      const val = max - ((max - min) * g) / 4;
      ctx.fillStyle = '#888'; ctx.fillText(val.toFixed(2), 4, Math.max(10, y - 2));
    }
    for (const s of series.values()) {
      if (s.hidden || s.values.length < 2) continue;
      ctx.strokeStyle = s.color; ctx.lineWidth = 1.6;
      ctx.beginPath();
      const n = s.values.length;
      for (let i = 0; i < n; i++) {
        const x = (i / Math.max(1, n - 1)) * w;
        const y = h - ((s.values[i] - min) / (max - min)) * h;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (m.type === 'ports') renderPorts(m.ports);
    else if (m.type === 'settings' && m.settings) {
      const s = m.settings;
      if (s.path) { savedPort = s.path; if ([...portSelect.options].some(o => o.value === s.path)) portSelect.value = s.path; }
      if (s.baudRate) {
        if ([...baudSelect.options].some(o => o.value === String(s.baudRate))) { baudSelect.value = String(s.baudRate); customBaud.style.display = 'none'; }
        else { baudSelect.value = 'custom'; customBaud.value = String(s.baudRate); customBaud.style.display = 'inline-block'; }
      }
      if (s.dataBits) el('dataBits').value = String(s.dataBits);
      if (s.parity) el('parity').value = s.parity;
      if (s.stopBits) el('stopBits').value = s.stopBits;
      if (s.flowControl) el('flow').value = s.flowControl;
      if (s.framing) framingMode.value = s.framing;
      if (s.viewMode) viewMode.value = s.viewMode;
      if (s.tsMode) tsMode.value = s.tsMode;
      if (s.lineEnding) lineEnding.value = s.lineEnding;
      autoReconnect = !!s.autoReconnect; autoReconnectBtn.classList.toggle('active', autoReconnect);
      clearOnConnect = !!s.clearOnConnect; clearOnConnBtn.classList.toggle('active', clearOnConnect);
      echoTx = s.echoTx !== false; echoTxBtn.classList.toggle('active', echoTx);
      showCtrl = !!s.showCtrl; showCtrlChk.checked = showCtrl;
      catchEnabled = !!s.catchEnabled; catchChk.checked = catchEnabled;
      catchGroup.style.display = catchEnabled ? 'inline-flex' : 'none';
      unescapeTx = s.unescapeTx !== false; unescapeTxBtn.classList.toggle('active', unescapeTx);
    }
    else if (m.type === 'logState') {
      logFileBtn.classList.toggle('danger', !!m.logging);
      logFileBtn.textContent = m.logging ? 'Stop Log' : 'Log File';
      logFileBtn.title = m.logging ? ('Logging to: ' + m.path) : 'Stream live log directly to a .log file (mirrored in panel)';
      logBanner.classList.toggle('visible', !!m.logging);
      if (m.logging) logBannerText.textContent = '● Live logging (mirrored in panel) → ' + m.path;
    }
    else if (m.type === 'state') {
      connected = m.connected;
      connectBtn.textContent = connected ? 'Disconnect' : 'Connect';
      connectBtn.className = connected ? 'danger' : 'primary';
      sendBtn.disabled = !connected;
      if (!connected) {
        Object.values(repeatTimers).forEach(clearInterval);
        repeatTimers = {};
      }
    } else if (m.type === 'signals') {
      ctsLed.classList.toggle('on', !!m.cts);
      dsrLed.classList.toggle('on', !!m.dsr);
      dcdLed.classList.toggle('on', !!m.dcd);
    } else if (m.type === 'macros') {
      macros = m.macros || [];
      renderMacros();
    } else if (m.type === 'packet') {
      entries.push(m.entry);
      if (entries.length > 2000) entries.shift();
      const res = renderEntry(m.entry);
      if (res) {
        if (res.isHit) {
          catchHits++;
          catchCountEl.style.display = 'inline-block';
          catchCountEl.textContent = String(catchHits);
          if (stopOnMatch && !paused) {
            paused = true;
            pauseBtn.classList.add('active');
            pauseBtn.textContent = 'Resume';
          }
        }
        consoleEl.appendChild(res.row);
        while (consoleEl.childElementCount > 2000) consoleEl.removeChild(consoleEl.firstChild);
        if (!paused) consoleEl.scrollTop = consoleEl.scrollHeight;
      }
      if (!plotPaused && m.telemetry) {
        let added = false;
        for (const [k, v] of Object.entries(m.telemetry)) {
          if (!series.has(k)) {
            series.set(k, { color: COLORS[colorIdx++ % COLORS.length], hidden: false, values: [] });
          }
          const s = series.get(k);
          s.values.push(v);
          if (s.values.length > 200) s.values.shift();
          added = true;
        }
        if (added) { updateLegend(); drawPlot(); }
      }
    }
  });

  vscode.postMessage({ type: 'ready' });
})();
</script>
</body>
</html>`;
}
