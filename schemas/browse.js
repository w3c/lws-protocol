const JSG = "https://ericprud.github.io/jsg/doc/jsg-simple.html";
const SHEX = "https://shex.js.org/packages/shex-webapp/doc/shex.html";
const ZAZUKO = "https://shacl-playground.zazuko.com/";
const NAMES = { "json-schema": "JSON Schema", jsg: "JSG", shex: "ShEx", shacl: "SHACL" };
const ORIGINS = {
  spec: ["from the spec", "an example in the spec, unchanged except for whitespace"],
  combined: ["combined", "a spec example with a fragment of another spec example put into it"],
  authored: ["not in the spec", "written for this site from the spec's prose"],
};
const MAX_QUERY = 7500; // GitHub Pages refuses URLs a little over 8000 characters

const here = (path) => new URL(path, document.baseURI).href;
// jsg-simple does not read "+" as a space.
const query = (params) => new URLSearchParams(params).toString().replaceAll("+", "%20");
const link = (page, params) => `${page}?${query(params)}`;
const manifestLink = {
  "json-schema": (m) => link(here("validate-json-schema.html"), { manifestURL: m }),
  jsg: (m) => link(JSG, { manifestURL: here(m) }),
  shex: (m) => link(SHEX, { manifestURL: here(m) }),
  shacl: (m) => link(here("validate-shacl.html"), { manifestURL: m }),
};

/** Creates an element; strings in `children` become text. */
function el(name, attributes = {}, ...children) {
  const e = document.createElement(name);
  for (const [k, v] of Object.entries(attributes)) if (v !== undefined && v !== false) e.setAttribute(k, v);
  e.append(...children.flat().filter((c) => c !== undefined && c !== false));
  return e;
}
const a = (href, text) => el("a", { href }, text);
const badge = (origin) => el("span", { class: `badge ${origin}`, title: ORIGINS[origin][1] }, ORIGINS[origin][0]);
const row = (name, ...value) => el("tr", {}, el("th", { scope: "row" }, name), el("td", {}, ...value));
const text = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw Error(`${r.status} ${path}`);
  return r.text();
};

const catalog = JSON.parse(await text("catalog.json"));
const nav = document.querySelector("nav");
const main = document.querySelector("main");

document.querySelector("#all").append("Validate everything: ",
  ...Object.keys(NAMES).flatMap((v, i) => [i ? " · " : "", a(manifestLink[v](`manifests/all.${v}.yaml`), NAMES[v])]));
document.querySelector("#legend").append(...Object.entries(ORIGINS).map(([origin, [, meaning]]) => {
  const n = catalog.structures.flatMap((s) => s.examples).filter((e) => e.origin === origin).length;
  return el("li", {}, badge(origin), ` ${meaning} (${n})`);
}));
for (const [group, members] of Map.groupBy(catalog.structures, (s) => s.group))
  nav.append(el("h3", {}, group), el("ul", {}, members.map((s) =>
    el("li", {}, a(`#${s.id}`, s.pull ? `#${s.pull} ${s.title}` : s.title)))));

function origin(s, e) {
  const by = Object.fromEntries(s.examples.map((x) => [x.id, x]));
  const rows = [row("Example", badge(e.origin), ` ${ORIGINS[e.origin][1]}`)];
  let source = e;
  if (e.of) rows.push(row("Derived from", a(`#${s.id}/${e.of}`, by[e.of].label), e.origin === "combined" ? ", with a fragment of the document below" : ""));
  if (e.origin === "authored") rows.push(row("Based on", e.basis));
  while (!source.document && source.of) source = by[source.of];
  const d = catalog.documents[source.document];
  if (!d) return rows;
  rows.push(row("Origin document", source.section ? a(source.section, d.doc) : d.doc, " (", a(d.permalink, "source as extracted"), ")"));
  if (d.pull) rows.push(row("Pull request", a(d.pull.url, `#${d.pull.number} ${d.pull.title}`), ` (${d.pull.state})`));
  rows.push(
    row("Last changed", el("time", { datetime: d.modified }, d.modified), ` in commit ${d.commit.slice(0, 8)}`),
    row("ETag of source", el("code", {}, d.etag ?? "none")));
  if (d.published) rows.push(row("Published copy", `ETag `, el("code", {}, d.published.etag ?? "none"), `, Last-Modified ${d.published.lastModified}`));
  rows.push(row("Extracted", el("time", { datetime: catalog.checked }, catalog.checked)));
  return rows;
}

