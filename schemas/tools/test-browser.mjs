// Opens the site in headless Chrome: follows every example, runs both of our
// validator pages over everything, and tries the links to the online JSG, ShEx
// and Zazuko validators. Needs Google Chrome and a network connection.
//   node test-browser.mjs [screenshot-directory [URL of a deployed site]]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";
import { readJson, root } from "./lib.mjs";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".ttl": "text/turtle" };
const server = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
  try {
    const body = await readFile(join(root, path.endsWith("/") ? path + "index.html" : path));
    response.writeHead(200, { "content-type": types[extname(path)] ?? (path.endsWith("/") ? "text/html" : "text/plain"), "access-control-allow-origin": "*" });
    response.end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const site = process.argv[3] ?? `http://127.0.0.1:${server.address().port}/`;
const shots = process.argv[2];
const browser = await chromium.launch({ channel: "chrome", args: ["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests"] });
const problems = [];

async function visit(name, f) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 950 } });
  page.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  if (name.startsWith("site")) page.on("response", (r) => r.status() >= 400 && !r.url().endsWith("favicon.ico") && problems.push(`${name}: ${r.status()} ${r.url()}`));
  try { console.log(`${name}: ${await f(page)}`); } catch (e) { problems.push(`${name}: ${e.message}`); }
  if (shots) await page.screenshot({ path: join(shots, `${name.replace(/\W+/g, "-")}.png`) }).catch(() => {});
  await page.close();
}

/** The text that the validator shows, for a person to check. */
const outcome = async (page) => (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(-260);

const { structures } = readJson("catalog.json");
const jobs = [
  visit("site browse", async (page) => {
    await page.goto(site);
    let n = 0;
    for (const s of structures) for (const e of s.examples) {
      await page.evaluate((h) => { location.hash = h; }, `${s.id}/${e.id}`);
      await page.waitForFunction((t) => document.title.startsWith(t), `${s.title}: ${e.label} —`, { timeout: 5000 });
      n++;
    }
    await page.goto(`${site}#container-representation/two-resources`);
    return `${n} examples opened`;
  }),
  ...["json-schema", "shacl"].map((v) => visit(`site ${v}`, async (page) => {
    await page.goto(`${site}validate-${v}.html?manifestURL=manifests/all.${v}.yaml`);
    await page.waitForSelector("#result p");
    await page.click("#run-all");
    const p = page.locator("#result p", { hasText: "examples gave" });
    await p.waitFor({ timeout: 60000 });
    const text = await p.textContent();
    const [, a, b] = /(\d+) of (\d+)/.exec(text);
    if (a !== b) throw Error(await page.locator("#result").innerText());
    return text;
  })),
  // The links to other sites: load one valid and one invalid example, validate.
  ...["two-resources", "no-totalItems"].flatMap((id) => [
    visit(`link jsg ${id}`, async (page) => {
      await page.goto(`${site}#container-representation/${id}`);
      await page.goto(await page.locator("tbody tr").nth(1).locator("td a").nth(1).getAttribute("href"));
      await page.getByRole("button", { name: /validate/ }).click();
      await page.waitForTimeout(1500);
      return outcome(page);
    }),
    visit(`link shex ${id}`, async (page) => {
      await page.goto(`${site}#container-representation/${id}`);
      await page.goto(await page.locator("tbody tr").nth(2).locator("td a").nth(1).getAttribute("href"));
      await page.getByText("todo.json").first().waitFor();
      await page.waitForTimeout(2000);
      await page.getByRole("button", { name: /validate/ }).click();
      await page.waitForTimeout(4000);
      return outcome(page);
    }),
    visit(`link zazuko ${id}`, async (page) => {
      await page.goto(`${site}#container-representation/${id}`);
      await page.goto(await page.locator("tbody tr").nth(3).locator("td a").nth(3).getAttribute("href"));
      const verdict = id === "no-totalItems" ? page.getByText("Less than 1 values") : page.getByText("Yes", { exact: true });
      await verdict.first().waitFor({ timeout: 30000 });
      return `shows "${await verdict.first().innerText()}"`;
    }),
  ]),
  ...["jsg", "shex"].map((v) => visit(`manifest ${v}`, async (page) => {
    await page.goto(site);
    await page.goto(await page.locator("#all a", { hasText: v === "jsg" ? "JSG" : "ShEx" }).getAttribute("href"));
    await page.getByText("Container manifest").first().waitFor({ timeout: 20000 });
    return "listed";
  })),
];
await Promise.all(jobs);
await browser.close();
server.close();
for (const p of problems) console.error(`✗ ${p}`);
process.exit(problems.length ? 1 : 0);
