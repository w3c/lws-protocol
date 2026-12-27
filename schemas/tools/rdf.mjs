// Reads the JSON examples as JSON-LD and writes them as Turtle.
import jsonld from "jsonld";
import { Parser } from "n3";
import { readJson } from "./lib.mjs";

const PREFIXES = {
  lws: "https://www.w3.org/ns/lws#",
  as: "https://www.w3.org/ns/activitystreams#",
  did: "https://www.w3.org/ns/did#",
  sec: "https://w3id.org/security#",
  odrl: "http://www.w3.org/ns/odrl/2/",
  skos: "http://www.w3.org/2004/02/skos/core#",
  dcterms: "http://purl.org/dc/terms/",
  foaf: "http://xmlns.com/foaf/0.1/",
  ldp: "http://www.w3.org/ns/ldp#",
  schema: "http://schema.org/",
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
};
const { rdf, xsd } = PREFIXES;

/** The quads in a JSON document, its root node, and what was lost on the way. */
export async function toRdf(json, { base, contexts = {}, addContext }, catalogContexts) {
  const names = { ...contexts };
  for (const [name, c] of Object.entries(catalogContexts))
    if (!/-pr\d/.test(name)) names[c.url] ??= name;
  const documentLoader = async (url) => {
    if (!names[url]) throw Error(`no local copy of context ${url}`);
    return { contextUrl: null, documentUrl: url, document: readJson(`contexts/${names[url]}.jsonld`) };
  };
  if (addContext)
    json = { ...json, "@context": [].concat(json["@context"], catalogContexts[addContext].url) };
  const lost = new Set();
  const eventHandler = ({ event }) => {
    if (event.level !== "warning") return;
    const { property, type, id, value } = event.details ?? {};
    lost.add(`${event.message} ${JSON.stringify(property ?? type ?? id ?? value ?? event.details)}`);
  };
  // With a base, a type that the context does not define quietly turns into a
  // relative reference. Without one, jsonld.js reports it.
  await jsonld.expand(json, {
    base: null, documentLoader,
    eventHandler: ({ event }) => {
      if (/relative @type/i.test(event.message))
        lost.add(`Type that is not in the context, read as a relative reference: ${JSON.stringify(event.details.type)}`);
    },
  });
  const options = { base, documentLoader, eventHandler };
  const expanded = await jsonld.expand(json, options);
  const nquads = await jsonld.toRDF(json, { ...options, format: "application/n-quads" });
  return {
    quads: new Parser({ format: "N-Quads" }).parse(nquads),
    root: expanded[0]?.["@id"],
    lost: [...lost],
  };
}

/** Turtle with blank nodes nested where they are used. */
export function toTurtle(quads, { schema = PREFIXES.schema } = {}) {
  const prefixes = { ...PREFIXES, schema };
  const used = new Set();
  const iri = (value) => {
    for (const [prefix, namespace] of Object.entries(prefixes)) {
      const local = value.slice(namespace.length);
      if (value.startsWith(namespace) && /^[A-Za-z_][\w-]*$/.test(local)) {
        used.add(prefix);
        return `${prefix}:${local}`;
      }
    }
    return `<${value.replace(/[\x00-\x20<>"{}|^`\\]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}>`;
  };
  const subjects = Map.groupBy(quads, (q) => q.subject.value);
  const references = Map.groupBy(quads.filter((q) => q.object.termType === "BlankNode"), (q) => q.object.value);
  const nested = (t) => t.termType === "BlankNode" && references.get(t.value)?.length === 1;
  const term = (t, indent) => {
    if (t.termType === "NamedNode") return iri(t.value);
    if (t.termType === "BlankNode") {
      if (!nested(t)) return `_:${t.value}`;
      const own = subjects.get(t.value);
      return own ? `[\n${indent}  ${properties(own, indent + "  ")}\n${indent}]` : "[]";
    }
    const { value, language, datatype } = t;
    if (datatype.value === xsd + "integer" && /^[+-]?\d+$/.test(value)) return value;
    if (datatype.value === xsd + "boolean" && /^(true|false)$/.test(value)) return value;
    const quoted = JSON.stringify(value);
    if (language) return `${quoted}@${language}`;
    return datatype.value === xsd + "string" ? quoted : `${quoted}^^${iri(datatype.value)}`;
  };
  const properties = (own, indent) =>
    [...Map.groupBy(own, (q) => q.predicate.value)]
      .sort(([a], [b]) => (b === rdf + "type") - (a === rdf + "type"))
      .map(([p, qs]) => `${p === rdf + "type" ? "a" : iri(p)} ${qs.map((q) => term(q.object, indent)).join(", ")}`)
      .join(` ;\n${indent}`);
  const blocks = [...subjects.values()]
    .filter(([q]) => !nested(q.subject))
    .map((own) => {
      const s = own[0].subject;
      const anonymous = s.termType === "BlankNode" && !references.has(s.value);
      return `${anonymous ? "[]" : term(s, "")} ${properties(own, "  ")} .\n`;
    });
  const header = Object.entries(prefixes)
    .filter(([prefix]) => used.has(prefix))
    .map(([prefix, namespace]) => `@prefix ${prefix}: <${namespace}> .\n`);
  return `${header.join("")}\n${blocks.join("\n")}`;
}
