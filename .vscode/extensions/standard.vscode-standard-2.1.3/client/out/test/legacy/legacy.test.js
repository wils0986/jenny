"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vscode = require("vscode");
const helper_1 = require("../helper");
test('legacy', async () => {
    const noLintErrorsUri = (0, helper_1.getDocUri)('legacy', 'no-lint-errors.js');
    const lintErrorsUri = (0, helper_1.getDocUri)('legacy', 'lint-errors.js');
    await (0, helper_1.testDiagnostics)(noLintErrorsUri, []);
    await (0, helper_1.testDiagnostics)(lintErrorsUri, [
        {
            message: 'Strings must use singlequote. (quotes)',
            range: new vscode.Range(new vscode.Position(0, 12), new vscode.Position(0, 27)),
            severity: vscode.DiagnosticSeverity.Error
        },
        {
            message: 'Extra semicolon. (semi)',
            range: new vscode.Range(new vscode.Position(0, 28), new vscode.Position(0, 29)),
            severity: vscode.DiagnosticSeverity.Error
        }
    ]);
});
