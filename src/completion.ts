// src/completion.ts
import * as vscode from 'vscode';

export function registerCompletionProvider(context: vscode.ExtensionContext) {
    const provider = vscode.languages.registerCompletionItemProvider(
        'mscript',
        {
            provideCompletionItems(document, position) {
                const lineText = document.lineAt(position).text;
                const textBeforeCursor = lineText.substring(0, position.character);
                const text =document.getText();

                // 「var <識別子>」「function <識別子>」の直後なら補完を抑制
                if (/^\s*var\s+[a-zA-Z_]\w*$/.test(textBeforeCursor)) {
                    return [];
                }
                if (/^\s*function\s+[a-zA-Z_]\w*$/.test(textBeforeCursor)) {
                    return [];
                }
                if (/\s$/.test(textBeforeCursor)){
                    return [];
                }
                if (textBeforeCursor.length === 0){
                    return [];
                }

                // システム・ライブラリ関数のスニペット
                const functionsSnippets: Record<string, string> = {
                    //その他のライブラリ関数
                    print: 'print($1)$0',
                    println: 'println($1)$0',
                    printf: 'printf($1)$0',
                    input: 'input($1)$0',
                    max: 'max($1)$0',
                    min: 'min($1)$0',
                    sum: 'sum($1)$0',
                    type: 'type($1)$0',
                    int: 'int($1)$0',
                    float: 'float($1)$0',
                    string: 'string($1)$0',
                    abs: 'abs($1)$0',
                    fabs: 'abs($1)$0',
                    bool: 'bool($1)$0',
                    //list操作関数
                    append: 'append($1)$0',
                    insert: 'insert($1)$0',
                    remove: 'remove($1)$0',
                    clear: 'clear()',
                    len: 'len()',
                    trim: 'trim()',                     
                    //数学関数
                    sin: 'sin($1)$0',
                    cos: 'cos($1)$0',
                    tan: 'tan($1)$0',
                    asin: 'asin($1)$0',
                    acos: 'acos($1)$0',
                    atan: 'atan($1)$0',
                    atan2: 'atan2($1)$0',
                    sinh: 'sinh($1)$0',
                    cosh: 'cosh($1)$0',
                    tanh: 'tanh($1)$0',
                    floor: 'floor($1)$0',
                    ceil: 'ceil($1)$0',
                    round: 'round($1)$0',
                    pow: 'pow($1)$0',
                    log: 'log($1)$0',
                    log10: 'log10($1)$0',
                    exp: 'exp($1)$0',
                    sqrt: 'sqrt($1)$0',
                    cbrt: 'cbrt($1)$0',
                    hypot: 'hypot($1)$0',
                    random: 'random($1)$0',
                    srand: 'srand($1)$0',
                    //時間関数
                    time: 'time($1)$0',
                    millis: 'millis($1)$0',
                    micros: 'micros($1)$0',
                    delay: 'delay($1)$0',
                    //GPIO制御
                    pinMode: 'pinMode($1)$0',
                    digitalWrite: 'digitalWrite($1)$0',
                    analogRead: 'analogRead($1)$0',
                    digitalRead: 'digitalRead($1)$0',
                    ledcSetup: 'ledcSetup($1)$0',
                    ledcAttachPin: 'ledcAttachPin($1)$0',
                    ledcDetachPin: 'ledcDetachPin($1)$0',
                    ledcWrite: 'ledcWrite($1)$0',
                    ledcWriteTone: 'ledcWriteTone($1)$0',
                    ledcRead: 'ledcRead($1)$0',
                    ledcReadFreq: 'ledcReadFreq($1)$0',
                    Output: 'Output($1)$0',
                    high: 'high()',
                    low: 'low()',
                    toggle: 'toggle()',
                    button: 'button($1)$0',
                    onPress: 'onPress($1)$0',
                    onRelease: 'onRelease($1)$0',
                    status: 'status()',
                    PWM: 'PWM($1)$0',
                    start: 'start($1)$0',
                    temperature: 'temperature()',
                    humidity: 'humidity()',
                    //画面表示関数
                    setColor: 'setColor($1)$0',
                    textSize: 'textSize($1)$0',
                    clearScreen: 'clearScreen($1)$0',
                    fillScreen: 'fillScreen($1)$0',
                    drawLine: 'drawLine($1)$0',
                    drawPixel: 'drawPixel($1)$0',
                    drawString: 'drawString($1)$0',
                    drawRect: 'drawRect($1)$0',
                    fillRect: 'fillRect($1)$0',
                    drawCircle: 'drawCircle($1)$0',
                    fillCircle: 'fillCircle($1)$0',
                    drawTriangle: 'drawTriangle($1)$0',
                    fillTriangle: 'fillTriangle($1)$0',
                    drawVline: 'drawVline($1)$0',
                    drawHline: 'drawHline($1)$0',
                    drawEllipse: 'drawEllipse($1)$0',
                    fillEllipse: 'fillEllipse($1)$0',
                    drawRoundRect: 'drawRoundRect($1)$0',
                    fillRoundRect:'fillRoundRect($1)$0',
                    drawCircleHelper: 'drawCircleHelper($1)$0',
                    fillCircleHelper: 'fillCircleHelper($1)$0',
                    //タイマー割込み
                    timer: 'timer($1)$0',
                    setTimer: 'setTimer($1)$0',
                    stop: 'stop()',
                    resume: 'resume()',
                    //Wi-Fi通信  
                };

                // 制御構文のスニペット
                const controlFlowsSnippets: Record<string, string> = {
                    if: 'if ($1)$0',
                    for: 'for ($1; $2; $3)$0',
                    while: 'while ($1)$0',
                    repeat: 'repeat ($1)$0',
                    times: 'times ($1)$0',
                    foreach: 'foreach ($1)$0',
                };

                // スニペット化しない単純キーワード
                const keywords: string[] = [
                    'break', 'continue', 'var', 'function', 'return'
                ];

                const items: vscode.CompletionItem[] = [];

                // 関数スニペットの生成
                Object.keys(functionsSnippets).forEach(name => {
                    const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Function);
                    item.insertText = new vscode.SnippetString(functionsSnippets[name]);
                    item.detail = 'Built-in Function';
                    items.push(item);
                });
                // 制御構文スニペットの生成
                Object.keys(controlFlowsSnippets).forEach(name => {
                    const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Keyword);
                    item.insertText = new vscode.SnippetString(controlFlowsSnippets[name]);
                    item.detail = 'Control Flow';
                    items.push(item);
                });

                // キーワードの生成
                keywords.forEach(keyword => {
                    const item = new vscode.CompletionItem(keyword, vscode.CompletionItemKind.Keyword);
                    item.insertText = keyword;
                    items.push(item);
                });

                // ユーザー定義の変数の補完
                const varRegex = /\bvar\s+([a-zA-Z_]\w*)/g;
                let match;
                while ((match = varRegex.exec(text)) !== null) {
                    const varName = match[1];
                    if (!items.some(i => i.label === varName)) {
                        items.push(new vscode.CompletionItem(varName, vscode.CompletionItemKind.Variable));
                    }
                }
                
                // ユーザー定義の関数の補完
                const funcRegex = /\bfunction\s+([a-zA-Z_]\w*)/g;
                while ((match = funcRegex.exec(text)) !== null) {
                    const funcName = match[1];
                    if (!items.some(i => i.label === funcName)) {
                        const item = new vscode.CompletionItem(funcName, vscode.CompletionItemKind.Function);
                        item.insertText = new vscode.SnippetString(`${funcName}($1)$0`);
                        items.push(item);
                    }
                }

                return items;
            }
        },
        '(', '.'
    );

    context.subscriptions.push(provider);
}
