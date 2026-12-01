import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const cli = path.join(root, "node_modules/expo/bin/cli");
const built = spawnSync(process.execPath, [cli, "export", "--platform", "web", "--output-dir", dist], { cwd: root, env: process.env, stdio: "inherit" });
if (built.status !== 0) process.exit(built.status ?? 1);
async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(name)); else files.push(name);
  }
  return files;
}
const files = (await walk(dist)).filter(file => /\.(?:html|js|css|png|jpg|jpeg|webp|svg|ttf|woff2?|ico|webmanifest)$/.test(file) && !file.endsWith("sw.js")).sort();
const hash = createHash("sha256");
const urls = [];
for (const file of files) {
  const relative = path.relative(dist, file).split(path.sep).join("/");
  hash.update(relative); hash.update(await readFile(file));
  urls.push("/" + relative.split("/").map(encodeURIComponent).join("/"));
}
if (!urls.includes("/index.html") || !urls.includes("/manifest.webmanifest")) throw new Error("PWA entry or manifest missing");
const version = hash.digest("hex").slice(0, 20);
const apiUrl = process.env.EXPO_PUBLIC_API_URL || "/api";
const apiPath = new URL(apiUrl, "https://stockflow.invalid").pathname.replace(/\/$/, "") || "/api";
const template = await readFile(path.join(root, "pwa/service-worker.template.js"), "utf8");
const worker = template.replace("__VERSION__", JSON.stringify(version)).replace("__PRECACHE__", JSON.stringify(urls)).replace("__API_PATH__", JSON.stringify(apiPath));
await writeFile(path.join(dist, "sw.js"), worker);
await writeFile(path.join(dist, "pwa-build.json"), JSON.stringify({ version, assets: urls.length }));
console.log(`PWA pronta: ${urls.length} arquivos públicos, versão ${version}.`);
