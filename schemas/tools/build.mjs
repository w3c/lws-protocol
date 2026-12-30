// Writes the Turtle examples, the validator manifests and catalog.json from
// catalog.yaml, provenance.json, the schemas and the JSON examples. Offline.
import { existsSync } from "node:fs";
import * as yaml from "js-yaml";
import { isomorphic } from "rdf-isomorphic";
import { Parser } from "n3";
import { at, catalog, examplePath, examplesOf, originOf, pretty, readJson, write } from "./lib.mjs";
import { toRdf, toTurtle } from "./rdf.mjs";

const { repository, site, contexts, structures } = catalog();
const provenance = readJson("provenance.json");
const manifests = { "json-schema": [], jsg: [], shex: [], shacl: [] };
const dump = (value) => yaml.dump(value, { lineWidth: -1, noRefs: true });
const out = [];
const originNote = { spec: "", combined: " [combined from spec examples]", authored: " [not in the spec]" };

for (const s of structures) {
  const examples = [];
  for (const e of examplesOf(s)) {
    const jsonPath = examplePath(s, e, "json");
    const json = readJson(jsonPath);
    const item = {
      id: e.id, label: e.label, valid: e.valid, json: jsonPath,
      comment: e.comment, issue: e.issue, basis: e.basis, of: e.of,
      origin: originOf(e), deviates: e.deviates,
    };
    const source = e.source ?? e.graft?.source;
    if (source) {
      item.document = `${source.ref}:${source.doc}`;
      if (source.url) item.section = site + source.url;
    }
    if (s.rdf) {
      const { quads, root, lost } = await toRdf(json, s.rdf, contexts);
      const v2 = quads.some((q) => q.predicate.value.startsWith("https://schema.org/"));
      const turtle = toTurtle(quads, v2 ? { schema: "https://schema.org/" } : {});
      if (!isomorphic(new Parser().parse(turtle), quads)) throw Error(`${s.id}/${e.id}: bad Turtle`);
      item.turtle = examplePath(s, e, "ttl");
      write(item.turtle, turtle);
      item.shapeMap = `${root && !root.startsWith("_:") ? `<${root}>` : e.focus ?? s.rdf.focus}@START`;
      if (lost.length) item.lost = lost;
    }
    examples.push(item);
  }

  const verdict = (e, validator) => e.valid !== (validator in (e.deviates ?? {}));
  const why = (e, validator) => e.deviates?.[validator] ?? e.comment ?? e.issue ?? e.basis;
  const nested = (validator, file) => {
    const list = (wanted) =>
      examples.filter((e) => verdict(e, validator) === wanted).map((e) => ({
        id: e.label + originNote[e.origin] + (e.valid === wanted ? "" : ` (${validator} can't tell)`),
        data: readJson(e.json),
      }));
    return [{ id: s.title, schemaURL: `../structures/${s.id}/${file}`, passes: list(true), fails: list(false) }];
  };
  const flat = (validator, file) =>
    examples.map((e) => ({
      schemaLabel: s.title,
      schemaURL: `../structures/${s.id}/${file}`,
      dataLabel: e.label + originNote[e.origin] + (e.valid === verdict(e, validator) ? "" : ` (${validator} can't tell)`),
      dataURL: `../${e.turtle}`,
      ...(validator === "shex" && { queryMap: e.shapeMap }),
      status: verdict(e, validator) ? "conformant" : "nonconformant",
      ...(why(e, validator) && { comment: why(e, validator) }),
    }));
  const own = {
    "json-schema": nested("json-schema", "schema.json"),
    jsg: nested("jsg", "schema.jsg"),
    ...(s.rdf && { shex: flat("shex", "schema.shex"), shacl: flat("shacl", "schema.shacl.ttl") }),
  };
  const files = {};
  for (const [validator, entries] of Object.entries(own)) {
    const file = entries[0].schemaURL.replace("../", "");
    if (!existsSync(at(file))) throw Error(`${file} is missing`);
    files[validator] = { schema: file, manifest: `manifests/${s.id}.${validator}.yaml` };
    write(files[validator].manifest, dump(entries));
    manifests[validator].push(...entries);
  }
  out.push({
    id: s.id, title: s.title, group: s.group, mediaType: s.mediaType, pull: s.pull,
    note: s.note, issue: s.issue, files, examples,
  });
}
for (const [validator, entries] of Object.entries(manifests))
  write(`manifests/all.${validator}.yaml`, dump(entries));
write("catalog.json", pretty({
  repository, site, checked: provenance.checked, documents: provenance.documents,
  contexts: provenance.contexts, structures: out,
}));
console.log(`${out.length} structures, ${out.flatMap((s) => s.examples).length} examples`);
