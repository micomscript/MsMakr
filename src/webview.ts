// src/webview.ts
import * as vscode from 'vscode';

export let panel: vscode.WebviewPanel | undefined;

export function openTerminalWebView(
    context: vscode.ExtensionContext,
    onMessage?: (msg: any) => void
) {
    panel = vscode.window.createWebviewPanel(
        'msmakrTerminal',
        'MsMakr Terminal',
        vscode.ViewColumn.One,
        { enableScripts: true, retainContextWhenHidden: true }
    );

    panel.webview.html = getWebviewContent();

    panel.webview.onDidReceiveMessage(message => {
        if (onMessage) {
            onMessage(message); // 拡張側に処理を委譲
        }
    });
    
    // パネルが閉じられたときの処理
    panel.onDidDispose(() => {
        panel = undefined; // パネル参照をクリア
    }, null, context.subscriptions);
}
export function postToWebView(message: any) {
    panel?.webview.postMessage(message);
}
function getWebviewContent(): string {
    return `
        <!DOCTYPE html>
        <html lang="ja">
        <head>
            <meta charset="UTF-8">
        </head>
        <body>
            <style>
                body {
                    font-family: monospace;
                    background: #111;
                    color: #0f0;
                    margin: 0;
                    height: 100vh;
                    display: flex;
                    flex-direction: column;
                }
                #terminal {
                    flex: 1;
                    overflow-y: auto;
                    border: 1px solid #2d72c0ff;
                    padding: 5px;
                    margin: 10px 0;
                    white-space: pre-wrap;
                    word-wrap: break-word;
                    font-size: var(--terminal-font-size, 14px);
                }
                #input {
                    width: 100%;
                    box-sizing: border-box;
                    padding: 5px;
                    margin-bottom: 10px;
                    border: none;
                    outline: none;
                    background: #4d4d4dff;
                    color: #0f0;
                    font-size: var(--input-font-size, 14px);
                }
                .buttons {
                    display: flex;
                    gap: 8px;
                    margin-bottom: 5px;
                }
                .buttons button {
                    width: 15%;
                    flex: 1;
                    padding-bottom: 5px;
                    display: inline-block;
                }
            </style>
            <div id="terminal"></div>
            <input id="input" type="text" />
            <div class="buttons">
                <button type="button" onclick="changeFontSize('terminal',2)">T</button>
                <button type="button" onclick="changeFontSize('terminal',-2)">t</button>
                <button type="button" onclick="changeFontSize('input',2)">I</button>
                <button type="button" onclick="changeFontSize('input',-2)">i</button>
                <button type="button" onclick="clearTerminal()">Clear</button>
            </div>
            <script>
                const commandLength = 32;
                const vscode = acquireVsCodeApi();
                const commandList = [];
                let listPoint = commandList.length;

                function changeFontSize(target, sizeChange) {
                    let element;
                    let cssVar;
                    if (target === 'terminal') {
                        element = document.getElementById('terminal');
                        cssVar = '--terminal-font-size';
                    } else if (target === 'input') {
                        element = document.getElementById('input');
                        cssVar = '--input-font-size';
                    } else {
                        return;
                    }
                    let currentSize = parseInt(getComputedStyle(element).getPropertyValue(cssVar), 10);
                    if (isNaN(currentSize))
                        currentSize = 14;
                    let newSize = currentSize + sizeChange;
                    if (newSize >= 10 && newSize <= 24) {
                        element.style.setProperty(cssVar, newSize + 'px');
                    }
                }

                function clearTerminal() {
                    const term = document.getElementById('terminal');
                    term.innerText = '';
                }

                document.addEventListener('DOMContentLoaded', () => {
                    const input = document.getElementById('input');

                    function sendCommand() {
                        const value = input.value;
                        if (value.trim() !== ''){
                            vscode.postMessage({ type: 'send', value: value });
                            commandList.push(value);
                            // 最大保存数を超えたら古いコマンドを削除
                            if (commandList.length > commandLength) {
                                commandList.shift();
                            }
                            listPoint = commandList.length;  // ポインタを最新位置に移動
                        }
                        input.value = '';
                    }

                    input.addEventListener('keydown', e => {
                        if (e.key === 'Enter') {
                            sendCommand();
                        } else if (e.key === 'ArrowUp') {
                            if (listPoint > 0){
                                listPoint--;
                                input.value = commandList[listPoint] || '';
                            }
                        } else if (e.key === 'ArrowDown') {
                            if (listPoint < commandList.length - 1){
                                listPoint++;
                                input.value = commandList[listPoint] || '';
                            } else {
                                listPoint = commandList.length;
                                input.value = '';
                            }
                        }
                    });
                });
                window.addEventListener('message', event => {
                    const msg = event.data;
                    const term = document.getElementById('terminal');
                    const line = document.createElement('div');
                    line.textContent = msg.value;
                    term.appendChild(line);
                    term.scrollTop = term.scrollHeight;
                });
            </script>
        </body>
        </html>
    `;
}
