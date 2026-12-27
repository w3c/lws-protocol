// Extracts the examples and contexts that catalog.yaml points at, and records
// where each came from in provenance.json.
//
//   node update.mjs          rewrite examples, contexts and provenance.json
//   node update.mjs --check  report what changed upstream; write nothing.
//                            Exits with 1 if any example or context changed.
//
// Set GITHUB_TOKEN to avoid GitHub's limit of 60 anonymous API calls an hour.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { at, catalog, edit, examplePath, examplesOf, getAt, pretty, read, readJson, sha256, write } from "./lib.mjs";

const check = process.argv.includes("--check");
const { repository, site, contexts, structures } = catalog();
const before = existsSync(at("provenance.json")) ? readJson("provenance.json") : { documents: {}, examples: {}, contexts: {} };

// Servers derive different ETags for compressed responses, so ask for none.
const identity = { "accept-encoding": "identity" };
async function get(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...identity, ...options.headers } });
  if (!response.ok && response.status !== 304) throw Error(`${response.status} ${url}`);
  return response;
}
const github = async (path) => {
  const token = process.env.GITHUB_TOKEN;
  return (await get(`https://api.github.com/repos/${repository}/${path}`, {
    headers: { accept: "application/vnd.github+json", ...(token && { authorization: `Bearer ${token}` }) },
  })).json();
};
const once = (f) => {
  const cache = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (!cache.has(key)) cache.set(key, f(...args));
    return cache.get(key);
  };
};

const pull = once(async (number) => {
  const p = await github(`pulls/${number}`);
  return { number, title: p.title, url: p.html_url, state: p.merged_at ? "merged" : p.state, head: p.head.sha };
});

/** Fetches one repository file and describes the version that was read. */
const load = once(async (doc, ref, merged = false) => {
  const isPull = ref !== "main";
  const raw = `https://raw.githubusercontent.com/${repository}/${isPull ? `refs/pull/${ref}/${merged ? "merge" : "head"}` : ref}/${doc}`;
  const response = await get(raw);
  const text = await response.text();
  const pr = isPull ? await pull(ref) : undefined;
  const [commit] = await github(`commits?per_page=1&path=${encodeURIComponent(doc)}&sha=${pr ? pr.head : ref}`);
  const info = {
    doc, ref, raw,
    etag: response.headers.get("etag"),
    sha256: sha256(text),
    commit: commit.sha,
    modified: commit.commit.committer.date,
    permalink: `https://github.com/${repository}/blob/${commit.sha}/${doc}`,
  };
  if (pr) info.pull = pr;
  else {
    // The rendered specs include these files, so the site has its own copy.
    const published = await fetch(site + doc, { method: "HEAD", headers: identity });
    if (published.ok) {
      info.published = {
        url: site + doc,
        etag: published.headers.get("etag"),
        lastModified: published.headers.get("last-modified"),
      };
    }
  }
  return { text, info };
});

const entities = { lt: "<", gt: ">", quot: '"', amp: "&" };
const decode = (html) => html.replace(/&(lt|gt|quot|amp);/g, (_, name) => entities[name]);

/** The end of the JSON value that starts at `start`, or -1. */
function endOfValue(text, start) {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return i + 1;
  }
  return -1;
}

