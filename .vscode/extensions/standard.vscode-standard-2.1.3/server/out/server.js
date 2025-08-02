"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const async = require("async");
const deglob = require("deglob");
const fs = require("fs");
const path = require("path");
const node_1 = require("vscode-languageserver/node");
const vscode_languageserver_protocol_1 = require("vscode-languageserver-protocol");
const vscode_languageserver_textdocument_1 = require("vscode-languageserver-textdocument");
const vscode_uri_1 = require("vscode-uri");
const CommandIds = require("./utils/CommandIds");
const Is = require("./utils/Is");
const NoConfigRequest = require("./utils/NoConfigRequest");
const NoStandardLibraryRequest = require("./utils/NoStandardLibraryRequest");
const Request = require("./utils/Request");
const StatusNotification = require("./utils/StatusNotification");
const Thenable = require("./utils/Thenable");
const ValidateNotification = require("./utils/ValidateNotification");
function isLegacyModule(module) {
    return 'parseOpts' in module;
}
function makeDiagnostic(problem, settings) {
    const message = problem.ruleId != null
        ? `${problem.message} (${problem.ruleId})`
        : `${problem.message}`;
    const startLine = Math.max(0, problem.line - 1);
    const startChar = Math.max(0, problem.column - 1);
    const endLine = problem.endLine != null ? Math.max(0, problem.endLine - 1) : startLine;
    const endChar = problem.endColumn != null ? Math.max(0, problem.endColumn - 1) : startChar;
    return {
        message,
        severity: settings.treatErrorsAsWarnings ? node_1.DiagnosticSeverity.Warning : convertSeverity(problem.severity),
        source: settings.engine,
        range: {
            start: { line: startLine, character: startChar },
            end: { line: endLine, character: endChar }
        },
        code: problem.ruleId
    };
}
function computeKey(diagnostic) {
    const range = diagnostic.range;
    return `[${range.start.line},${range.start.character},${range.end.line},${range.end.character}]-${diagnostic.code}`;
}
const codeActions = new Map();
function recordCodeAction(document, diagnostic, problem) {
    if (problem.fix == null || problem.ruleId == null) {
        return undefined;
    }
    const uri = document.uri;
    let edits = codeActions.get(uri);
    if (edits == null) {
        edits = new Map();
        codeActions.set(uri, edits);
    }
    edits.set(computeKey(diagnostic), {
        label: `Fix this ${problem.ruleId} problem`,
        documentVersion: document.version,
        ruleId: problem.ruleId,
        edit: problem.fix
    });
}
function convertSeverity(severity) {
    switch (severity) {
        // Eslint 1 is warning
        case 1:
            return node_1.DiagnosticSeverity.Warning;
        case 2:
            return node_1.DiagnosticSeverity.Error;
        default:
            return node_1.DiagnosticSeverity.Error;
    }
}
/**
 * Check if the path follows this pattern: `\\hostname\sharename`.
 *
 * @see https://msdn.microsoft.com/en-us/library/gg465305.aspx
 * @return A boolean indication if the path is a UNC path, on none-windows
 * always false.
 */