function validation(s, e, schemas, json, turtle) {
  const one = {
    "json-schema": () => link(here("validate-json-schema.html"), { manifestURL: s.files["json-schema"].manifest, schemaURL: s.files["json-schema"].schema, dataURL: e.json }),
    jsg: () => {
      // Drop comments and indentation if that is what it takes to fit.
      const short = schemas.jsg.replace(/^\s*#.*\n/gm, "").replace(/ {2,}/g, " ");
      return [[schemas.jsg, json], [short, json], [short, JSON.stringify(JSON.parse(json))]]
        .map(([schema, data]) => link(JSG, { schema, data })).find((url) => url.length < MAX_QUERY);
    },
    shex: () => link(SHEX, { schemaURL: here(s.files.shex.schema), dataURL: here(e.turtle), "shape-map": e.shapeMap }),
    shacl: () => link(here("validate-shacl.html"), { manifestURL: s.files.shacl.manifest, schemaURL: s.files.shacl.schema, dataURL: e.turtle }),
  };
  return el("table", {},
    el("thead", {}, el("tr", {}, ["Language", "Schema", "Validate", "Expected"].map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, Object.entries(s.files).map(([v, f]) => {
      const single = one[v]();
      const reason = e.deviates?.[v];
      const valid = e.valid === (reason === undefined);
      return el("tr", {}, el("th", { scope: "row" }, NAMES[v]),
        el("td", {}, a(f.schema, f.schema.split("/").pop())),
        el("td", {}, single ? a(single, "this example") : "this example is too long for a link", " · ", a(manifestLink[v](f.manifest), "all examples"),
          ...(v === "shacl" ? [" · ", a(`${ZAZUKO}#${query({ page: "0", shapesGraph: schemas.shacl, shapesGraphFormat: "text/turtle", dataGraph: turtle, dataGraphFormat: "text/turtle" })}`, "Zazuko playground")] : [])),
        el("td", { class: valid ? "good" : "bad" }, valid ? "valid" : "invalid", reason ? ` — ${reason}` : ""));
    })));
}

let latest = 0;
async function show() {
  const turn = ++latest;
  const [sid, eid] = decodeURIComponent(location.hash.slice(1)).split("/");
  const s = catalog.structures.find((x) => x.id === sid) ?? catalog.structures[0];
  const e = s.examples.find((x) => x.id === eid) ?? s.examples[0];
  for (const x of nav.querySelectorAll("a"))
    x.toggleAttribute("aria-current", x.hash === `#${s.id}`);
  const need = ["jsg", "shacl"].filter((v) => s.files[v]);
  const [json, turtle, ...sources] = await Promise.all(
    [text(e.json), e.turtle && text(e.turtle), ...need.map((v) => text(s.files[v].schema))]);
  if (turn !== latest) return;
  const schemas = Object.fromEntries(need.map((v, i) => [v, sources[i]]));
  const list = (title, valid) => s.examples.some((x) => x.valid === valid) && el("div", {}, el("h3", {}, title), el("ul", { class: "examples" },
    s.examples.filter((x) => x.valid === valid).map((x) =>
      el("li", {}, el("a", { href: `#${s.id}/${x.id}`, class: x.origin, "aria-current": x === e && "true" }, x.label, " ", badge(x.origin))))));
  const notes = [s.note, s.issue && `Spec issue: ${s.issue}`, e.comment, e.issue && `Spec issue: ${e.issue}`,
    e.lost && `Lost when read as JSON-LD: ${e.lost.join(". ")}`].filter(Boolean);
  main.replaceChildren(
    el("h2", {}, s.title), el("div", {}, el("code", {}, s.mediaType)),
    ...notes.map((n) => el("p", { class: "note" }, n)),
    el("section", { class: "columns" }, [list("Valid examples", true), list("Spec examples that break the spec's rules", false)]),
    el("section", {}, el("h3", {}, `Validation: ${e.label} `, badge(e.origin)), validation(s, e, schemas, json, turtle)),
    el("section", { class: "columns" },
      el("div", {}, el("h3", {}, a(e.json, "JSON")), el("pre", { tabindex: "0" }, json)),
      el("div", {}, el("h3", {}, turtle ? [a(e.turtle, "Turtle"), ", generated from the JSON"] : "Turtle"),
        turtle ? el("pre", { tabindex: "0" }, turtle) : el("p", {}, "JSON only: no JSON-LD context is defined for this structure."))),
    el("section", {}, el("h3", {}, "Origin"), el("table", {}, el("tbody", {}, origin(s, e)))));
  document.title = `${s.title}: ${e.label} — LWS schemas and examples`;
}
addEventListener("hashchange", show);
await show();
