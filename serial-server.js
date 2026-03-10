// @ts-check
// serial-server.js

/**
 * @typedef {import("ws").WebSocket} WebSocket
 */

const WebSocketLib = require("ws");
const { SerialPort } = require("serialport");
const { ReadlineParser } = require("@serialport/parser-readline");

/** @type {import("ws").WebSocketServer} */
const wss = new WebSocketLib.Server({ port: 8081 });

console.log("Serial server started on ws://localhost:8081");

wss.on("connection", (ws) => {
  console.log("VS Code connected");

  /** @type {SerialPort | null} */
  let port = null;
  /** @type {ReadlineParser | null} */
  let parser = null;
  let writeBuffer = "";

  ws.on("message", async (msg) => {
    /** @type {{cmd: string, port?: string, baud?: number, data?: string}} */
    const data = JSON.parse(msg.toString());

    // ポート一覧
    if (data.cmd === "listPorts") {
      try {
        const ports = await SerialPort.list();
        ws.send(JSON.stringify({ event: "ports", ports }));
      } catch (err) {
        ws.send(JSON.stringify({ event: "error", message: String(err) }));
      }
      return;
    }

    // ポートを開く
    if (data.cmd === "open") {
      try {
        port = new SerialPort({
          path: data.port,
          baudRate: data.baud,
        });
        // Readline パーサーを使用して行単位でデータを受信
        parser = port.pipe(new ReadlineParser());
        parser.on("data", (line) => {
          ws.send(JSON.stringify({ event: "data", data: line }));
        });

        port.on("error", (err) => {
          ws.send(JSON.stringify({ event: "error", message: String(err) }));
        });
        // ポートが開いたときの通知
        ws.send(JSON.stringify({ event: "opened" }));
      } catch (err) {
        ws.send(JSON.stringify({ event: "error", message: String(err) }));
      }
      return;
    }

    // 書き込み（writeLine / writeRaw 相当）
    if (data.cmd === "write") {
      if (port) {
        writeBuffer += data.data;

        let idx;
        while ((idx = writeBuffer.indexOf("\n")) >= 0) {
          const line = writeBuffer.slice(0, idx + 1);
          writeBuffer = writeBuffer.slice(idx + 1);

          port.write(line, err => {
            if (err) {
              ws.send(JSON.stringify({ event: "error", message: String(err) }));
            }
          });
        }
      }
      return;
    }

    // ポートを閉じる
    if (data.cmd === "close") {
      try {
        if (port) port.close();
        ws.send(JSON.stringify({ event: "closed" }));
      } catch (err) {
        ws.send(JSON.stringify({ event: "error", message: String(err) }));
      }
      return;
    }
  });
  
  ws.on("close", () => {
    if (port && port.isOpen) {
      try {
        port.close();
      } catch {}
    }
  });
});
