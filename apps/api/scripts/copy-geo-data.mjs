import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(root, "src", "data");
const to = path.join(root, "dist", "src", "data");
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
