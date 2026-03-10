// src/extension.ts
// ポート情報型
type PortInfo = {
    path: string;
    manufacturer?: string;
    serialNumber?: string;
    pnpId?: string;
    locationId?: string;
    productId?: string;
    vendorId?: string;
};

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { registerCompletionProvider } from './completion';
import { openTerminalWebView, postToWebView, panel } from './webview';
import { micomCodeLensProvider } from './codelens';
import { promises as fsPromises } from 'fs';
import WebSocket from 'ws';
import { spawn } from "child_process";
import * as net from 'net';

let serialServerProcess: import("child_process").ChildProcess | null = null;

// ★ serial-server.js を起動する関数
function waitForPort(port: number, timeout = 5000): Promise<void> {
    return new Promise((resolve, reject) => {
        const start = Date.now();

        const check = () => {
            const socket = net.createConnection(port, "127.0.0.1");
            socket.on("connect", () => {
                socket.end();
                resolve();
            });
            socket.on("error", () => {
                if (Date.now() - start > timeout) {
                    reject(new Error("Timeout waiting for serial-server.js"));
                } else {
                    setTimeout(check, 100);
                }
            });
        };

        check();
    });
}

function startSerialServer(context: vscode.ExtensionContext): Promise<void> {
    return new Promise((resolve, reject) => {
        const serverPath = path.join(
            context.extensionPath, 
            "serial-server.js"
        );

        // ★ VS Code が使っている Node を使う（VSIX で必須）
        const nodePath = process.execPath;

        serialServerProcess = spawn(nodePath, [serverPath], {
            stdio: ["ignore", "pipe", "pipe"],
        });

        // stdout をログに出す（VSIX では stderr より stdout が重要）
        serialServerProcess.stdout?.on("data", (data) => {
            const text = data.toString();
            logToOutput("[serial-server] " + text);
        });

        serialServerProcess.stderr?.on("data", (data) => {
            const text = data.toString();
            logToOutput("[serial-server ERROR] " + text);
        });

        serialServerProcess.on("error", (err) => {
            logToOutput("[serial-server SPAWN ERROR] " + err.message);
            reject(err);
        });

        serialServerProcess.on("exit", (code) => {
            logToOutput("serial-server.js 終了: " + code);
        });

        // stdout に頼らず、ポートが開くまで待つ
        waitForPort(8081)
            .then(resolve)
            .catch(reject);
    });
}

// serial-server.js を停止する関数
function stopSerialServer() {
    if (serialServerProcess) {
        serialServerProcess.kill();
        serialServerProcess = null;
    }
}


// WebSocket 接続管理
let ws: WebSocket | null = null;
let isConnected = false;
let activePortPath: string | undefined;

// ステータスバー
let statusBarItem: vscode.StatusBarItem;

// 出力ビュー
let outputChannel: vscode.OutputChannel | undefined;
let outputChannelShown = false;

// 出力ビューの導入
function setupOutputChannel() {
    if (!outputChannel) {
        outputChannel = vscode.window.createOutputChannel('Micom Output');
    }
}

// 出力ビュークリア
function outputChannelClear() {
    setupOutputChannel();
    outputChannel!.clear();
    outputChannel!.show(true);
}

// 出力ビューでテキスト表示
function logToOutput(text: string) {
    setupOutputChannel();
    outputChannel!.appendLine(text);

    if (!outputChannelShown) {
        outputChannel!.show(true);
        outputChannelShown = true;
    }
}

// ステータスバー更新
function updateStatusBar(message: string) {
    statusBarItem.text = `$(plug) Micom: ${message}`;
    statusBarItem.show();
}

// バックスペース処理
function cleanBackspace(str: string): string {
    const result: string[] = [];
    for (const c of str) {
        if (c === '\b') {
            result.pop();
        } else {
            result.push(c);
        }
    }
    return result.join('');
}

// ANSI エスケープシーケンス除去
function stripAnsi(str: string) {
    return str.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
}

