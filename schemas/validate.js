// Shared by validate-json-schema.html and validate-shacl.html.
//
//   ?manifestURL=  a YAML or JSON manifest, in either of these forms:
//     jsg-simple:  [{ id, schema | schemaURL, passes: [{ id, data }], fails: [...] }]
//     shex-webapp: [{ schemaLabel, schema | schemaURL, dataLabel, data | dataURL,
//                     status: conformant | nonconformant, comment }]
//   ?schemaURL= &dataURL=, or ?schema= &data=  one example to open.
//
// URLs in a manifest are relative to the manifest, others to this page.
const $ = (selector) => document.querySelector(selector);
const load = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${response.status} ${url}`);
  return response.text();
};
const show = (value) => (typeof value === "string" ? value : JSON.stringify(value, null, 2));

function entries(manifest, base) {
  const url = (u) => u && new URL(u, base).href;
  return manifest.flatMap((m) => {
    const schema = { schema: m.schema, schemaURL: url(m.schemaURL) };
    if (!m.passes && !m.fails)
      return [{ ...schema, group: m.schemaLabel, label: m.dataLabel, data: m.data, dataURL: url(m.dataURL), valid: m.status !== "nonconformant", comment: m.comment }];
    const list = (examples = [], valid) => examples.map((e) =>
      ({ ...schema, group: m.id, label: e.id, data: e.data, dataURL: url(e.dataURL), valid, comment: e.comment }));
    return [...list(m.passes, true), ...list(m.fails, false)];
  });
}

export async function start({ parseManifest, validate }) {
  const params = new URLSearchParams(location.search);
  const result = $("#result");
  const nav = $("nav");
  const report = (kind, title, lines = []) => {
    const p = document.createElement("p");
    p.className = kind;
    p.textContent = title;
    const ul = document.createElement("ul");
    ul.append(...lines.map((l) => Object.assign(document.createElement("li"), { textContent: l })));
    result.replaceChildren(p, ...(lines.length ? [ul] : []));
  };
  const attempt = (f) => async () => {
    try { await f(); } catch (error) { report("bad", `Error: ${error.message}`); }
  };
  let base = location.href;
  const sources = async (e) => [
    show(e.schema ?? (await load(e.schemaURL))),
    show(e.data ?? (await load(e.dataURL))),
  ];
  const run = async (e) => {
    const errors = await validate($("#schema").value, $("#data").value, base);
    const expected = e ? ` (expected ${e.valid ? "valid" : "invalid"})` : "";
    report(errors.length ? "bad" : "good", (errors.length ? "Invalid" : "Valid") + expected, errors);
    if (e?.comment) result.append(Object.assign(document.createElement("p"), { className: "note", textContent: e.comment }));
  };
  const open = async (e) => {
    [$("#schema").value, $("#data").value] = await sources(e);
    base = e.dataURL ?? location.href;
    for (const b of nav.querySelectorAll("a")) b.toggleAttribute("aria-current", b === e.link);
    await run(e);
  };
  $("#run").onclick = attempt(() => run());

  await attempt(async () => {
    let list = [];
    const manifestURL = params.get("manifestURL");
    if (manifestURL) {
      const url = new URL(manifestURL, location.href).href;
      list = entries(parseManifest(await load(url)), url);
      for (const [group, members] of Map.groupBy(list, (e) => e.group)) {
        const ul = document.createElement("ul");
        for (const e of members) {
          e.link = Object.assign(document.createElement("a"), { href: "#", textContent: `${e.valid ? "✓" : "✗"} ${e.label}` });
          e.link.onclick = (event) => { event.preventDefault(); attempt(() => open(e))(); };
          const li = document.createElement("li");
          li.append(e.link);
          ul.append(li);
        }
        nav.append(Object.assign(document.createElement("h3"), { textContent: group }), ul);
      }
      $("#run-all").hidden = false;
      $("#run-all").onclick = attempt(async () => {
        const wrong = [];
        for (const e of list) {
          const errors = await validate(...(await sources(e)), e.dataURL ?? location.href);
          if (!errors.length !== e.valid) wrong.push(`${e.group}: ${e.label}: expected ${e.valid ? "valid" : "invalid"}`);
        }
        report(wrong.length ? "bad" : "good", `${list.length - wrong.length} of ${list.length} examples gave the expected result`, wrong);
      });
    } else nav.hidden = true;

    const absolute = (name) => params.has(name) ? new URL(params.get(name), location.href).href : undefined;
    const wanted = { schema: params.get("schema") ?? undefined, schemaURL: absolute("schemaURL"), data: params.get("data") ?? undefined, dataURL: absolute("dataURL") };
    if ((wanted.schema ?? wanted.schemaURL) && (wanted.data ?? wanted.dataURL)) {
      // Prefer the manifest's entry, which says what result to expect.
      const text = JSON.stringify;
      const data = wanted.data ?? (await load(wanted.dataURL));
      let parsed;
      try { parsed = text(JSON.parse(data)); } catch { /* Turtle */ }
      const match = list.find((e) => (e.dataURL ? e.dataURL === wanted.dataURL : text(e.data) === parsed) && e.schemaURL === wanted.schemaURL);
      if (match) await open(match);
      else {
        [$("#schema").value, $("#data").value] = await sources(wanted);
        base = wanted.dataURL ?? location.href;
        await run();
      }
    } else if (list.length) await open(list[0]);
  })();
}
