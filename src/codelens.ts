import * as vscode from 'vscode';

export class micomCodeLensProvider implements vscode.CodeLensProvider {
    onDidChangeCodeLenses?: vscode.Event<void> | undefined;

    provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
        const topOfFile = new vscode.Range(0, 0, 0, 0);

        return [
            new vscode.CodeLens(topOfFile, {
                title: "▶ マイコン に送信",
                command: "micom.sendActiveFile",
                arguments: []
            })
        ];
    }
}
