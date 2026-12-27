import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import * as yaml from "js-yaml";
export const parseManifest = (text) => yaml.load(text);
export async function validate(schemaText, dataText) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addFormat("iri", /^[a-z][a-z0-9+.-]*:[^\s<>"{}|\\^`]*$/i);
  const check = ajv.compile(JSON.parse(schemaText));
  return check(JSON.parse(dataText)) ? [] : check.errors.map((e) =>
    `${e.instancePath || "(document)"} ${e.message}${e.params.allowedValue !== undefined ? `: ${JSON.stringify(e.params.allowedValue)}` : ""}`);
}
