// Checks every example against every schema, and that each validator gives the
// verdict that catalog.yaml expects.
import { createRequire } from "node:module";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { Parser as N3Parser, Store } from "n3";
import rdf from "rdf-ext";
import { Validator as ShaclEngine } from "shacl-engine";
import ZazukoShacl from "rdf-validate-shacl";
import { read, readJson } from "./lib.mjs";

const require = createRequire(import.meta.url);
const jsgParser = require("json-grammar/lib/jsg.js");
const JsgSchema = require("json-grammar/lib/json-grammar.js");
const ShExParser = require("@shexjs/parser");
const { ShExValidator } = require("@shexjs/validator");
const { ctor: RdfJsDb } = require("@shexjs/neighborhood-rdfjs");

const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const SH = "http://www.w3.org/ns/shacl#";
const BASE = "http://base.example/";
const turtle = (path) => new N3Parser({ baseIRI: BASE }).parse(read(path));

const compile = {
  "json-schema"(path) {
    const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, strictTuples: false });
    addFormats(ajv);
    ajv.addFormat("iri", /^[a-z][a-z0-9+.-]*:[^\s<>"{}|\\^`]*$/i);
    const validate = ajv.compile(readJson(path));
    return (e) => (validate(readJson(e.json)) ? [] : validate.errors.map((x) => `${x.instancePath} ${x.message}`));
  },
  jsg(path) {
    const schema = JsgSchema(jsgParser.parse(read(path)));
    return (e) => schema.validator().validate(readJson(e.json)).map((x) => x.message ?? String(x));
  },
  shex(path) {
    const schema = ShExParser.construct(BASE).parse(read(path));
    return (e) => {
      const store = new Store(turtle(e.turtle));
      const [, node, query] = /^(?:<([^>]*)>|\{FOCUS (.*)\})@START$/.exec(e.shapeMap);
      let focus = [node];
      if (query) {
        const [p, o] = query.split(" ").map((t) => (t === "_" ? null : t.slice(1, -1)));
        focus = [...new Set(store.getSubjects(p, o, null).map((s) => (s.termType === "BlankNode" ? `_:${s.value.replace(/^_:/, "")}` : s.value)))];
      } else if (!store.countQuads(node, null, null, null)) focus = [];
      if (focus.length !== 1) throw Error(`shape map ${e.shapeMap} selects ${focus.length} nodes`);
      const results = new ShExValidator(schema, RdfJsDb(store)).validateShapeMap(
        focus.map((n) => ({ node: n, shape: schema.start === undefined ? "" : require("@shexjs/term").Start })));
      return results.filter((r) => r.status !== "conformant").map((r) => JSON.stringify(r.appinfo?.errors ?? r.appinfo));
    };
  },
  shacl(path) {
    const shapes = rdf.dataset(turtle(path));
    const engine = new ShaclEngine(shapes, { factory: rdf });
    const zazuko = new ZazukoShacl(shapes);
    return async (e) => {
      const data = rdf.dataset(turtle(e.turtle));
      let targets = 0;
      for (const { predicate, object } of shapes) {
        const p = predicate.value;
        if (p === SH + "targetClass") targets += data.match(null, rdf.namedNode(RDF_TYPE), object).size;
        if (p === SH + "targetSubjectsOf" || p === SH + "targetObjectsOf") targets += data.match(null, object).size;
      }
      if (!targets) throw Error("no SHACL target matches");
      const report = await engine.validate({ dataset: data });
      const second = await zazuko.validate(data);
      if (report.conforms !== second.conforms)
        throw Error(`shacl-engine says ${report.conforms}, rdf-validate-shacl says ${second.conforms}`);
      return report.results.map((r) => `${r.focusNode?.term?.value} ${r.path?.[0]?.predicates?.[0]?.value} ${r.constraintComponent?.value}`);
    };
  },
};

let checks = 0;
const failures = [];
for (const s of readJson("catalog.json").structures) {
  for (const [validator, { schema }] of Object.entries(s.files)) {
    let run;
    try { run = compile[validator](schema); } catch (error) {
      failures.push(`${schema}: ${error.message}`);
      continue;
    }
    for (const e of s.examples) {
      const where = `${s.id}/${e.id} ${validator}`;
      const reason = e.deviates?.[validator];
      const expected = e.valid === (reason === undefined);
      checks++;
      try {
        const errors = await run(e);
        if ((errors.length === 0) !== expected)
          failures.push(`${where}: expected ${expected ? "valid" : "invalid"}${errors.length ? `, got\n    ${errors.join("\n    ")}` : ""}`);
        if (reason === "") failures.push(`${where}: a deviation has to say why`);
      } catch (error) {
        failures.push(`${where}: ${error.message}`);
      }
    }
  }
}
for (const f of failures) console.error(`✗ ${f}`);
console.log(`${checks} checks, ${failures.length} failures`);
process.exit(failures.length ? 1 : 0);
