import * as yaml from "js-yaml";
import { Parser } from "n3";
import rdf from "rdf-ext";
import { Validator } from "shacl-engine";
export const parseManifest = (text) => yaml.load(text);
const SH = "http://www.w3.org/ns/shacl#";
const type = rdf.namedNode("http://www.w3.org/1999/02/22-rdf-syntax-ns#type");
export async function validate(shapesText, dataText, base) {
  const parse = (text) => rdf.dataset(new Parser({ baseIRI: base }).parse(text));
  const [shapes, data] = [parse(shapesText), parse(dataText)];
  const uses = (p, test) => [...shapes.match(null, rdf.namedNode(SH + p))].some((q) => test(q.object));
  const targeted =
    uses("targetClass", (o) => data.match(null, type, o).size) ||
    uses("targetNode", () => true) ||
    uses("targetSubjectsOf", (o) => data.match(null, o).size) ||
    uses("targetObjectsOf", (o) => data.match(null, o).size);
  const report = await new Validator(shapes, { factory: rdf }).validate({ dataset: data });
  const name = (t) => (t ? t.value.replace(/^.*[#/](?=.)/, "") : "");
  const errors = report.results.map((r) => {
    const path = (r.path ?? []).map((s) => s.predicates.map(name).join("|")).join("/");
    return `${r.focusNode?.term?.value ?? ""} ${path}: ${r.message?.map((m) => m.value).join("; ") || name(r.constraintComponent)}`;
  });
  if (!targeted) errors.unshift("No target of these shapes matches the data, so nothing was checked.");
  return errors;
}
