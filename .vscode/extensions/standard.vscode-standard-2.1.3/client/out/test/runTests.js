"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const path = require("path");
const fs = require("fs");
const os_1 = require("os");
const child_process_1 = require("child_process");
const test_electron_1 = require("@vscode/test-electron");
/**
 * Executes a shell command and return it as a Promise.
 * @param cmd {string}
 * @return {Promise<string>}
 */
async function execShellCommand(cmd) {
    return await new Promise((resolve, reject) => {
        (0, child_process_1.exec)(cmd, (error, stdout, stderr) => {
            if (error != null) {
                console.warn(error);
                reject(error);
            }
            else {
                resolve(stdout.length > 0 ? stdout : stderr);
            }
        });
    });
}
async function getDirectories(source) {
    return (await fs.promises.readdir(source, { withFileTypes: true }))
        .filter((dirent) => dirent.isDirectory())
        .map((dirent) => dirent.name);
}
async function main() {
    const testFixtures = await getDirectories(path.join(__dirname, '..', '..', 'testFixture'));
    for (const linter of testFixtures) {
        const extensionDevelopmentPath = path.resolve(__dirname, '..', '..', '..');
        const extensionTestsPath = path.resolve(__dirname, linter, 'index');
        const testWorkspace = path.resolve(__dirname, '..', '..', 'testFixture', linter);
        process.chdir(testWorkspace);
        await execShellCommand('npm install');
        process.chdir((0, os_1.tmpdir)());
        await (0, test_electron_1.runTests)({
            version: 'stable',
            extensionDevelopmentPath,
            extensionTestsPath,
            launchArgs: [testWorkspace, '--disable-extensions']
        });
    }
}
main().catch((err) => {
    console.error(err);
    console.error('Failed to run tests');
    process.exit(1);
});
