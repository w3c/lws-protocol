# LWS schemas and examples

Schemas for the JSON and RDF structures in the LWS drafts and in open pull requests, with examples. This is non-normative. It relates to
[issue 294](https://github.com/w3c/lws-protocol/issues/294).

`index.html` lets you browse the examples. It shows where each one came from and links to online
validators. Run `npm ci` and
`npm run build` in `tools/` first. It has to be served over HTTP, and the links to the JSG and ShEx validators only work
if the server allows cross-origin requests, as GitHub Pages does.

| Path | Content | |
| --- | --- | --- |
| `catalog.yaml` | the structures, their examples, and where the examples are in the specs | edit this |
| `structures/*/schema.*` | JSON Schema, JSG, ShEx and SHACL | edit these |
| `contexts/index-proposed.jsonld` | terms that the LWS context lacks for type indexes | edit this |
| `structures/*/examples/*.json`, other `contexts/`, `provenance.json` | extracted from the specs | `npm run update` |
| `structures/*/examples/*.ttl`, `manifests/`, `catalog.json`, `lib/` | derived from the above; not in git | `npm run build` |

Structures with a JSON-LD context have all four schemas. The others have only JSON Schema and JSG.

## Where the examples come from

The site labels each example:

- **from the spec**: extracted from the spec; only the whitespace differs.
- **combined**: a spec example with a fragment of another spec example put into it (`graft`).
- **not in the spec**: written here from the spec's prose, which `basis` cites (`authored`).

All Turtle is generated from the JSON with the structure's JSON-LD context. There are no invented
negative examples: those under `fails` are the spec's own examples that break the spec's rules.

## Keeping up with the specs

```sh
cd tools
npm ci
npm run check         # what changed upstream? exits with 1 if an example or context did
npm run update        # extract the examples again and record the new commits, times and ETags
npm run build
npm test              # every example against every schema, plus a second SHACL engine
npm run test:browser  # the pages themselves, in Chrome
```

`provenance.json` records, for each source document, the commit that last changed it, that commit's
time, the ETag of the raw file, and the ETag and Last-Modified of the published copy. An example
counts as changed when its own content changes, not when the document around it does.

If the text that locates an example is gone, `update` lists the example and writes nothing. Fix its
`after` in `catalog.yaml`. When a pull request is merged, `update` says so: change `ref` to `main`
and move the structure into its group.

## Where the languages differ

Not every language can state every rule in the spec. `deviates` in `catalog.yaml` says which
validators give a different verdict on an example and why, and the tests check that too.

- RDF does not record an empty array or the order of `@context`.
- Only JSG compares two values, such as the `sub` and `iss` of a self-issued credential.
- Only JSG checks that the properties a container listing exposes have full IRIs as names.

The JSG uses features (`...`, `&`, `$name`, `@string` etc.) that are proposed in
[ericprud/jsg#57](https://github.com/ericprud/jsg/pull/57). `tools/package.json` refers to that pull
request, and the links to the online JSG validator only work once it is merged. After its release,
change `json-grammar` back to a version number.

## Publishing outside w3c

The current build is at <https://lws-contrib.github.io/lws-schemas/>.

`tools/publish.sh [owner/repository]` publishes everything but `tools/` with GitHub Pages. All links
are relative to the page, so the same files work there and at
`https://w3c.github.io/lws-protocol/schemas/`.
