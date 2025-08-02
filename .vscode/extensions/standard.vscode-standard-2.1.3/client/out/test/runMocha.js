"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runMocha = void 0;
const path = require("path");
const Mocha = require("mocha");
const glob = require("glob");
async function runMocha(testName) {
    const mocha = new Mocha({
        ui: 'tdd',
        color: true
    });
    mocha.timeout(100000);
    const testsRoot = __dirname;
    return await new Promise((resolve, reject) => {
        glob(`**/${testName}.test.js`, { cwd: testsRoot }, (err, files) => {
            if (err != null) {
                return reject(err);
            }
            files.forEach(file => mocha.addFile(path.resolve(testsRoot, file)));
            try {
                mocha.run(failures => {
                    if (failures > 0) {
                        reject(new Error(`${failures} tests failed.`));
                    }
                    else {
                        resolve();
                    }
                });
            }
            catch (err) {
                console.error(err);
                reject(err);
            }
        });
    });
}
exports.runMocha = runMocha;
