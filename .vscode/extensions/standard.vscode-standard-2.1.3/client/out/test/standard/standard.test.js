"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vscode = require("vscode");
const helper_1 = require("../helper");
const expectedDiagnosticsLintErrors = [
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
];
test('standard', async () => {
    const noLintErrorsUri = (0, helper_1.getDocUri)('standard', 'no-lint-errors.js');
    const lintErrorsUri = (0, helper_1.getDocUri)('standard', 'lint-errors.js');
    await (0, helper_1.testDiagnostics)(noLintErrorsUri, []);
    await (0, helper_1.testDiagnostics)(lintErrorsUri, expectedDiagnosticsLintErrors);
});
test('standard with brackets in filename and folders', async () => {
    const errorsFilenameBracketsUri = (0, helper_1.getDocUri)('standard', '[errors].js');
    const errorsFolderBracketsUri = (0, helper_1.getDocUri)('standard', '[errors]/errors.js');
    const errorsFilenameAndFolderBracketsUri = (0, helper_1.getDocUri)('standard', '[errors]/[errors].js');
    const errorsFilenameAndFolderDeepBracketsUri = (0, helper_1.getDocUri)('standard', '[errors]/[deep]/[errors].js');
    await (0, helper_1.testDiagnostics)(errorsFilenameBracketsUri, expectedDiagnosticsLintErrors);
    await (0, helper_1.testDiagnostics)(errorsFolderBracketsUri, expectedDiagnosticsLintErrors);
    await (0, helper_1.testDiagnostics)(errorsFilenameAndFolderBracketsUri, expectedDiagnosticsLintErrors);
    await (0, helper_1.testDiagnostics)(errorsFilenameAndFolderDeepBracketsUri, expectedDiagnosticsLintErrors);
});
