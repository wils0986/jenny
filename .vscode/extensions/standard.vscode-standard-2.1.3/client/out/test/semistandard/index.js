"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.run = void 0;
const runMocha_1 = require("../runMocha");
async function run() {
    return await (0, runMocha_1.runMocha)('semistandard');
}
exports.run = run;