// WebSocket に writeLine 相当を送る
async function writeLineWS(line: string) {
    if (!ws || !isConnected) 
        throw new Error("マイコンサーバーに未接続です");
    ws.send(JSON.stringify({ cmd: "write", data: line + "\r\n" }));
}

// WebSocket に writeRaw 相当を送る
async function writeRawWS(data: string) {
    if (!ws || !isConnected)
        throw new Error("マイコンサーバーに未接続です");
    ws.send(JSON.stringify({ cmd: "write", data }));
}

async function writeCodeWS(code: number) {
    if (!ws || !isConnected)
        throw new Error("マイコンサーバーに未接続です");
    ws.send(JSON.stringify({ cmd: "write", data: String.fromCharCode(code) }));
}

// REPL の $ プロンプトまで待つ送信
async function writeLineWSWait(line: string) {
    if (!ws || !isConnected)
        throw new Error("マイコンサーバーに未接続です");

    // 1行送る
    writeLineWS(line);
}

// Micom サーバーへ接続
export async function connectSerialPort() {
    if (ws && isConnected) {
        vscode.window.showWarningMessage("既にマイコンに接続されています");
        return;
    }

    ws = new WebSocket("ws://localhost:8081");

    ws.on("open", () => {
        ws?.send(JSON.stringify({ cmd: "listPorts" }));
    });

    ws.on("message", async (msg) => {
        const data = JSON.parse(msg.toString());

        // ポート一覧
        if (data.event === "ports") {
            const items: vscode.QuickPickItem[] = data.ports.map((p: PortInfo) => ({
                label: p.path,
                description: p.manufacturer || ""
            }));

            const selected = await vscode.window.showQuickPick(items, {
                placeHolder: "シリアルポートを選択してください"
            });

            if (!selected) {
                vscode.window.showInformationMessage("ポート選択がキャンセルされました");
                return;
            }

            activePortPath = selected.label;

            ws?.send(JSON.stringify({
                cmd: "open",
                port: selected.label,
                baud: 115200
            }));
        }

        // ポートが開いた
        if (data.event === "opened") {
            isConnected = true;
            vscode.window.showInformationMessage(`接続成功: ${activePortPath}`);
            updateStatusBar(`接続済み: ${activePortPath}`);
        }

        // データ受信
        if (data.event === "data") {
            const lines = String(data.data).split(/\r?\n/);
            for (const line of lines) {
                const cleaned = cleanBackspace(line);

                if (cleaned !== "") {
                    logToOutput(cleaned);
                    postToWebView({ type: "data", value: cleaned });
                }
            }
        }

        // エラー
        if (data.event === "error") {
            vscode.window.showErrorMessage(`サーバーエラー: ${data.message}`);
        }

        // 切断
        if (data.event === "closed") {
            isConnected = false;
            activePortPath = undefined;
            updateStatusBar("未接続");
            vscode.window.showInformationMessage("マイコンとの接続が切断されました");
        }
    });

    ws.on("close", () => {
        isConnected = false;
        activePortPath = undefined;
        updateStatusBar("未接続");
    });

    ws.on("error", (err) => {
        vscode.window.showErrorMessage(`サーバー接続エラー: ${err}`);
    });
}

// WebView → マイコン
type WebViewMessage = { type: 'send'; value: string };
export async function handleWebViewMessage(message: WebViewMessage) {
    if (message.type !== 'send') 
        return;
    if (!isConnected) {
        vscode.window.showWarningMessage('マイコンが接続されていません');
        vscode.window.showWarningMessage('マイコンと接続し再度実行してください');
        connectSerialPort();
        return;
    }

    try {
        await writeLineWSWait(message.value);
        vscode.window.showInformationMessage(`送信成功: ${message.value}`);
    } catch (err: any) {
        vscode.window.showErrorMessage(`送信エラー: ${err.message}`);
    }
}

// アクティブファイル送信
export async function sendActiveFile() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        vscode.window.showWarningMessage('アクティブなエディタがありません');
        return;
    }
    const uri = editor.document.uri;
    await sendToMicom(uri);
}