function isUNC(path) {
    if (process.platform !== 'win32') {
        // UNC is a windows concept
        return false;
    }
    if (path.length === 0 || path.length < 5) {
        // at least \\a\b
        return false;
    }
    let code = path.charCodeAt(0);
    if (code !== 92 /* CharCode.Backslash */) {
        return false;
    }
    code = path.charCodeAt(1);
    if (code !== 92 /* CharCode.Backslash */) {
        return false;
    }
    let pos = 2;
    const start = pos;
    for (; pos < path.length; pos++) {
        code = path.charCodeAt(pos);
        if (code === 92 /* CharCode.Backslash */) {
            break;
        }
    }
    if (start === pos) {
        return false;
    }
    code = path.charCodeAt(pos + 1);
    if (isNaN(code) || code === 92 /* CharCode.Backslash */) {
        return false;
    }
    return true;
}
function getFilePath(documentOrUri) {
    if (documentOrUri == null) {
        return '';
    }
    const uri = Is.string(documentOrUri)
        ? vscode_uri_1.URI.parse(documentOrUri)
        : documentOrUri;
    if (uri.scheme !== 'file') {
        return '';
    }
    return uri.fsPath;
}
const exitCalled = new node_1.NotificationType('standard/exitCalled');
const nodeExit = process.exit;
process.on('SIGINT', () => {
    const stack = new Error('stack');
    connection.sendNotification(exitCalled, [0, stack.stack])
        .finally(() => {
        setTimeout(() => {
            nodeExit(0);
        }, 1000);
    });
});
const connection = (0, node_1.createConnection)(node_1.ProposedFeatures.all, new node_1.IPCMessageReader(process), new node_1.IPCMessageWriter(process));
const documents = new node_1.TextDocuments(vscode_languageserver_textdocument_1.TextDocument);
let globalNodePath;
const path2Library = new Map();
const document2Settings = new Map();
async function resolveSettings(document) {
    const uri = document.uri;
    let resultPromise = document2Settings.get(uri);
    if (resultPromise != null) {
        return await resultPromise;
    }
    resultPromise = connection.workspace
        .getConfiguration({ scopeUri: uri, section: '' })
        .then(async (settings) => {
        var _a, _b, _c, _d, _e, _f, _g, _h;
        const uri = vscode_uri_1.URI.parse(document.uri);
        const linterNames = {
            standard: 'JavaScript Standard Style',
            semistandard: 'JavaScript Semi-Standard Style',
            standardx: 'JavaScript Standard Style with custom tweaks',
            'ts-standard': 'TypeScript Standard Style'
        };
        let linter = settings.engine;
        let linterName = linterNames[settings.engine];
        // when settings.usePackageJson is true
        // we need to do more
        const { usePackageJson } = settings;
        // when we open single file not under project,
        // that workingspaceFolder would be undefined
        if (usePackageJson &&
            settings.workspaceFolder != null &&
            settings.workspaceFolder.uri != null) {
            const pkgPath = path.join(getFilePath(settings.workspaceFolder.uri), 'package.json');
            const pkgExists = fs.existsSync(pkgPath);
            if (pkgExists) {
                const pkgStr = fs.readFileSync(pkgPath, 'utf8');
                const pkg = JSON.parse(pkgStr);
                if (((_a = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _a === void 0 ? void 0 : _a.standard) != null) {
                    linter = 'standard';
                    linterName = 'JavaScript Standard Style';
                }
                else if (((_b = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _b === void 0 ? void 0 : _b.semistandard) != null) {
                    linter = 'semistandard';
                    linterName = 'JavaScript Semi-Standard Style';
                }
                else if (((_c = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _c === void 0 ? void 0 : _c.standardx) != null) {
                    linter = 'standardx';
                    linterName = 'JavaScript Standard Style with custom tweaks';
                }
                else if (((_d = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _d === void 0 ? void 0 : _d['ts-standard']) != null) {
                    linter = 'ts-standard';
                    linterName = 'TypeScript Standard Style';
                }
                // if standard, semistandard, standardx, ts-standard config presented in package.json
                if (((_e = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _e === void 0 ? void 0 : _e.standard) != null ||
                    ((_f = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _f === void 0 ? void 0 : _f.semistandard) != null ||
                    ((_g = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _g === void 0 ? void 0 : _g.standardx) != null ||
                    ((_h = pkg === null || pkg === void 0 ? void 0 : pkg.devDependencies) === null || _h === void 0 ? void 0 : _h['ts-standard']) != null) {
                    if (pkg[linter] != null) {
                        // if [linter] presented in package.json combine the global one.
                        settings.engine = linter;
                        settings.options = Object.assign({}, settings.options, pkg[linter]);
                    }
                    else {
                        // default options to those in settings.json
                    }
                }
                else {
                    // no linter defined in package.json
                    settings.validate = false;
                    connection.console.info(`no ${linter} in package.json`);
                }
            }
        }
        let promise;
        if (uri.scheme === 'file') {
            const file = uri.fsPath;
            const directory = path.dirname(file);
            if (settings.nodePath != null) {
                promise = node_1.Files.resolve(linter, settings.nodePath, settings.nodePath, trace).then(undefined, async () => {
                    return await node_1.Files.resolve(linter, globalNodePath, directory, trace);
                });
            }
            else {
                promise = node_1.Files.resolve(linter, globalNodePath, directory, trace);
            }
        }
        else {
            promise = node_1.Files.resolve(linter, globalNodePath, settings.workspaceFolder != null
                ? settings.workspaceFolder.uri.toString()
                : undefined, trace);
        }
        return await promise.then(async (path) => {
            let library = path2Library.get(path);
            if (library == null) {
                // Need to load the library dynamically, making sure CWD is temporarily
                // set to the target workspace
                const oldCwd = process.cwd();
                if (settings.workspaceFolder != null) {
                    process.chdir(settings.workspaceFolder.uri.fsPath);
                }
                // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
                library = (await Function(`return import('file://${path.replace(/\\/g, '\\\\')}')`)()).default;
                process.chdir(oldCwd);
                if ((library === null || library === void 0 ? void 0 : library.lintText) == null) {
                    settings.validate = false;
                    connection.console.error(`The ${linterName} library loaded from ${path} doesn't export a lintText.`);
                }
                else {
                    connection.console.info(`${linterName} library loaded from: ${path}`);
                    settings.library = library;
                }
                if (library != null) {
                    path2Library.set(path, library);
                }
            }
            else {
                settings.library = library;
            }
            return settings;
        }, async () => {
            settings.validate = false;
            await connection.sendRequest(NoStandardLibraryRequest.type, {
                source: { uri: document.uri }
            });
            return settings;
        });
    });
    document2Settings.set(uri, resultPromise);
    return await resultPromise;
}
class BufferedMessageQueue {
    constructor(connection) {
        this.connection = connection;
        this.queue = [];
        this.requestHandlers = new Map();
        this.notificationHandlers = new Map();
    }
    registerRequest(type, handler, versionProvider) {
        this.connection.onRequest(type, async (params, token) => {
            return await new Promise((resolve, reject) => {
                this.queue.push({
                    method: type.method,
                    params,
                    documentVersion: versionProvider != null ? versionProvider(params) : undefined,
                    resolve,
                    reject,
                    token
                });
                this.trigger();
            });
        });
        this.requestHandlers.set(type.method, { handler, versionProvider });
    }
    registerNotification(type, handler, versionProvider) {
        connection.onNotification(type, (params) => {
            this.queue.push({
                documentVersion: versionProvider != null ? versionProvider(params) : undefined,
                method: type.method,
                params
            });
            this.trigger();
        });
        this.notificationHandlers.set(type.method, { handler, versionProvider });
    }
    addNotificationMessage(type, params, version) {
        this.queue.push({
            method: type.method,
            params,
            documentVersion: version
        });
        this.trigger();
    }
    onNotification(type, handler, versionProvider) {
        this.notificationHandlers.set(type.method, { handler, versionProvider });
    }
    trigger() {
        if (this.timer != null || this.queue.length === 0) {
            return;
        }
        this.timer = setImmediate(() => {
            this.timer = undefined;
            this.processQueue();
        });
    }
    processQueue() {
        var _a;
        const message = this.queue.shift();
        if (message == null) {
            return undefined;
        }
        if (Request.is(message)) {
            const requestMessage = message;
            if (((_a = requestMessage === null || requestMessage === void 0 ? void 0 : requestMessage.token) === null || _a === void 0 ? void 0 : _a.isCancellationRequested) != null &&
                requestMessage.token.isCancellationRequested) {
                requestMessage.reject(new node_1.ResponseError(node_1.ErrorCodes.InvalidRequest, 'Request got cancelled'));
                return undefined;
            }
            const elem = this.requestHandlers.get(requestMessage.method);
            if (elem == null) {
                return undefined;
            }
            if (elem.versionProvider != null &&
                requestMessage.documentVersion !== undefined &&
                requestMessage.documentVersion !==
                    elem.versionProvider(requestMessage.params)) {
                requestMessage.reject(new node_1.ResponseError(node_1.ErrorCodes.InvalidRequest, 'Request got cancelled'));
                return undefined;
            }
            const result = elem.handler(requestMessage.params, requestMessage.token);
            if (Thenable.is(result)) {
                result.then(value => {
                    requestMessage.resolve(value);
                }, error => {
                    requestMessage.reject(error);
                });
            }
            else {
                requestMessage.resolve(result);
            }
        }
        else {
            const notificationMessage = message;
            const elem = this.notificationHandlers.get(notificationMessage.method);
            if ((elem === null || elem === void 0 ? void 0 : elem.versionProvider) != null &&
                (notificationMessage === null || notificationMessage === void 0 ? void 0 : notificationMessage.documentVersion) !==
                    elem.versionProvider(notificationMessage.params)) {
                return undefined;
            }
            if (elem != null) {
                elem.handler(notificationMessage.params);
            }
        }
        this.trigger();
    }
}
const messageQueue = new BufferedMessageQueue(connection);
messageQueue.onNotification(ValidateNotification.type, (async (document) => {
    await validateSingle(document, true);
}), (document) => {
    return document.version;
});
// The documents manager listen for text document create, change and close on the connection
documents.listen(connection);
documents.onDidOpen(async (event) => {
    const settings = await resolveSettings(event.document);
    if (!settings.validate) {
        return undefined;
    }
    if (settings.run === 'onSave') {
        messageQueue.addNotificationMessage(ValidateNotification.type, event.document, event.document.version);
    }
});
// A text document has changed. Validate the document according the run setting.
documents.onDidChangeContent(async (event) => {
    const settings = await resolveSettings(event.document);
    if (!settings.validate || settings.run !== 'onType') {
        return;
    }
    messageQueue.addNotificationMessage(ValidateNotification.type, event.document, event.document.version);
});
function getFixes(textDocument) {
    const uri = textDocument.uri;
    const edits = codeActions.get(uri);
    function createTextEdit(editInfo) {
        var _a;
        return node_1.TextEdit.replace(node_1.Range.create(textDocument.positionAt(editInfo.edit.range[0]), textDocument.positionAt(editInfo.edit.range[1])), (_a = editInfo.edit.text) !== null && _a !== void 0 ? _a : '');
    }
    if (edits != null) {
        const fixes = new Fixes(edits);
        if (fixes.isEmpty() ||
            textDocument.version !== fixes.getDocumentVersion()) {
            return [];
        }
        return fixes.getOverlapFree().map(createTextEdit);
    }
    return [];
}
documents.onWillSaveWaitUntil(event => {
    if (event.reason === node_1.TextDocumentSaveReason.AfterDelay) {
        return [];
    }
    const document = event.document;
    return resolveSettings(document).then(settings => {
        if (!settings.autoFixOnSave) {
            return [];
        }
        // If we validate on save and want to apply fixes on will save, we need to validate the file.
        if (settings.run === 'onSave') {
            // Do not queue this since we want to get the fixes as fast as possible.
            return validateSingle(document, false).then(() => getFixes(document));
        }
        else {
            return getFixes(document);
        }
    });
});
// A text document has been saved. Validate the document according the run setting.
documents.onDidSave(async (event) => {
    const settings = await resolveSettings(event.document);
    if (!settings.validate || settings.run !== 'onSave') {
        return undefined;
    }
    messageQueue.addNotificationMessage(ValidateNotification.type, event.document, event.document.version);
});
documents.onDidClose(async (event) => {
    const settings = await resolveSettings(event.document);
    const uri = event.document.uri;
    document2Settings.delete(uri);
    codeActions.delete(uri);
    if (settings.validate) {
        await connection.sendDiagnostics({ uri, diagnostics: [] });
    }
});
function environmentChanged() {
    document2Settings.clear();
    for (const document of documents.all()) {
        messageQueue.addNotificationMessage(ValidateNotification.type, document, document.version);
    }
}
function trace(message, verbose) {
    connection.tracer.log(message, verbose);
}
connection.onInitialize(_params => {
    globalNodePath = node_1.Files.resolveGlobalNodePath();
    return {
        capabilities: {
            textDocumentSync: {
                openClose: true,
                change: node_1.TextDocumentSyncKind.Full,
                willSaveWaitUntil: true,
                save: {
                    includeText: false
                }
            },
            codeActionProvider: true,
            executeCommandProvider: {
                commands: [
                    CommandIds.applySingleFix,
                    CommandIds.applySameFixes,
                    CommandIds.applyAllFixes,
                    CommandIds.applyAutoFix
                ]
            }
        }
    };
});
connection.onInitialized((async () => {
    await connection.client.register(node_1.DidChangeConfigurationNotification.type, undefined);
    await connection.client.register(node_1.DidChangeWorkspaceFoldersNotification.type, undefined);
}));
messageQueue.registerNotification(node_1.DidChangeConfigurationNotification.type, _params => {
    environmentChanged();
});
messageQueue.registerNotification(node_1.DidChangeWorkspaceFoldersNotification.type, _params => {
    environmentChanged();
});
const singleErrorHandlers = [
    tryHandleNoConfig,
    tryHandleConfigError,
    tryHandleMissingModule,
    showErrorMessage
];
function validateSingle(document, publishDiagnostics = true) {
    // We validate document in a queue but open / close documents directly. So we need to deal with the fact that a document might be gone from the server.
    if (documents.get(document.uri) == null) {
        return Promise.resolve(undefined);
    }
    return resolveSettings(document).then(async (settings) => {
        if (!settings.validate) {
            return;
        }
        try {
            validate(document, settings, publishDiagnostics);
            await connection.sendNotification(StatusNotification.type, {
                state: StatusNotification.Status.ok
            });
        }
        catch (err) {
            let status;
            for (const handler of singleErrorHandlers) {
                status = handler(err, document, settings.library);
                if (status != null) {
                    break;
                }
            }
            status = status !== null && status !== void 0 ? status : StatusNotification.Status.error;
            await connection.sendNotification(StatusNotification.type, { state: status });
        }
    });
}
function validateMany(documents) {
    documents.forEach(document => {
        messageQueue.addNotificationMessage(ValidateNotification.type, document, document.version);
    });
}
function getMessage(err, document) {
    let result = null;
    if (typeof err.message === 'string' || err.message instanceof String) {
        result = err.message;
        result = result.replace(/\r?\n/g, ' ');
        if (/^CLI: /.test(result)) {
            result = result.substr(5);
        }
    }
    else {
        result = `An unknown error occured while validating document: ${document.uri}`;
    }
    return result;
}
function validate(document, settings, publishDiagnostics = true) {
    const uri = document.uri;
    // filename is needed,
    // or eslint processText will fail to load the plugins
    const newOptions = Object.assign(Object.create(null), { filename: uri }, settings.options);
    const content = document.getText();
    let file = getFilePath(uri);
    const cwd = process.cwd();
    try {
        if (file != null) {
            if (settings.workingDirectory != null) {
                newOptions.cwd = settings.workingDirectory.directory;
                if (settings.workingDirectory.changeProcessCWD != null &&
                    settings.workingDirectory.changeProcessCWD) {
                    process.chdir(settings.workingDirectory.directory);
                }
            }
            else if (settings.workspaceFolder != null) {
                const workspaceFolderUri = settings.workspaceFolder.uri;
                if (workspaceFolderUri.scheme === 'file') {
                    newOptions.cwd = workspaceFolderUri.fsPath;
                    process.chdir(workspaceFolderUri.fsPath);
                }
            }
            else if (settings.workspaceFolder == null && !isUNC(file)) {
                const directory = path.dirname(file);
                if (directory.length > 0) {
                    if (path.isAbsolute(directory)) {
                        newOptions.cwd = directory;
                    }
                }
            }
        }
        let deglobOpts = {};
        let opts = {};
        if (settings.library != null) {
            newOptions.filename = file;
            opts = isLegacyModule(settings.library)
                ? settings.library.parseOpts(newOptions)
                : settings.library.resolveEslintConfig(newOptions);
            deglobOpts = {
                ignore: opts.ignore,
                cwd: opts.cwd,
                configKey: settings.engine
            };
        }
        // Detect brackets in filename and folders.
        file = file.replace(/[[(.)\]]/ig, (match) => {
            if (match === '[') {
                return '[[]';
            }
            else if (match === ']') {
                return '[]]';
            }
            else {
                return match;
            }
        });
        async.waterfall([
            function (next) {
                // Clean previously computed code actions.
                codeActions.delete(uri);
                next(null);
            },
            function (next) {
                if (typeof file === 'undefined') {
                    return next(null);
                }
                deglob([file], deglobOpts, function (err, files) {
                    if (err != null) {
                        return next(err);
                    }
                    if (files.length === 1) {
                        // got a file
                        return next(null);
                    }
                    else {
                        // no file actually it's not an error, just need to stop the later.
                        return next(`${file} ignored.`);
                    }
                });
            },
            function (callback) {
                if (settings.library != null) {
                    if (!isLegacyModule(settings.library)) {
                        settings.library.lintText(content, newOptions)
                            .then(report => callback(null, report))
                            .catch(error => {
                            tryHandleMissingModule(error, document, settings.library);
                            callback(error);
                        });
                        return;
                    }
                    settings.library.lintText(content, newOptions, function (error, report) {
                        if (error != null) {
                            tryHandleMissingModule(error, document, settings.library);
                            return callback(error);
                        }
                        return callback(null, report);
                    });
                }
            },
            function (report, callback) {
                const diagnostics = [];
                if (report != null) {
                    const results = Array.isArray(report) ? report : report.results;
                    if (Array.isArray(results) &&
                        results.length > 0) {
                        const docReport = results[0];
                        if (docReport.messages != null &&
                            Array.isArray(docReport.messages)) {
                            docReport.messages.forEach(problem => {
                                if (problem != null) {
                                    const diagnostic = makeDiagnostic(problem, settings);
                                    diagnostics.push(diagnostic);
                                    if (settings.autoFix) {
                                        recordCodeAction(document, diagnostic, problem);
                                    }
                                }
                            });
                        }
                    }
                }
                if (publishDiagnostics) {
                    connection.sendDiagnostics({ uri, diagnostics }).catch(() => { });
                }
                callback(null);
            }
        ], function (err, _results) {
            if (cwd !== process.cwd()) {
                process.chdir(cwd);
            }
            if (err != null) {
                return console.log(err);
            }
        });
    }
    catch { }
}
let noConfigReported = new Map();
function isNoConfigFoundError(error) {
    const candidate = error;
    return (candidate.messageTemplate === 'no-config-found' ||
        candidate.message === 'No ESLint configuration found.');
}
function tryHandleNoConfig(error, document, library) {
    if (!isNoConfigFoundError(error)) {
        return undefined;
    }
    if (!noConfigReported.has(document.uri)) {
        connection
            .sendRequest(NoConfigRequest.type, {
            message: getMessage(error, document),
            document: {
                uri: document.uri
            }
        })
            .then(undefined, () => { });
        noConfigReported.set(document.uri, library);
    }
    return StatusNotification.Status.warn;
}
const configErrorReported = new Map();
function tryHandleConfigError(error, document, library) {
    if (error.message == null) {
        return undefined;
    }
    function handleFileName(filename) {
        if (!configErrorReported.has(filename)) {
            connection.console.error(getMessage(error, document));
            if (documents.get(vscode_uri_1.URI.file(filename).toString()) == null) {
                connection.window.showInformationMessage(getMessage(error, document));
            }
            configErrorReported.set(filename, library);
        }
        return StatusNotification.Status.warn;
    }
    let matches = /Cannot read config file:\s+(.*)\nError:\s+(.*)/.exec(error.message);
    if (matches != null && matches.length === 3) {
        return handleFileName(matches[1]);
    }
    matches = /(.*):\n\s*Configuration for rule "(.*)" is /.exec(error.message);
    if (matches != null && matches.length === 3) {
        return handleFileName(matches[1]);
    }
    matches = /Cannot find module '([^']*)'\nReferenced from:\s+(.*)/.exec(error.message);
    if (matches != null && matches.length === 3) {
        return handleFileName(matches[2]);
    }
    return undefined;
}
let missingModuleReported = new Map();
function tryHandleMissingModule(error, document, library) {
    if (error.message == null) {
        return undefined;
    }
    function handleMissingModule(plugin, module, error) {
        if (!missingModuleReported.has(plugin)) {
            const fsPath = getFilePath(document.uri);
            missingModuleReported.set(plugin, library);
            if (error.messageTemplate === 'plugin-missing') {
                connection.console.error([
                    '',
                    `${error.message.toString()}`,
                    `Happend while validating ${fsPath !== null && fsPath !== void 0 ? fsPath : document.uri}`,
                    'This can happen for a couple of reasons:',
                    '1. The plugin name is spelled incorrectly in JavaScript Standard Style configuration.',
                    `2. If JavaScript Standard Style is installed globally, then make sure ${module} is installed globally as well.`,
                    `3. If JavaScript Standard Style is installed locally, then ${module} isn't installed correctly.`
                ].join('\n'));
            }
            else {
                connection.console.error([
                    `${error.message.toString()}`,
                    `Happend while validating ${fsPath !== null && fsPath !== void 0 ? fsPath : document.uri}`
                ].join('\n'));
            }
        }
        return StatusNotification.Status.warn;
    }
    const matches = /Failed to load plugin (.*): Cannot find module (.*)/.exec(error.message);
    if (matches != null && matches.length === 3) {
        return handleMissingModule(matches[1], matches[2], error);
    }
    return undefined;
}
function showErrorMessage(error, document) {
    connection.window.showErrorMessage(getMessage(error, document));
    return StatusNotification.Status.error;
}
messageQueue.registerNotification(node_1.DidChangeWatchedFilesNotification.type, (async (params) => {
    // A .eslintrc has change. No smartness here. Simply revalidate all files.
    noConfigReported = Object.create(null);
    missingModuleReported = Object.create(null);
    for (const change of params.changes) {
        const fsPath = getFilePath(change.uri);
        if (fsPath.length === 0 || isUNC(fsPath)) {
            return undefined;
        }
        const dirname = path.dirname(fsPath);
        if (dirname.length > 0) {
            const library = configErrorReported.get(fsPath);
            if (library != null) {
                try {
                    await library.lintText('');
                    configErrorReported.delete(fsPath);
                }
                catch (error) { }
            }
        }
    }
    validateMany(documents.all());
}));
class Fixes {
    constructor(edits) {
        this.edits = edits;
    }
    static overlaps(lastEdit, newEdit) {
        return lastEdit != null && lastEdit.edit.range[1] > newEdit.edit.range[0];
    }
    isEmpty() {
        return this.edits.size === 0;
    }
    getDocumentVersion() {
        if (this.isEmpty()) {
            throw new Error('No edits recorded.');
        }
        return this.edits.values().next().value.documentVersion;
    }
    getScoped(diagnostics) {
        const result = [];
        for (const diagnostic of diagnostics) {
            const key = computeKey(diagnostic);
            const editInfo = this.edits.get(key);
            if (editInfo != null) {
                result.push(editInfo);
            }
        }
        return result;
    }
    getAllSorted() {
        const result = [];
        this.edits.forEach(value => result.push(value));
        return result.sort((a, b) => {
            const d = a.edit.range[0] - b.edit.range[0];
            if (d !== 0) {
                return d;
            }
            if (a.edit.range[1] === 0) {
                return -1;
            }
            if (b.edit.range[1] === 0) {
                return 1;
            }
            return a.edit.range[1] - b.edit.range[1];
        });
    }
    getOverlapFree() {
        const sorted = this.getAllSorted();
        if (sorted.length <= 1) {
            return sorted;
        }
        const result = [];
        let last = sorted[0];
        result.push(last);
        for (let i = 1; i < sorted.length; i++) {
            const current = sorted[i];
            if (!Fixes.overlaps(last, current)) {
                result.push(current);
                last = current;
            }
        }
        return result;
    }
}
let commands;
messageQueue.registerRequest(node_1.CodeActionRequest.type, params => {
    commands = new Map();
    const result = [];
    const uri = params.textDocument.uri;
    const edits = codeActions.get(uri);
    if (edits == null) {
        return result;
    }
    const fixes = new Fixes(edits);
    if (fixes.isEmpty()) {
        return result;
    }
    const textDocument = documents.get(uri);
    let documentVersion = -1;
    let ruleId = null;
    function createTextEdit(editInfo) {
        var _a;
        if (textDocument == null) {
            return undefined;
        }
        return node_1.TextEdit.replace(node_1.Range.create(textDocument.positionAt(editInfo.edit.range[0]), textDocument.positionAt(editInfo.edit.range[1])), (_a = editInfo.edit.text) !== null && _a !== void 0 ? _a : '');
    }
    function getLastEdit(array) {
        return array[array.length - 1];
    }
    for (const editInfo of fixes.getScoped(params.context.diagnostics)) {
        documentVersion = editInfo.documentVersion;
        ruleId = editInfo.ruleId;
        const workspaceChange = new vscode_languageserver_protocol_1.WorkspaceChange();
        if (editInfo != null) {
            workspaceChange
                .getTextEditChange({ uri, version: documentVersion })
                .add(createTextEdit(editInfo));
            commands.set(CommandIds.applySingleFix, workspaceChange);
            result.push(node_1.Command.create(editInfo.label, CommandIds.applySingleFix));
        }
    }
    if (result.length > 0) {
        const same = [];
        const all = [];
        for (const editInfo of fixes.getAllSorted()) {
            if (documentVersion === -1) {
                documentVersion = editInfo.documentVersion;
            }
            if (ruleId != null &&
                editInfo.ruleId === ruleId &&
                !Fixes.overlaps(getLastEdit(same), editInfo)) {
                same.push(editInfo);
            }
            if (!Fixes.overlaps(getLastEdit(all), editInfo)) {
                all.push(editInfo);
            }
        }
        if (same.length > 1) {
            const sameFixes = new vscode_languageserver_protocol_1.WorkspaceChange();
            const sameTextChange = sameFixes.getTextEditChange({
                uri,
                version: documentVersion
            });
            same
                .map(createTextEdit)
                .forEach(edit => sameTextChange.add(edit));
            commands.set(CommandIds.applySameFixes, sameFixes);
            result.push(node_1.Command.create(`Fix all ${ruleId} problems`, CommandIds.applySameFixes));
        }
        if (all.length > 1) {
            const allFixes = new vscode_languageserver_protocol_1.WorkspaceChange();
            const allTextChange = allFixes.getTextEditChange({
                uri,
                version: documentVersion
            });
            all
                .map(createTextEdit)
                .forEach(edit => allTextChange.add(edit));
            commands.set(CommandIds.applyAllFixes, allFixes);
            result.push(node_1.Command.create('Fix all auto-fixable problems', CommandIds.applyAllFixes));
        }
    }
    return result;
}, params => {
    const document = documents.get(params.textDocument.uri);
    return document != null ? document.version : 1;
});
function computeAllFixes(identifier) {
    const uri = identifier.uri;
    const textDocument = documents.get(uri);
    if (textDocument == null || identifier.version !== textDocument.version) {
        return undefined;
    }
    const edits = codeActions.get(uri);
    if (edits != null) {
        const fixes = new Fixes(edits);
        if (!fixes.isEmpty()) {
            return fixes.getOverlapFree().map(editInfo => {
                var _a;
                if (textDocument == null) {
                    return undefined;
                }
                return node_1.TextEdit.replace(node_1.Range.create(textDocument.positionAt(editInfo.edit.range[0]), textDocument.positionAt(editInfo.edit.range[1])), (_a = editInfo.edit.text) !== null && _a !== void 0 ? _a : '');
            });
        }
    }
    return undefined;
}
messageQueue.registerRequest(node_1.ExecuteCommandRequest.type, params => {
    let workspaceChange = new vscode_languageserver_protocol_1.WorkspaceChange();
    if (params.command === CommandIds.applyAutoFix) {
        const identifier = params.arguments[0];
        const edits = computeAllFixes(identifier);
        if (edits != null) {
            workspaceChange = new vscode_languageserver_protocol_1.WorkspaceChange();
            const textChange = workspaceChange.getTextEditChange(identifier);
            edits.forEach(edit => textChange.add(edit));
        }
    }
    else {
        workspaceChange = commands.get(params.command);
    }
    if (workspaceChange == null) {
        return {};
    }
    return connection.workspace.applyEdit(workspaceChange.edit).then(response => {
        if (!response.applied) {
            connection.console.error(`Failed to apply command: ${params.command}`);
        }
        return {};
    }, () => {
        connection.console.error(`Failed to apply command: ${params.command}`);
    });
}, params => {
    if (params.command === CommandIds.applyAutoFix) {
        if (params.arguments != null) {
            return params === null || params === void 0 ? void 0 : params.arguments[0].version;
        }
        return 1;
    }
});
connection.listen();
//# sourceMappingURL=server.js.map