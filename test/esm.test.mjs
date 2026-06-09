import { createRequire } from "node:module";
import * as lib from "../dist/index.js";

const require = createRequire(import.meta.url);
const runSuite = require("./suite.cjs");

runSuite(lib, "esm");
