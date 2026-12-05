# SerialMap — Serial, Binary & Plotter Monitor

Zero-native-dependency VS Code / Open VSX serial port monitor tailored for embedded development.

## Features
- **Port Discovery & Transport**: Lists COM / `/dev/tty*` ports with friendly USB names & VID/PID, plus a built-in `SIM:Loopback` port for offline testing. Supports custom baud rates, data bits (5–8), parity, stop bits, flow control, live **DTR/RTS** toggles, and **CTS/DSR/DCD** status indicators.
- **Display Modes**: **Text** (with ANSI SGR colors), **Hex** (16-byte offset + hex + ASCII), and **Mixed** packet view, with Wall-clock / Delta (ms) timestamps, regex/substring filter, pause auto-scroll, and clear.
- **Binary Framing**: `Raw`, `Newline`, `Timeout (ms)`, `SLIP (0xC0)`, `COBS (0x00)`, `STX/ETX`, and **Modbus-RTU** (with automatic CRC-16 verification).
- **Live Telemetry Plotter**: Real-time Canvas strip chart auto-parsing `key=val`, `>var:val` (Teleplot), and CSV numeric lines.
- **TX Bar & Macros**: Text/Hex transmit with line endings (`None`/`LF`/`CR`/`CRLF`), command history (`Up`/`Down`), and saved TX Macro buttons with optional auto-repeat.
- **Capture Export**: Save `.log` or `.bin` and one-click **Open in HexMap** (`hexviewer.hexView`).
