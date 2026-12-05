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
    --drop-bg: var(--vscode-dropdown-background, #3c3c3c);
    --drop-fg: var(--vscode-dropdown-foreground, #cccccc);
    --drop-border: var(--vscode-dropdown-border, #3c3c3c);
    --btn-bg: var(--vscode-button-background, #0e639c);
    --btn-fg: var(--vscode-button-foreground, #ffffff);
    --btn-sec: var(--vscode-button-secondaryBackground, #3a3d41);
    --accent: var(--vscode-focusBorder, #007fd4);
    --ok: #23d18b;
    --warn: #cca700;
    --err: #f14c4c;
  }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; font-family: var(--vscode-font-family, "Segoe UI", system-ui, sans-serif); font-size: 13px; color: var(--fg); background: var(--bg); display: flex; flex-direction: column; height: 100vh; overflow: hidden; position: relative; }
  .header { display: flex; flex-direction: column; gap: 5px; padding: 6px 10px; background: var(--panel); border-bottom: 1px solid var(--border); }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .bar-lbl { font-size: 12px; opacity: 0.85; }
  .sub-bar { display: none; flex-wrap: wrap; align-items: center; gap: 6px; padding: 4px 10px; background: var(--panel); border-bottom: 1px solid var(--border); }
  .sub-bar.visible { display: flex; }
  select, input, button { font-family: inherit; font-size: 12px; border-radius: 2px; padding: 4px 8px; }
  select { background: var(--drop-bg); color: var(--drop-fg); border: 1px solid var(--drop-border); }
  input { background: var(--input-bg); color: var(--input-fg); border: 1px solid var(--border); }
  button { background: var(--btn-sec); color: var(--fg); border: 1px solid transparent; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
  button.primary { background: var(--btn-bg); color: var(--btn-fg); border-color: transparent; }
  button.danger { background: #8b2020; color: #fff; border-color: transparent; }
  button.active { outline: 1px solid var(--accent); background: #2d4f6c; color: #fff; }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  .sep { width: 1px; height: 18px; background: var(--border); margin: 0 2px; }
  .led { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; opacity: 0.75; padding: 2px 5px; border-radius: 3px; border: 1px solid var(--border); }
  .led .dot { width: 7px; height: 7px; border-radius: 50%; background: #555; }
  .led.on { opacity: 1; }
  .led.on .dot { background: var(--ok); box-shadow: 0 0 5px var(--ok); }
  label.chk { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; cursor: pointer; user-select: none; }
  label.chk input { margin: 0; padding: 0; }
  .log-banner { display: none; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 8px; background: rgba(241, 76, 76, 0.14); border-bottom: 1px solid rgba(241, 76, 76, 0.4); font-size: 11px; }
  .log-banner.visible { display: flex; }
  .main { flex: 1; display: flex; min-height: 0; overflow: hidden; }
  .console-wrap { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .console { flex: 1; overflow-y: auto; padding: 6px 8px; font-family: var(--vscode-editor-font-family, Consolas, monospace); font-size: 12px; line-height: 1.4; white-space: pre-wrap; word-break: break-all; }
  .line { display: flex; gap: 6px; padding: 1px 0; border-bottom: 1px solid rgba(255,255,255,0.03); align-items: baseline; }
  .line.tx { background: rgba(59, 142, 234, 0.08); color: #9cdcfe; }
  .line.rx { background: rgba(35, 209, 139, 0.03); }
  .line.matched { background: rgba(204, 167, 0, 0.16); border-left: 2px solid var(--warn); padding-left: 4px; }
  mark.hit { background: rgba(255, 213, 0, 0.35); color: #fff; border-radius: 2px; padding: 0 1px; }
  .ctrl-tag { display: inline-block; background: rgba(197, 134, 192, 0.22); color: #e5a9e0; border: 1px solid rgba(197, 134, 192, 0.4); border-radius: 3px; padding: 0 3px; margin: 0 1px; font-size: 10px; font-weight: 600; }
  .ts { color: #d7ba7d; font-size: 10px; flex-shrink: 0; user-select: none; opacity: 0.9; }
  .badge { font-size: 10px; padding: 0 4px; border-radius: 2px; flex-shrink: 0; height: 16px; line-height: 16px; font-weight: 600; }
  .badge.tx { background: rgba(59, 142, 234, 0.25); color: #6cb6ff; }
  .badge.rx { background: rgba(35, 209, 139, 0.2); color: #3fb950; }
  .badge.ok { background: rgba(35,209,139,0.2); color: var(--ok); }
  .badge.bad { background: rgba(241,76,76,0.2); color: var(--err); }
  .plotter-pane { width: 42%; min-width: 260px; border-left: 1px solid var(--border); display: none; flex-direction: column; background: #181818; }
  .plotter-pane.visible { display: flex; }
  .plotter-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 8px; border-bottom: 1px solid var(--border); background: var(--panel); }
  .plotter-legend { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 8px; font-size: 11px; border-bottom: 1px solid var(--border); }
  .legend-item { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
  .legend-swatch { width: 10px; height: 10px; border-radius: 2px; }
  canvas { flex: 1; width: 100%; height: 100%; display: block; }
  .macros-bar { display: none; flex-wrap: wrap; align-items: center; gap: 4px; padding: 4px 8px; background: var(--panel); border-top: 1px solid var(--border); }
  .macros-bar.visible { display: flex; }
  .macro-chip { display: inline-flex; align-items: center; gap: 4px; background: #2d2d30; border: 1px solid var(--border); border-radius: 3px; padding: 2px 6px; font-size: 11px; }
  .macro-chip .del { cursor: pointer; color: #999; margin-left: 2px; }
  .macro-chip .del:hover { color: var(--err); }
  .tx-bar { display: flex; align-items: center; gap: 6px; padding: 5px 8px; background: var(--panel); border-top: 1px solid var(--border); }
  .tx-bar input[type="text"] { flex: 1; font-family: var(--vscode-editor-font-family, monospace); }

  /* Settings Popover Modal */
  .modal-backdrop { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.45); z-index: 50; align-items: flex-start; justify-content: center; padding-top: 28px; }
  .modal-backdrop.open { display: flex; }
  .modal { background: var(--panel); border: 1px solid var(--border); border-radius: 6px; width: min(520px, 94vw); max-height: 82vh; overflow-y: auto; box-shadow: 0 8px 28px rgba(0,0,0,0.5); padding: 12px 14px; display: flex; flex-direction: column; gap: 12px; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--border); padding-bottom: 6px; }
  .modal-head strong { font-size: 13px; }
  .sec-title { font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; opacity: 0.7; margin-bottom: 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
  .field { display: flex; flex-direction: column; gap: 3px; }
  .field label { font-size: 10px; opacity: 0.8; }
  .row-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
</style>
</head>
<body>
  <!-- Clean 2-Row Grouped Header -->
  <div class="header">
    <div class="bar">
      <span class="bar-lbl">Port</span>
      <select id="portSelect" style="min-width:220px;max-width:340px" title="Serial Port"></select>
      <button id="refreshPorts" title="Refresh Serial Ports">&#x21bb;</button>
      <span class="bar-lbl">Baud rate</span>
      <select id="baudSelect" title="Baud Rate">
        <option>9600</option><option>19200</option><option>38400</option><option>57600</option>
        <option selected>${defaultBaud}</option><option>230400</option><option>460800</option><option>921600</option>
        <option value="custom">Custom...</option>
      </select>
      <input id="customBaud" type="number" placeholder="Baud" style="width:76px;display:none" value="${defaultBaud}">
      <span class="bar-lbl">View</span>
      <select id="viewMode" title="View Mode">
        <option value="text" selected>Text</option>
        <option value="hex">Hex</option>
        <option value="mixed">Mixed</option>
      </select>
    </div>
    <div class="bar">
      <button id="connectBtn" class="primary" title="Start / Stop Monitoring">&#9654; Start Monitoring</button>
      <div class="sep"></div>
      <button id="pauseBtn" title="Pause / Resume Auto-Scroll">Pause</button>
      <button id="clearBtn" title="Clear Console">Clear</button>
      <button id="plotToggleBtn" title="Toggle Live Telemetry Plotter">Plotter</button>
      <button id="tsBtn" class="active" title="Enable / Disable Timestamps (configure format in Settings)">TS</button>
      <button id="logFileBtn" title="Stream live log to file (mirrored in panel)">Log File</button>
      <span id="pinsInline" class="row-wrap" style="display:none;gap:4px">
        <span id="ctsLed" class="led"><span class="dot"></span>CTS</span>
        <span id="dsrLed" class="led"><span class="dot"></span>DSR</span>
        <span id="dcdLed" class="led"><span class="dot"></span>DCD</span>
      </span>
      <div style="flex:1"></div>
      <button id="newTabBtn" title="Open an additional monitor tab">+ Tab</button>
      <button id="settingsBtn" title="Configure Serial, Framing, Catch, Signals & Export">&#9881; Settings</button>
    </div>
  </div>

  <!-- Optional Filter / Catch Strip (only visible when Filter or Catch is enabled) -->
  <div id="catchBar" class="sub-bar">
    <input id="filterInput" type="text" placeholder="Filter (text or /regex/)" style="width:160px">
    <input id="catchInput" type="text" placeholder="Catch/Highlight (e.g. \\t, ERR)" style="width:170px" title="Highlight & catch specific chars/patterns (supports \\t, \\r, \\n, \\xHH, or /regex/)">
    <span id="catchCount" class="badge ok" style="display:none">0</span>
    <button id="stopOnMatchBtn" title="Auto-pause scrolling when Catch pattern matches">Stop on Match</button>
  </div>

  <!-- Live File Logging Mirror Banner -->
  <div id="logBanner" class="log-banner">
    <span id="logBannerText">&#9679; Mirroring to log file...</span>
    <button id="stopLogBannerBtn">Stop Log</button>
  </div>

  <!-- Main Console + Plotter -->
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

  <!-- Macros Bar (shown when macros exist or toggled in Settings) -->
  <div class="macros-bar" id="macrosBar">
    <span style="opacity:0.7;font-size:11px">Macros:</span>
    <button id="addMacroBtn">+ Add Macro</button>
  </div>

  <!-- Compact TX Bar -->
  <div class="tx-bar">
    <select id="txMode" title="Send Mode"><option value="text" selected>Text</option><option value="hex">Hex</option></select>
    <button id="unescapeTxBtn" class="active" title="Interpret \\t, \\r, \\n, \\0, \\xHH escapes in Text mode">Esc</button>
    <select id="lineEnding" title="Line Ending"><option value="crlf" selected>CRLF</option><option value="lf">LF</option><option value="cr">CR</option><option value="none">None</option></select>
    <input id="txInput" type="text" placeholder="Send command (Up/Down history, \\t for tab) or hex bytes...">
    <button id="sendBtn" class="primary" disabled>Send</button>
  </div>

  <!-- Settings Modal Popup -->
  <div id="settingsModal" class="modal-backdrop">
    <div class="modal">
      <div class="modal-head">
        <strong>&#9881; SerialMap Settings</strong>
        <button id="closeSettingsBtn">Done</button>
      </div>

      <div>
        <div class="sec-title">Serial Parameters &amp; Bridge</div>
        <div class="grid">
          <div class="field"><label>Data Bits</label><select id="dataBits"><option value="8" selected>8</option><option value="7">7</option><option value="6">6</option><option value="5">5</option></select></div>
          <div class="field"><label>Parity</label><select id="parity"><option value="none" selected>None</option><option value="even">Even</option><option value="odd">Odd</option></select></div>
          <div class="field"><label>Stop Bits</label><select id="stopBits"><option value="1" selected>1</option><option value="1.5">1.5</option><option value="2">2</option></select></div>
          <div class="field"><label>Flow Control</label><select id="flow"><option value="none" selected>None</option><option value="rtscts">RTS/CTS</option><option value="xonxoff">XON/XOFF</option></select></div>
        </div>
        <div class="row-wrap" style="margin-top:8px">
          <button id="dtrBtn">DTR</button>
          <button id="rtsBtn">RTS</button>
          <button id="addTcpBtn">+ Add TCP Socket</button>
          <label class="chk"><input id="showPinsChk" type="checkbox"> Show CTS/DSR/DCD in toolbar</label>
        </div>
      </div>

      <div>
        <div class="sec-title">Framing, Timestamps &amp; Display</div>
        <div class="grid">
          <div class="field">
            <label>Packet Framing</label>
            <select id="framingMode">
              <option value="newline" selected>Newline</option>
              <option value="none">Raw</option>
              <option value="timeout">Timeout (40ms)</option>
              <option value="slip">SLIP (0xC0)</option>
              <option value="cobs">COBS (0x00)</option>
              <option value="stx_etx">STX / ETX</option>
              <option value="modbus_rtu">Modbus-RTU (CRC16)</option>
            </select>
          </div>
          <div class="field">
            <label>Timestamp Format</label>
            <select id="tsMode">
              <option value="wall" selected>Wall Clock</option>
              <option value="delta">Delta (ms)</option>
            </select>
          </div>
        </div>
        <div class="row-wrap" style="margin-top:10px">
          <label class="chk"><input id="showCtrlChk" type="checkbox"> Show Ctrl (&lt;TAB&gt;, &lt;CR&gt;, &lt;LF&gt;)</label>
          <label class="chk"><input id="catchChk" type="checkbox"> Filter &amp; Catch Bar</label>
          <label class="chk"><input id="echoTxChk" type="checkbox" checked> Echo TX</label>
          <label class="chk"><input id="clearOnConnChk" type="checkbox"> Clear on Connect</label>
          <label class="chk"><input id="autoReconnectChk" type="checkbox"> Auto-Reconnect</label>
          <label class="chk"><input id="showMacrosChk" type="checkbox"> Show Macros Bar</label>
        </div>
      </div>

      <div>
        <div class="sec-title">Capture &amp; Export</div>
        <div class="row-wrap">
          <button id="copyBtn">Copy Console</button>
          <button id="saveLogBtn">Save .log</button>
          <button id="saveBinBtn">Save .bin</button>
          <button id="openHexMapBtn">Open in HexMap</button>
        </div>
      </div>
    </div>
  </div>

<script nonce="${nonce}">
(function(){
  const vscode = acquireVsCodeApi();
  const el = (id) => document.getElementById(id);
  const portSelect = el('portSelect'), baudSelect = el('baudSelect'), customBaud = el('customBaud');
  const connectBtn = el('connectBtn'), sendBtn = el('sendBtn'), consoleEl = el('console');
  const dtrBtn = el('dtrBtn'), rtsBtn = el('rtsBtn');
  const ctsLed = el('ctsLed'), dsrLed = el('dsrLed'), dcdLed = el('dcdLed'), pinsInline = el('pinsInline');
  const viewMode = el('viewMode'), framingMode = el('framingMode'), tsMode = el('tsMode');
  const filterInput = el('filterInput'), catchInput = el('catchInput'), catchCountEl = el('catchCount'), catchBar = el('catchBar');
  const pauseBtn = el('pauseBtn'), plotToggleBtn = el('plotToggleBtn'), tsBtn = el('tsBtn'), logFileBtn = el('logFileBtn');
  const stopOnMatchBtn = el('stopOnMatchBtn'), unescapeTxBtn = el('unescapeTxBtn');
  const showCtrlChk = el('showCtrlChk'), catchChk = el('catchChk'), echoTxChk = el('echoTxChk');
  const clearOnConnChk = el('clearOnConnChk'), autoReconnectChk = el('autoReconnectChk');
  const showMacrosChk = el('showMacrosChk'), showPinsChk = el('showPinsChk');
  const settingsModal = el('settingsModal'), settingsBtn = el('settingsBtn');
  const logBanner = el('logBanner'), logBannerText = el('logBannerText');
  const plotterPane = el('plotterPane'), plotCanvas = el('plotCanvas'), plotLegend = el('plotLegend');
  const txInput = el('txInput'), txMode = el('txMode'), lineEnding = el('lineEnding'), macrosBar = el('macrosBar');

  let connected = false, paused = false, plotPaused = false, dtr = true, rts = true;
  let autoReconnect = false, clearOnConnect = false, echoTx = true, showCtrl = false, catchEnabled = false, unescapeTx = true, stopOnMatch = false, showMacros = false, showPins = false, tsEnabled = true;
  let savedPort = '', catchHits = 0;
  let lastTs = 0, entries = [], txHistory = [], histIdx = -1, macros = [], repeatTimers = {};
  const series = new Map();
  const COLORS = ['#4ec9b0','#ce9178','#569cd6','#dcdcaa','#c586c0','#f14c4c','#9cdcfe'];
  let colorIdx = 0;

  settingsBtn.addEventListener('click', () => settingsModal.classList.add('open'));
  el('closeSettingsBtn').addEventListener('click', () => settingsModal.classList.remove('open'));
  settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) settingsModal.classList.remove('open'); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') settingsModal.classList.remove('open'); });
  el('newTabBtn').addEventListener('click', () => vscode.postMessage({ type: 'openTab' }));

  function syncBars() {
    catchBar.classList.toggle('visible', catchEnabled);
    pinsInline.style.display = showPins ? 'inline-flex' : 'none';
    macrosBar.classList.toggle('visible', showMacros || macros.length > 0);
  }

  function renderPorts(ports) {
    const prev = portSelect.value || savedPort;
    portSelect.innerHTML = '';
    for (const p of ports) {
      const opt = document.createElement('option');
      opt.value = p.path;
      opt.textContent = p.friendlyName && p.friendlyName !== p.path ? p.path + ' - ' + p.friendlyName : p.path;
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
  tsBtn.addEventListener('click', () => {
    tsEnabled = !tsEnabled;
    tsBtn.classList.toggle('active', tsEnabled);
    vscode.postMessage({ type: 'saveSettings', settings: { tsEnabled } });
    renderAll();
  });
  lineEnding.addEventListener('change', () => vscode.postMessage({ type: 'saveSettings', settings: { lineEnding: lineEnding.value } }));
  filterInput.addEventListener('input', renderAll);

  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.classList.toggle('active', paused);
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  });
  autoReconnectChk.addEventListener('change', () => { autoReconnect = autoReconnectChk.checked; vscode.postMessage({ type: 'saveSettings', settings: { autoReconnect } }); });
  clearOnConnChk.addEventListener('change', () => { clearOnConnect = clearOnConnChk.checked; vscode.postMessage({ type: 'saveSettings', settings: { clearOnConnect } }); });
  echoTxChk.addEventListener('change', () => { echoTx = echoTxChk.checked; vscode.postMessage({ type: 'saveSettings', settings: { echoTx } }); });
  showCtrlChk.addEventListener('change', () => { showCtrl = showCtrlChk.checked; vscode.postMessage({ type: 'saveSettings', settings: { showCtrl } }); renderAll(); });
  catchChk.addEventListener('change', () => { catchEnabled = catchChk.checked; syncBars(); vscode.postMessage({ type: 'saveSettings', settings: { catchEnabled } }); renderAll(); });
  showMacrosChk.addEventListener('change', () => { showMacros = showMacrosChk.checked; syncBars(); });
  showPinsChk.addEventListener('change', () => { showPins = showPinsChk.checked; syncBars(); });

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

  el('copyBtn').addEventListener('click', () => { if (navigator.clipboard) navigator.clipboard.writeText(consoleEl.innerText || ''); });
  el('clearBtn').addEventListener('click', () => { entries = []; consoleEl.innerHTML = ''; lastTs = 0; catchHits = 0; vscode.postMessage({ type: 'clearCapture' }); });
  el('saveLogBtn').addEventListener('click', () => {
    const prevLast = lastTs;
    lastTs = 0;
    const lines = entries.map((e) => {
      const tsStr = formatTs(e.ts);
      const prefix = tsStr ? '[' + tsStr + '] ' : '';
      const dirTag = e.dir === 'tx' ? '[TX >] ' : '[RX <] ';
      const txt = showCtrl ? (e.ctrlText ?? e.plainText) : e.plainText;
      return prefix + dirTag + txt;
    });
    lastTs = prevLast;
    vscode.postMessage({ type: 'saveLog', text: lines.join('\\n') });
  });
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
    if (!catchEnabled) return true;
    const q = filterInput.value.trim();
    if (!q) return true;
    if (q.startsWith('/') && q.lastIndexOf('/') > 0) {
      const last = q.lastIndexOf('/');
      try { return new RegExp(q.slice(1, last), q.slice(last + 1)).test(str); } catch {}
    }
    return str.toLowerCase().includes(q.toLowerCase());
  }

  function formatTs(ts) {
    if (!tsEnabled) return '';
    const mode = tsMode.value;
    if (mode === 'delta') {
      const d = lastTs ? (ts - lastTs) : 0;
      lastTs = ts;
      return '+' + String(d).padStart(4, ' ') + 'ms';
    }
    const d = new Date(ts);
    const pad = (n, w) => String(n).padStart(w || 2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + pad(d.getMilliseconds(), 3);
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
    row.className = 'line ' + (e.dir === 'tx' ? 'tx' : 'rx') + (isHit ? ' matched' : '');
    const tsStr = formatTs(e.ts);
    if (tsStr) {
      const tsEl = document.createElement('span');
      tsEl.className = 'ts';
      tsEl.textContent = '[' + tsStr + ']';
      row.appendChild(tsEl);
    }
    const dirBadge = document.createElement('span');
    dirBadge.className = 'badge ' + (e.dir === 'tx' ? 'tx' : 'rx');
    dirBadge.textContent = e.dir === 'tx' ? 'TX >' : 'RX <';
    row.appendChild(dirBadge);
    if (e.crcOk !== undefined) {
      const b = document.createElement('span');
      b.className = 'badge ' + (e.crcOk ? 'ok' : 'bad');
      b.textContent = e.crcOk ? 'CRC OK' : 'CRC ERR';
      row.appendChild(b);
    }
    const body = document.createElement('span');
    const appendCtrlColored = (parent, str) => {
      const ctrlRe = /<(?:NUL|SOH|STX|ETX|EOT|ENQ|ACK|BEL|BS|TAB|LF|VT|FF|CR|SO|SI|DLE|DC1|DC2|DC3|DC4|NAK|SYN|ETB|CAN|EM|SUB|ESC|FS|GS|RS|US|DEL)>/g;
      let last = 0, cm;
      while ((cm = ctrlRe.exec(str))) {
        if (cm.index > last) parent.appendChild(document.createTextNode(str.slice(last, cm.index)));
        const tag = document.createElement('span');
        tag.className = 'ctrl-tag';
        tag.textContent = cm[0];
        parent.appendChild(tag);
        last = ctrlRe.lastIndex;
      }
      if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
    };
    if (isHit && catchRe) {
      let last = 0, m;
      while ((m = catchRe.exec(bodyText))) {
        if (m.index > last) {
          const seg = bodyText.slice(last, m.index);
          if (showCtrl && mode === 'text') appendCtrlColored(body, seg);
          else body.appendChild(document.createTextNode(seg));
        }
        const mk = document.createElement('mark');
        mk.className = 'hit';
        mk.textContent = m[0] === '\\t' ? '\\\\t' : m[0];
        body.appendChild(mk);
        last = catchRe.lastIndex;
        if (!m[0]) break;
      }
      if (last < bodyText.length) {
        const tail = bodyText.slice(last);
        if (showCtrl && mode === 'text') appendCtrlColored(body, tail);
        else body.appendChild(document.createTextNode(tail));
      }
    } else if (showCtrl && mode === 'text') {
      appendCtrlColored(body, bodyText);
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
    catchCountEl.style.display = (catchEnabled && catchInput.value) ? 'inline-block' : 'none';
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
    syncBars();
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
      tsEnabled = s.tsEnabled !== false; tsBtn.classList.toggle('active', tsEnabled);
      if (s.tsMode && (s.tsMode === 'wall' || s.tsMode === 'delta')) tsMode.value = s.tsMode;
      if (s.lineEnding) lineEnding.value = s.lineEnding;
      autoReconnect = !!s.autoReconnect; autoReconnectChk.checked = autoReconnect;
      clearOnConnect = !!s.clearOnConnect; clearOnConnChk.checked = clearOnConnect;
      echoTx = s.echoTx !== false; echoTxChk.checked = echoTx;
      showCtrl = !!s.showCtrl; showCtrlChk.checked = showCtrl;
      catchEnabled = !!s.catchEnabled; catchChk.checked = catchEnabled;
      unescapeTx = s.unescapeTx !== false; unescapeTxBtn.classList.toggle('active', unescapeTx);
      syncBars();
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
      connectBtn.innerHTML = connected ? '&#9632; Stop Monitoring' : '&#9654; Start Monitoring';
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
          catchCountEl.style.display = (catchEnabled && catchInput.value) ? 'inline-block' : 'none';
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
