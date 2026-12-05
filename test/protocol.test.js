const test = require('node:test');
const assert = require('node:assert');

test('parseHexInput & formatHexDump', async () => {
  const { parseHexInput, formatHexDump } = await import('../out/protocol.js');
  const bytes = parseHexInput('01 03 00 00 00 02 C4 0B');
  assert.deepStrictEqual([...bytes], [0x01, 0x03, 0x00, 0x00, 0x00, 0x02, 0xc4, 0x0b]);
  const dump = formatHexDump(new Uint8Array([0x41, 0x42, 0x00]));
  assert.ok(dump.startsWith('000000  41 42 00'));
  assert.ok(dump.includes('|AB.|'));
});

test('parseAnsiRuns: parses SGR foreground and bold', async () => {
  const { parseAnsiRuns } = await import('../out/protocol.js');
  const runs = parseAnsiRuns('ok \x1b[1;31mERR\x1b[0m done');
  assert.strictEqual(runs.length, 3);
  assert.strictEqual(runs[1].text, 'ERR');
  assert.strictEqual(runs[1].bold, true);
  assert.strictEqual(runs[1].fg, '#f14c4c');
});

test('parseTelemetryLine: Teleplot, key=val, and CSV', async () => {
  const { parseTelemetryLine } = await import('../out/protocol.js');
  assert.deepStrictEqual(parseTelemetryLine('>sin:12.5,>cos:-3.25'), { sin: 12.5, cos: -3.25 });
  assert.deepStrictEqual(parseTelemetryLine('temp=25.4 rpm=1200'), { temp: 25.4, rpm: 1200 });
  assert.deepStrictEqual(parseTelemetryLine('1.5, 2.5, 3.5'), { ch0: 1.5, ch1: 2.5, ch2: 3.5 });
});

test('PacketFramer: newline, SLIP, COBS, STX/ETX, and Modbus-RTU CRC', async () => {
  const { PacketFramer, modbusCrc16 } = await import('../out/protocol.js');

  // Newline
  const nl = new PacketFramer('newline');
  const nlOut = [];
  nl.push(new Uint8Array(Buffer.from('hello\nwor')), (p) => nlOut.push(p));
  nl.push(new Uint8Array(Buffer.from('ld\n')), (p) => nlOut.push(p));
  assert.strictEqual(nlOut.length, 2);
  assert.strictEqual(Buffer.from(nlOut[0].data).toString(), 'hello\n');
  assert.strictEqual(Buffer.from(nlOut[1].data).toString(), 'world\n');

  // Newline idle flush for unterminated prompts/data
  nl.push(new Uint8Array(Buffer.from('rrr')), (p) => nlOut.push(p));
  await new Promise((r) => setTimeout(r, 120));
  assert.strictEqual(nlOut.length, 3);
  assert.strictEqual(Buffer.from(nlOut[2].data).toString(), 'rrr');

  // SLIP
  const slip = new PacketFramer('slip');
  const slipOut = [];
  slip.push(new Uint8Array([0xc0, 0x01, 0xdb, 0xdc, 0xdb, 0xdd, 0xc0]), (p) => slipOut.push(p));
  assert.strictEqual(slipOut.length, 1);
  assert.deepStrictEqual([...slipOut[0].data], [0x01, 0xc0, 0xdb]);

  // COBS: [0x11, 0x00, 0x22] -> [0x02, 0x11, 0x02, 0x22, 0x00]
  const cobs = new PacketFramer('cobs');
  const cobsOut = [];
  cobs.push(new Uint8Array([0x02, 0x11, 0x02, 0x22, 0x00]), (p) => cobsOut.push(p));
  assert.strictEqual(cobsOut.length, 1);
  assert.deepStrictEqual([...cobsOut[0].data], [0x11, 0x00, 0x22]);

  // STX/ETX
  const stx = new PacketFramer('stx_etx');
  const stxOut = [];
  stx.push(new Uint8Array([0xff, 0x02, 0x41, 0x42, 0x03]), (p) => stxOut.push(p));
  assert.strictEqual(stxOut.length, 1);
  assert.deepStrictEqual([...stxOut[0].data], [0x41, 0x42]);

  // Modbus RTU CRC16
  const payload = new Uint8Array([0x01, 0x03, 0x00, 0x00, 0x00, 0x02]);
  const crc = modbusCrc16(payload);
  assert.strictEqual(crc, 0x0bc4);
  const mb = new PacketFramer('modbus_rtu', 10);
  const mbOut = [];
  mb.push(new Uint8Array([0x01, 0x03, 0x00, 0x00, 0x00, 0x02, 0xc4, 0x0b]), (p) => mbOut.push(p));
  mb.flush((p) => mbOut.push(p));
  assert.strictEqual(mbOut.length, 1);
  assert.strictEqual(mbOut[0].crcOk, true);
});

test('MockSerialBackend: open, loopback write, signals, and close', async () => {
  const { MockSerialBackend } = await import('../out/backend.js');
  const b = new MockSerialBackend();
  const ports = await b.listPorts();
  assert.ok(ports.some((p) => p.path === 'SIM:Loopback'));

  const chunks = [];
  b.on('data', (d) => chunks.push(Buffer.from(d).toString('utf8')));
  await b.open({ path: 'SIM:Loopback', baudRate: 115200, dataBits: 8, parity: 'none', stopBits: '1', flowControl: 'none' });
  assert.strictEqual(b.isOpen(), true);
  await b.write(new Uint8Array(Buffer.from('PING\n')));
  assert.ok(chunks.some((c) => c === 'PING\n'));
  await b.close();
  assert.strictEqual(b.isOpen(), false);
});

test('TcpSerialBackend: connects to TCP socket, exchanges data, and closes', async () => {
  const net = require('node:net');
  const { TcpSerialBackend } = await import('../out/backend.js');
  const srv = net.createServer((sock) => {
    sock.on('data', (d) => sock.write(d));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;

  const tcp = new TcpSerialBackend();
  const rx = [];
  tcp.on('data', (d) => rx.push(Buffer.from(d).toString('utf8')));
  await tcp.open({ path: `tcp://127.0.0.1:${port}`, baudRate: 115200, dataBits: 8, parity: 'none', stopBits: '1', flowControl: 'none' });
  assert.strictEqual(tcp.isOpen(), true);
  await tcp.write(new Uint8Array(Buffer.from('HELLO_TCP\n')));
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(rx.join('').includes('HELLO_TCP\n'));
  await tcp.close();
  srv.close();
});

test('visualizeControlChars & unescapeTextInput: standard ASCII control tags and TX escapes', async () => {
  const { visualizeControlChars, unescapeTextInput } = await import('../out/protocol.js');
  assert.strictEqual(visualizeControlChars('a\tb\x00\x1b\r\n'), 'a<TAB>b<NUL><ESC><CR><LF>\n');
  assert.strictEqual(unescapeTextInput('AT\\t1\\r\\n\\x1B'), 'AT\t1\r\n\x1b');
});
