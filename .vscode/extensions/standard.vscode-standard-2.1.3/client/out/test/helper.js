"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.testDiagnostics = exports.getDocUri = exports.sleep = exports.activate = exports.platformEol = exports.documentEol = exports.editor = exports.doc = void 0;
const vscode = require("vscode");
const path = require("path");
const assert = require("assert");
/**
 * Activates the extension
 */
async function activate(docUri) {
    const ext = vscode.extensions.getExtension('standard.vscode-standard');
    await (ext === null || ext === void 0 ? void 0 : ext.activate());
    try {
        exports.doc = await vscode.workspace.openTextDocument(docUri);
        exports.editor = await vscode.window.showTextDocument(exports.doc);
        await sleep(5000);
    }
    catch (error) {
        console.error(error);
    }
}
exports.activate = activate;
async function sleep(ms) {
    return await new Promise((resolve) => setTimeout(resolve, ms));
}
exports.sleep = sleep;
const getDocUri = (folder, file) => {
    return vscode.Uri.file(path.resolve(__dirname, '..', '..', 'testFixture', folder, file));
};
exports.getDocUri = getDocUri;
async function testDiagnostics(docUri, expectedDiagnostics) {
    await activate(docUri);
    const actualDiagnostics = vscode.languages.getDiagnostics(docUri);
    assert.strictEqual(actualDiagnostics.length, expectedDiagnostics.length);
    expectedDiagnostics.forEach((expectedDiagnostic, index) => {
        const actualDiagnostic = actualDiagnostics[index];
        assert.strictEqual(actualDiagnostic.message, expectedDiagnostic.message);
        assert.deepEqual(actualDiagnostic.range, expectedDiagnostic.range);
        assert.strictEqual(actualDiagnostic.severity, expectedDiagnostic.severity);
    });
}
exports.testDiagnostics = testDiagnostics;
