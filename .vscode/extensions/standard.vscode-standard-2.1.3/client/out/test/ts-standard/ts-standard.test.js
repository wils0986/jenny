"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vscode = require("vscode");
const helper_1 = require("../helper");
test('ts-standard', async () => {
    const noLintErrorsUri = (0, helper_1.getDocUri)('ts-standard/src', 'no-lint-errors.ts');
    const lintErrorsUri = (0, helper_1.getDocUri)('ts-standard/src', 'lint-errors.ts');
    await (0, helper_1.testDiagnostics)(noLintErrorsUri, []);
    await (0, helper_1.testDiagnostics)(lintErrorsUri, [
        {
            message: 'Strings must use singlequote. (@typescript-eslint/quotes)',
            range: new vscode.Range(new vscode.Position(0, 12), new vscode.Position(0, 27)),
            severity: vscode.DiagnosticSeverity.Error
        },
        {
            message: 'Extra semicolon. (@typescript-eslint/semi)',
            range: new vscode.Range(new vscode.Position(0, 28), new vscode.Position(0, 29)),
            severity: vscode.DiagnosticSeverity.Error
        }
    ]);
});
