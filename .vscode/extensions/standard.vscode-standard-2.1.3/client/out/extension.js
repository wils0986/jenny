"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deactivate = exports.realActivate = exports.activate = void 0;
const path = require("path");
const fs = require("fs");
const vscode_1 = require("vscode");
const node_1 = require("vscode-languageclient/node");
const vscode_uri_1 = require("vscode-uri");
const DirectoryItem = require("./utils/DirectoryItem");
const Is = require("./utils/Is");
const NoStandardLibraryRequest = require("./utils/NoStandardLibraryRequest");
const StatusNotification = require("./utils/StatusNotification");
const ValidateItem = require("./utils/ValidateItem");
const linterValues_1 = require("./linterValues");
let linterName;
const exitCalled = new node_1.NotificationType('standard/exitCalled');
function getLinterName() {
    const configuration = vscode_1.workspace.getConfiguration('standard');
    const linterNames = {
        standard: 'JavaScript Standard Style',
        semistandard: 'JavaScript Semi-Standard Style',
        standardx: 'JavaScript Standard Style with custom tweaks',
        'ts-standard': 'TypeScript Standard Style'
    };
    return linterNames[configuration.get('engine', 'standard')];
}
function pickFolder(folders, placeHolder) {
    if (folders.length === 1) {
        return Promise.resolve(folders[0]);
    }
    return vscode_1.window.showQuickPick(folders.map((folder) => {
        return {
            label: folder.name,
            description: folder.uri.fsPath,
            folder
        };
    }), { placeHolder }).then((selected) => {
        if (selected == null) {
            return undefined;
        }
        return selected.folder;
    });
}
async function enable() {
    const folders = vscode_1.workspace.workspaceFolders;
    if (folders == null) {
        await vscode_1.window.showWarningMessage(`${linterName} can only be enabled if VS Code is opened on a workspace folder.`);
        return undefined;
    }
    const disabledFolders = folders.filter((folder) => !vscode_1.workspace.getConfiguration('standard', folder.uri).get('enable', true));
    if (disabledFolders.length === 0) {
        if (folders.length === 1) {
            await vscode_1.window.showInformationMessage(`${linterName} is already enabled in the workspace.`);
        }
        else {
            await vscode_1.window.showInformationMessage(`${linterName} is already enabled on all workspace folders.`);
        }
        return;
    }
    const folder = await pickFolder(disabledFolders, `Select a workspace folder to enable ${linterName} for`);
    if (folder == null) {
        return undefined;
    }
    await vscode_1.workspace.getConfiguration('standard', folder.uri).update('enable', true);
}
async function disable() {
    const folders = vscode_1.workspace.workspaceFolders;
    if (folders == null) {
        await vscode_1.window.showErrorMessage(`${linterName} can only be disabled if VS Code is opened on a workspace folder.`);
        return undefined;
    }
    const enabledFolders = folders.filter((folder) => vscode_1.workspace.getConfiguration('standard', folder.uri).get('enable', true));
    if (enabledFolders.length === 0) {
        if (folders.length === 1) {
            await vscode_1.window.showInformationMessage(`${linterName} is already disabled in the workspace.`);
        }
        else {
            await vscode_1.window.showInformationMessage(`${linterName} is already disabled on all workspace folders.`);
        }
        return;
    }
    const folder = await pickFolder(enabledFolders, `Select a workspace folder to disable ${linterName} for`);
    if (folder == null) {
        return undefined;
    }
    await vscode_1.workspace.getConfiguration('standard', folder.uri).update('enable', false);
}
let dummyCommands;
const defaultLanguages = [
    'javascript',
    'javascriptreact',
    'typescript',
    'typescriptreact'
];
function shouldBeValidatedLanguage(config, textDocument) {
    const validate = config.get('validate', defaultLanguages);
    for (const item of validate) {
        if (Is.string(item) && item === textDocument.languageId) {
            return true;
        }
        else if (ValidateItem.is(item) &&
            item.language === textDocument.languageId) {
            return true;
        }
    }
    return false;
}
function shouldBeValidated(textDocument) {
    var _a;
    const config = vscode_1.workspace.getConfiguration('standard', textDocument.uri);
    const usePackageJson = config.get('usePackageJson', true);
    const isEnabled = config.get('enable', true);
    const isEnabledGlobally = config.get('enableGlobally', true);
    if (!isEnabled) {
        return false;
    }
    if (!isEnabledGlobally &&
        usePackageJson &&
        ((_a = vscode_1.workspace.workspaceFolders) === null || _a === void 0 ? void 0 : _a.length) === 1) {
        const workspacePath = vscode_1.workspace.workspaceFolders[0].uri.fsPath;
        const packageJsonPath = path.join(workspacePath, 'package.json');
        if (fs.existsSync(packageJsonPath)) {
            const packageJson = JSON.parse(fs.readFileSync(packageJsonPath).toString());
            if (packageJson.devDependencies != null) {
                const devDependencies = Object.keys(packageJson.devDependencies);
                const hasStandardEngineInstalled = linterValues_1.linterValues.some((engine) => {
                    return devDependencies.includes(engine);
                });
                if (hasStandardEngineInstalled) {
                    return shouldBeValidatedLanguage(config, textDocument);
                }
                return false;
            }
        }
    }
    if (isEnabledGlobally) {
        return shouldBeValidatedLanguage(config, textDocument);
    }
    return false;
}
async function activate(context) {
    let activated = false;
    let openListener = null;
    let configurationListener = null;
    function didOpenTextDocument(textDocument) {
        if (activated) {
            return;
        }
        if (shouldBeValidated(textDocument)) {
            openListener === null || openListener === void 0 ? void 0 : openListener.dispose();
            configurationListener === null || configurationListener === void 0 ? void 0 : configurationListener.dispose();
            activated = true;
            realActivate(context);
        }
    }
    async function configurationChanged() {
        if (!activated) {
            for (const textDocument of vscode_1.workspace.textDocuments) {
                if (shouldBeValidated(textDocument)) {
                    openListener === null || openListener === void 0 ? void 0 : openListener.dispose();
                    configurationListener === null || configurationListener === void 0 ? void 0 : configurationListener.dispose();
                    activated = true;
                    realActivate(context);
                    break;
                }
            }
        }
        await vscode_1.commands.executeCommand('setContext', 'standardEnabled', activated);
    }
    openListener = vscode_1.workspace.onDidOpenTextDocument(didOpenTextDocument);
    configurationListener =
        vscode_1.workspace.onDidChangeConfiguration(configurationChanged);
    const notValidating = async () => {
        return await vscode_1.window.showInformationMessage(`${linterName} is not validating any files yet.`);
    };
    dummyCommands = [
        vscode_1.commands.registerCommand('standard.executeAutofix', notValidating),
        vscode_1.commands.registerCommand('standard.showOutputChannel', notValidating)
    ];
    context.subscriptions.push(vscode_1.commands.registerCommand('standard.enable', enable), vscode_1.commands.registerCommand('standard.disable', disable));
    await configurationChanged();
}
exports.activate = activate;
function realActivate(context) {
    linterName = getLinterName();
    const statusBarItem = vscode_1.window.createStatusBarItem(vscode_1.StatusBarAlignment.Right, 0);
    let standardStatus = StatusNotification.Status.ok;
    let serverRunning = false;
    statusBarItem.text = linterName;
    statusBarItem.command = 'standard.showOutputChannel';
    function showStatusBarItem(show) {
        if (show) {
            statusBarItem.show();
        }
        else {
            statusBarItem.hide();
        }
    }
    function updateStatus(status) {
        switch (status) {
            case StatusNotification.Status.ok:
                statusBarItem.color = undefined;
                break;
            case StatusNotification.Status.warn:
                statusBarItem.color = 'yellow';
                break;
            case StatusNotification.Status.error:
                statusBarItem.color = 'darkred';
                break;
        }
        standardStatus = status;
        updateStatusBarVisibility(vscode_1.window.activeTextEditor);
    }
    function updateStatusBarVisibility(editor) {
        statusBarItem.text =
            standardStatus === StatusNotification.Status.ok
                ? linterName
                : `${linterName}!`;
        showStatusBarItem(serverRunning &&
            (standardStatus !== StatusNotification.Status.ok ||
                (editor != null &&
                    defaultLanguages.includes(editor.document.languageId))));
    }
    vscode_1.window.onDidChangeActiveTextEditor(updateStatusBarVisibility);
    updateStatusBarVisibility(vscode_1.window.activeTextEditor);
    // We need to go one level up since an extension compile the js code into the output folder.
    const serverModule = context.asAbsolutePath(path.join('server', 'out', 'server.js'));
    const debugOptions = {
        execArgv: ['--nolazy', '--inspect=6023'],
        cwd: process.cwd()
    };
    const serverOptions = {
        run: {
            module: serverModule,
            transport: node_1.TransportKind.ipc,
            options: { cwd: process.cwd() }
        },
        debug: {
            module: serverModule,
            transport: node_1.TransportKind.ipc,
            options: debugOptions
        }
    };
    let defaultErrorHandler = null;
    let serverCalledProcessExit = false;
    const packageJsonFilter = {
        scheme: 'file',
        pattern: '**/package.json'
    };
    const syncedDocuments = new Map();
    vscode_1.workspace.onDidChangeConfiguration(async () => {
        for (const textDocument of syncedDocuments.values()) {
            if (!shouldBeValidated(textDocument)) {
                syncedDocuments.delete(textDocument.uri.toString());
                await client.sendNotification(node_1.DidCloseTextDocumentNotification.type, client.code2ProtocolConverter.asCloseTextDocumentParams(textDocument));
            }
        }
        for (const textDocument of vscode_1.workspace.textDocuments) {
            if (!syncedDocuments.has(textDocument.uri.toString()) &&
                shouldBeValidated(textDocument)) {
                await client.sendNotification(node_1.DidOpenTextDocumentNotification.type, client.code2ProtocolConverter.asOpenTextDocumentParams(textDocument));
                syncedDocuments.set(textDocument.uri.toString(), textDocument);
            }
        }
    });
    const clientOptions = {
        documentSelector: [{ scheme: 'file' }, { scheme: 'untitled' }],
        diagnosticCollectionName: 'standard',
        revealOutputChannelOn: node_1.RevealOutputChannelOn.Never,
        synchronize: {
            // configurationSection: 'standard',
            fileEvents: [vscode_1.workspace.createFileSystemWatcher('**/package.json')]
        },
        initializationOptions: () => {
            const configuration = vscode_1.workspace.getConfiguration('standard');
            const folders = vscode_1.workspace.workspaceFolders;
            return {
                legacyModuleResolve: configuration != null
                    ? configuration.get('_legacyModuleResolve', false)
                    : false,
                nodePath: configuration != null
                    ? configuration.get('nodePath', undefined)
                    : undefined,
                languageIds: configuration != null
                    ? configuration.get('validate', defaultLanguages)
                    : defaultLanguages,
                workspaceFolders: folders != null ? folders.map((folder) => folder.name) : []
            };
        },
        initializationFailedHandler: (error) => {
            client.error('Server initialization failed.', error);
            client.outputChannel.show(true);
            return false;
        },
        errorHandler: {
            error: (error, message, count) => {
                return defaultErrorHandler === null || defaultErrorHandler === void 0 ? void 0 : defaultErrorHandler.error(error, message, count);
            },
            closed: () => {
                if (serverCalledProcessExit) {
                    return {
                        action: node_1.CloseAction.DoNotRestart
                    };
                }
                return defaultErrorHandler === null || defaultErrorHandler === void 0 ? void 0 : defaultErrorHandler.closed();
            }
        },
        middleware: {
            didOpen: async (document, next) => {
                if (vscode_1.languages.match(packageJsonFilter, document) >= 0 ||
                    shouldBeValidated(document)) {
                    await next(document);
                    syncedDocuments.set(document.uri.toString(), document);
                }
            },
            didChange: async (event, next) => {
                if (syncedDocuments.has(event.document.uri.toString())) {
                    await next(event);
                }
            },
            willSave: async (event, next) => {
                if (syncedDocuments.has(event.document.uri.toString())) {
                    await next(event);
                }
            },
            willSaveWaitUntil: (event, next) => {
                if (syncedDocuments.has(event.document.uri.toString())) {
                    return next(event);
                }
                else {
                    return Promise.resolve([]);
                }
            },
            didSave: async (document, next) => {
                if (syncedDocuments.has(document.uri.toString())) {
                    await next(document);
                }
            },
            didClose: async (document, next) => {
                const uri = document.uri.toString();
                if (syncedDocuments.has(uri)) {
                    syncedDocuments.delete(uri);
                    await next(document);
                }
            },
            provideCodeActions: (document, range, context, token, next) => {
                if (!syncedDocuments.has(document.uri.toString()) ||
                    context.diagnostics == null ||
                    context.diagnostics.length === 0) {
                    return [];
                }
                const standardDiagnostics = [];
                for (const diagnostic of context.diagnostics) {
                    if (diagnostic.source === 'standard') {
                        standardDiagnostics.push(diagnostic);
                    }
                }
                if (standardDiagnostics.length === 0) {
                    return [];
                }
                const newContext = Object.assign({}, context, {
                    diagnostics: standardDiagnostics
                });
                return next(document, range, newContext, token);
            },
            workspace: {
                configuration: (params, _token, _next) => {
                    var _a, _b;
                    if (params.items == null) {
                        return [];
                    }
                    const result = [];
                    for (const item of params.items) {
                        if (((item === null || item === void 0 ? void 0 : item.section) != null && item.section.length > 0) ||
                            ((_a = item.scopeUri) === null || _a === void 0 ? void 0 : _a.length) === 0) {
                            result.push(null);
                            continue;
                        }
                        const resource = client.protocol2CodeConverter.asUri(item.scopeUri);
                        const config = vscode_1.workspace.getConfiguration('standard', resource);
                        const settings = {
                            validate: false,
                            autoFix: false,
                            autoFixOnSave: false,
                            engine: config.get('engine', 'standard'),
                            usePackageJson: config.get('usePackageJson', false),
                            options: config.get('options', {}),
                            run: config.get('run', 'onType'),
                            nodePath: config.get('nodePath', undefined),
                            workingDirectory: undefined,
                            workspaceFolder: undefined,
                            library: undefined,
                            treatErrorsAsWarnings: config.get('treatErrorsAsWarnings', false)
                        };
                        const document = syncedDocuments.get(item.scopeUri);
                        if (document == null) {
                            result.push(settings);
                            continue;
                        }
                        if (config.get('enabled', true)) {
                            const validateItems = config.get('validate', defaultLanguages);
                            for (const item of validateItems) {
                                if (Is.string(item) && item === document.languageId) {
                                    settings.validate = true;
                                    if (defaultLanguages.includes(item)) {
                                        settings.autoFix = true;
                                    }
                                    break;
                                }
                                else if (ValidateItem.is(item) &&
                                    item.language === document.languageId) {
                                    settings.validate = true;
                                    settings.autoFix = (_b = item.autoFix) !== null && _b !== void 0 ? _b : false;
                                    break;
                                }
                            }
                        }
                        if (settings.validate) {
                            settings.autoFixOnSave =
                                settings.autoFix && config.get('autoFixOnSave', false);
                        }
                        const workspaceFolder = vscode_1.workspace.getWorkspaceFolder(resource);
                        if (workspaceFolder != null) {
                            settings.workspaceFolder = {
                                name: workspaceFolder.name,
                                uri: workspaceFolder.uri,
                                index: workspaceFolder.index
                            };
                        }
                        const workingDirectories = config.get('workingDirectories');
                        if (Array.isArray(workingDirectories)) {
                            let workingDirectory;
                            const workspaceFolderPath = workspaceFolder != null && workspaceFolder.uri.scheme === 'file'
                                ? workspaceFolder.uri.fsPath
                                : undefined;
                            for (const entry of workingDirectories) {
                                let directory;
                                let changeProcessCWD = false;
                                if (Is.string(entry)) {
                                    directory = entry;
                                }
                                else if (DirectoryItem.is(entry)) {
                                    directory = entry.directory;
                                    changeProcessCWD =
                                        entry.changeProcessCWD != null ? changeProcessCWD : false;
                                }
                                if (directory != null) {
                                    if (!path.isAbsolute(directory) &&
                                        workspaceFolderPath != null &&
                                        directory != null) {
                                        directory = path.join(workspaceFolderPath, directory);
                                    }
                                    else if (!path.isAbsolute(directory)) {
                                        directory = undefined;
                                    }
                                    const filePath = document.uri.scheme === 'file'
                                        ? document.uri.fsPath
                                        : undefined;
                                    if (filePath != null &&
                                        directory != null &&
                                        filePath.startsWith(directory)) {
                                        if (workingDirectory != null) {
                                            if (workingDirectory.directory.length < directory.length) {
                                                workingDirectory.directory = directory;
                                                workingDirectory.changeProcessCWD = changeProcessCWD;
                                            }
                                        }
                                        else {
                                            workingDirectory = { directory, changeProcessCWD };
                                        }
                                    }
                                }
                            }
                            settings.workingDirectory = workingDirectory;
                        }
                        result.push(settings);
                    }
                    return result;
                }
            }
        }
    };
    const client = new node_1.LanguageClient(linterName, serverOptions, clientOptions);
    client.registerProposedFeatures();
    defaultErrorHandler = client.createDefaultErrorHandler();
    const running = `${linterName} server is running.`;
    const stopped = `${linterName} server stopped.`;
    client.onDidChangeState((event) => {
        if (event.newState === node_1.State.Running) {
            client.info(running);
            statusBarItem.tooltip = running;
            serverRunning = true;
        }
        else {
            client.info(stopped);
            statusBarItem.tooltip = stopped;
            serverRunning = false;
        }
        updateStatusBarVisibility(vscode_1.window.activeTextEditor);
    });
    client
        .start()
        .then(() => {
        client.onNotification(StatusNotification.type, (params) => {
            updateStatus(params.state);
        });
        client.onNotification(exitCalled, (async (params) => {
            serverCalledProcessExit = true;
            client.error(`Server process exited with code ${params[0]}. This usually indicates a misconfigured ${linterName} setup.`, params[1]);
            await vscode_1.window.showErrorMessage(`${linterName} server shut down itself. See '${linterName}' output channel for details.`);
        }));
        client.onRequest(NoStandardLibraryRequest.type, async (params) => {
            const key = 'noStandardMessageShown';
            const state = context.globalState.get(key, {});
            const uri = vscode_uri_1.URI.parse(params.source.uri);
            const workspaceFolder = vscode_1.workspace.getWorkspaceFolder(uri);
            const config = vscode_1.workspace.getConfiguration('standard');
            const linter = config.get('engine', 'standard');
            if (workspaceFolder != null) {
                client.info([
                    '',
                    `Failed to load the ${linterName} library for the document ${uri.fsPath}`,
                    '',
                    `To use ${linterName} please install ${linterName} by running 'npm install ${linter}' in the workspace folder ${workspaceFolder.name}`,
                    `or globally using 'npm install -g ${linter}'. You need to reopen the workspace after installing ${linterName}.`,
                    '',
                    `Alternatively you can disable ${linterName} for the workspace folder ${workspaceFolder.name} by executing the 'Disable JavaScript Standard Style' command.`
                ].join('\n'));
                if (state.workspaces == null) {
                    state.workspaces = Object.create(null);
                }
                if (state.workspaces != null &&
                    !state.workspaces[workspaceFolder.uri.toString()]) {
                    state.workspaces[workspaceFolder.uri.toString()] = true;
                    client.outputChannel.show(true);
                    await context.globalState.update(key, state);
                }
            }
            else {
                client.info([
                    `Failed to load the ${linterName} library for the document ${uri.fsPath}`,
                    `To use ${linterName} for single JavaScript file install standard globally using 'npm install -g ${linter}'.`,
                    `You need to reopen VS Code after installing ${linter}.`
                ].join('\n'));
                if (state.global != null && !state.global) {
                    state.global = true;
                    client.outputChannel.show(true);
                    await context.globalState.update(key, state);
                }
            }
            return {};
        });
    })
        .catch(() => { });
    if (dummyCommands != null) {
        dummyCommands.forEach((command) => command.dispose());
        dummyCommands = null;
    }
    context.subscriptions.push(vscode_1.commands.registerCommand('standard.executeAutofix', () => {
        const textEditor = vscode_1.window.activeTextEditor;
        if (textEditor == null) {
            return undefined;
        }
        const textDocument = {
            uri: textEditor.document.uri.toString(),
            version: textEditor.document.version
        };
        const params = {
            command: 'standard.applyAutoFix',
            arguments: [textDocument]
        };
        client
            .sendRequest(node_1.ExecuteCommandRequest.type, params)
            .then(undefined, async () => {
            await vscode_1.window.showErrorMessage(`Failed to apply ${linterName} fixes to the document. Please consider opening an issue with steps to reproduce.`);
        });
    }), vscode_1.commands.registerCommand('standard.showOutputChannel', () => {
        client.outputChannel.show();
    }), statusBarItem);
}
exports.realActivate = realActivate;
function deactivate() {
    if (dummyCommands != null) {
        dummyCommands.forEach((command) => command.dispose());
    }
}
exports.deactivate = deactivate;