// ファイル送信
export async function sendToMicom(uri: vscode.Uri) {
    if (!uri?.fsPath) {
        vscode.window.showWarningMessage('ファイルが選択されていません');
        return;
    }
    if (!isConnected) {
        vscode.window.showWarningMessage('マイコンが接続されていません');
        vscode.window.showWarningMessage('マイコンと接続し再度実行してください');
        connectSerialPort();
        return;
    }

    try {
        const fileContent = await fsPromises.readFile(uri.fsPath, 'utf8');
        const lines = fileContent.split(/\r?\n/);

        for (const line of lines) {
            if (line.trim() === '')
                continue;
            await writeLineWSWait(line);
        }

        await writeRawWS("\r\n");
        vscode.window.showInformationMessage('送信完了');
    } catch (err: any) {
        vscode.window.showErrorMessage(`送信エラー: ${err.message}`);
    }
}

// 保存
export async function saveToMicom(uri: vscode.Uri) {
    if (!uri?.fsPath) {
        vscode.window.showWarningMessage('ファイルが選択されていません');
        return;
    }
    if (!isConnected) {
        vscode.window.showWarningMessage('マイコンが接続されていません');
        vscode.window.showWarningMessage('マイコンと接続し再度実行してください');
        connectSerialPort();
        return;
    }

    try {
        const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
        const relativePath = workspaceFolder
            ? path.relative(workspaceFolder.uri.fsPath, uri.fsPath)
            : path.basename(uri.fsPath);

        const micomPath = "/" + relativePath.replace(/\\/g, "/");

        const fileContent = await fsPromises.readFile(uri.fsPath, 'utf8');
        const lines = fileContent.split(/\r?\n/);

        await writeLineWSWait(`save "${micomPath}"`);
        for (const line of lines) {
            if (line.trim() === '') continue;
            await writeLineWSWait(line);
        }
        await writeLineWSWait(';');
        await writeLineWSWait(`load "${micomPath}"`);

        vscode.window.showInformationMessage(`保存完了: ${micomPath}`);
    } catch (err: any) {
        vscode.window.showErrorMessage(`送信エラー: ${err.message}`);
    }
}

// 切断
export async function disconnectSerialPort() {
    if (!isConnected) {
        vscode.window.showWarningMessage('現在接続されているマイコンはありません。');
        return;
    }

    ws?.send(JSON.stringify({ cmd: "close" }));
    ws?.close();

    isConnected = false;
    activePortPath = undefined;

    updateStatusBar("未接続");
    vscode.window.showInformationMessage("マイコンとの接続を切断しました");
}

// 拡張機能の有効化
export function activate(context: vscode.ExtensionContext) {
    startSerialServer(context);
	
    const output = vscode.window.createOutputChannel("msMakr");
    output.appendLine("msMakr extension is now active.");

	console.log('Extension "mycode-w2417111" is now active!');

    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    updateStatusBar('未接続');
    context.subscriptions.push(statusBarItem);

    context.subscriptions.push(
        vscode.commands.registerCommand('micom.connect', connectSerialPort),
        vscode.commands.registerCommand('micom.disconnect', disconnectSerialPort),
        vscode.commands.registerCommand('micom.sendFile', sendToMicom),
        vscode.commands.registerCommand('micom.sendActiveFile', sendActiveFile),
        vscode.commands.registerCommand('micom.saveFile', saveToMicom),
        vscode.commands.registerCommand('msMakr.clearOutput', outputChannelClear),
        vscode.commands.registerCommand('msMakr.openTerminal', () => {
            openTerminalWebView(context, handleWebViewMessage);
        })
    );

    registerCompletionProvider(context);

    vscode.languages.registerCodeLensProvider(
        { scheme: 'file', language: 'mscript' },
        new micomCodeLensProvider()
    );
}

// 非アクティブ化
export async function deactivate() {
    if (isConnected) {
        disconnectSerialPort();
    }
	stopSerialServer();
}
