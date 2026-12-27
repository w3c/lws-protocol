import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as yaml from "js-yaml";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const at = (...parts) => resolve(root, ...parts);
export const read = (path) => readFileSync(at(path), "utf8");
export const readJson = (path) => JSON.parse(read(path));
export const catalog = () => yaml.load(read("catalog.yaml"));
export const sha256 = (text) => createHash("sha256").update(text).digest("hex");
export const pretty = (value) => JSON.stringify(value, null, 2) + "\n";

export function write(path, text) {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
}

export const examplesOf = (s) => [
  ...s.passes.map((e) => ({ ...e, valid: true })),
  ...s.fails.map((e) => ({ ...e, valid: false })),
];
export const examplePath = (s, e, ext) =>
  `structures/${s.id}/examples/${e.valid ? "pass" : "fail"}-${e.id}.${ext}`;

const steps = (pointer) =>
  pointer.split("/").slice(1).map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));

export function getAt(value, pointer) {
  return steps(pointer).reduce((v, step) => {
    if (v === undefined || !(step in Object(v))) throw Error(`no ${pointer}`);
    return v[step];
  }, value);
}

/** Applies an example's `set` and `remove` edits to a copy of a document. */
export function edit(document, { set = {}, remove = [] }) {
  const copy = structuredClone(document);
  const parent = (pointer) => {
    const path = steps(pointer);
    const last = path.pop();
    return [path.reduce((v, step) => v[step], copy), last];
  };
  for (const [pointer, value] of Object.entries(set)) {
    const [target, key] = parent(pointer);
    target[key] = value;
  }
  for (const pointer of remove) {
    getAt(copy, pointer); // a removal that no longer applies is an error
    const [target, key] = parent(pointer);
    if (Array.isArray(target)) target.splice(Number(key), 1);
    else delete target[key];
  }
  return copy;
}