/** The nth JSON object or array that starts a line after the text `after`. */
function extract(text, { doc, after, value = 0 }) {
  let offset = 0;
  if (after) {
    offset = text.indexOf(after);
    if (offset < 0) throw Error(`${doc}: cannot find ${JSON.stringify(after)}`);
    offset += after.length;
  }
  let rest = text.slice(offset);
  if (doc.endsWith(".html")) rest = decode(rest);
  const start = /^[ \t]*(?=[[{])/gm;
  let seen = 0;
  for (let m; (m = start.exec(rest)); ) {
    if (m[0] === "") start.lastIndex++; // zero-width match
    const from = m.index + m[0].length;
    const to = endOfValue(rest, from);
    if (to < 0) continue;
    let json;
    try { json = JSON.parse(rest.slice(from, to)); } catch { continue; }
    if (seen++ === value) return json;
    start.lastIndex = to;
  }
  throw Error(`${doc}: no JSON value ${value} after ${JSON.stringify(after)}`);
}

function buildVocabulary(text) {
  const directory = mkdtempSync(join(tmpdir(), "lws-vocab-"));
  try {
    writeFileSync(join(directory, "vocabulary.yml"), text);
    writeFileSync(join(directory, "template.html"), "<!DOCTYPE html><html><head><title></title></head><body></body></html>");
    const bin = fileURLToPath(new URL("node_modules/.bin/yml2vocab", import.meta.url));
    execFileSync(bin, ["-v", "vocabulary", "-t", "template.html", "-c"], { cwd: directory, stdio: "pipe" });
    return JSON.parse(readFileSync(join(directory, "vocabulary.context.jsonld"), "utf8"));
  } finally {
    rmSync(directory, { recursive: true });
  }
}

const after = { documents: {}, examples: {}, contexts: {} };
const files = new Map();
const keyOf = ({ doc, ref, merged }) => `${ref}${merged ? "/merge" : ""}:${doc}`;

async function fromSource(source) {
  const { text, info } = await load(source.doc, source.ref, source.merged);
  after.documents[keyOf(source)] = info;
  return extract(text, source);
}

await Promise.all(Object.entries(contexts).map(async ([name, c]) => {
  if (c.authored) return;
  const path = `contexts/${name}.jsonld`;
  let json;
  const record = { url: c.url };
  if (c.fetch) {
    const response = await get(c.fetch, { headers: { accept: "application/ld+json" } });
    json = await response.json();
    Object.assign(record, {
      fetched: c.fetch,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
    });
  } else if (c.vocabulary) {
    const { text, info } = await load(c.vocabulary.doc, c.vocabulary.ref, c.vocabulary.merged);
    after.documents[keyOf(c.vocabulary)] = info;
    json = buildVocabulary(text);
    record.document = keyOf(c.vocabulary);
  } else {
    json = await fromSource(c.source);
    record.document = keyOf(c.source);
  }
  files.set(path, pretty(json));
  after.contexts[name] = { ...record, sha256: sha256(files.get(path)) };
}));

const errors = [];
for (const s of structures) {
  const documents = {};
  for (const e of examplesOf(s)) {
    const id = `${s.id}/${e.id}`;
    try {
      const source = e.source ?? e.graft?.source;
      let json = e.json;
      if (e.source) json = await fromSource(e.source);
      if (e.of) {
        if (!documents[e.of]) throw Error(`derived from ${e.of}, which is not defined before it`);
        json = edit(documents[e.of], e);
      }
      if (e.graft) {
        const fragment = await fromSource(e.graft.source);
        json = edit(json, { set: { [e.graft.at]: getAt(fragment, e.graft.at) } });
      }
      documents[e.id] = json;
      const path = examplePath(s, e, "json");
      files.set(path, pretty(json));
      after.examples[id] = { ...(source && { document: keyOf(source) }), sha256: sha256(files.get(path)) };
    } catch (error) {
      errors.push(`${id}: ${error.message}`);
    }
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(2);
}

const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
after.documents = sorted(after.documents);
after.contexts = sorted(after.contexts);

const changed = (kind, same) =>
  [...new Set([...Object.keys(before[kind]), ...Object.keys(after[kind])])].filter(
    (k) => !same(before[kind][k], after[kind][k]));
const bySha = (a, b) => a?.sha256 === b?.sha256;
const changedDocuments = changed("documents", bySha);
const changedContent = [
  ...changed("contexts", bySha).map((k) => `context ${k}`),
  ...changed("examples", bySha).map((k) => `example ${k}`),
];

for (const k of changedDocuments) {
  const [a, b] = [before.documents[k], after.documents[k]];
  console.log(`document ${k}: ${a ? `${a.modified} ${a.commit.slice(0, 8)}` : "new"} -> ${b ? `${b.modified} ${b.commit.slice(0, 8)}` : "gone"}`);
}
for (const p of new Map(Object.values(after.documents).filter((d) => d.pull).map((d) => [d.pull.number, d.pull])).values())
  if (p.state !== "open") console.log(`pull request ${p.number} is ${p.state}: move its structures out of "Pull requests"`);
for (const line of changedContent) console.log(`changed: ${line}`);
console.log(`${changedDocuments.length} documents and ${changedContent.length} examples or contexts changed`);

if (check) process.exit(changedContent.length ? 1 : 0);
for (const [path, text] of files) write(path, text);
write("provenance.json", pretty({ checked: new Date().toISOString(), ...after }));
