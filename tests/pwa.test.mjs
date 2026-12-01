import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
const template = await readFile(new URL("../pwa/service-worker.template.js", import.meta.url), "utf8");
const ORIGIN = "https://stockflow.example";
function worker({ offline = false, initialKeys = [], failInstall = false } = {}) {
  const handlers = {}, storage = new Map(initialKeys.map(key => [key, new Map()]));
  const additions = []; let skips = 0, fetches = 0;
  const keyOf = value => new URL(typeof value === "string" ? value : value.url, ORIGIN).href;
  const caches = {
    async open(key) {
      if (!storage.has(key)) storage.set(key, new Map());
      const store = storage.get(key);
      return {
        async addAll(requests) { if (failInstall) throw new Error("install interrupted"); additions.push(...requests); for (const req of requests) store.set(keyOf(req), new Response("public shell", { headers: { "Content-Type": "text/html" } })); },
        async match(request) { return store.get(keyOf(request))?.clone(); },
      };
    },
    async keys() { return [...storage.keys()]; }, async delete(key) { return storage.delete(key); },
  };
  const fetch = async () => { fetches++; if (offline) throw new Error("offline"); return new Response("network"); };
  const self = { location: { origin: ORIGIN }, clients: { async claim() {} }, async skipWaiting() { skips++; }, addEventListener(type, listener) { handlers[type] = listener; } };
  const source = template.replace("__VERSION__", '"current"').replace("__PRECACHE__", '["/index.html","/manifest.webmanifest","/_expo/static/entry.js"]' ).replace("__API_PATH__", '"/api"');
  class WorkerRequest extends Request { constructor(url, options) { super(new URL(url, ORIGIN), options); } }
  vm.runInNewContext(source, { self, caches, fetch, URL, Request: WorkerRequest, Response, Set });
  async function lifecycle(type, data) { let pending; handlers[type]({ data, waitUntil(promise) { pending = promise; } }); await pending; }
  async function request(path, { method = "GET", authorization = false, navigate = false } = {}) {
    let result; handlers.fetch({ request: { url: new URL(path, ORIGIN).href, method, mode: navigate ? "navigate" : "cors", headers: new Headers(authorization ? { authorization: "Bearer secret" } : {}) }, respondWith(promise) { result = promise; } });
    return result ? { handled: true, response: await result } : { handled: false };
  }
  return { lifecycle, request, storage, additions, get skips() { return skips; }, get fetches() { return fetches; } };
}
test("public shell installs without API responses and waits for explicit update activation", async () => {
  const w = worker(); await w.lifecycle("install");
  assert.equal(w.additions.length, 3); assert.equal(w.skips, 0);
  assert.ok(w.additions.every(request => !request.headers.has("authorization") && !request.url.includes("/api/")));
  await w.lifecycle("message", { type: "ACTIVATE_UPDATE" }); assert.equal(w.skips, 1);
});
test("offline deep links open the shell, while API/authenticated requests and mutations are never intercepted", async () => {
  const w = worker({ offline: true }); await w.lifecycle("install");
  for (const path of ["/pedido/123", "/inventory/new", "/order-production/reports?orderId=123", "/relatorios"]) {
    const result = await w.request(path, { navigate: true }); assert.equal(result.handled, true); assert.equal(await result.response.text(), "public shell");
  }
  for (const [path, options] of [["/api/stock/lotes", {}], ["/api/users/login", { method: "POST" }], ["/api/reports/operations", { navigate: true }], ["/assets/private.pdf", { authorization: true }], ["/inventory/counts", { method: "POST" }], ["https://api.other.example/stock", {}], ["/unlisted.json", {}]]) {
    assert.equal((await w.request(path, options)).handled, false, path);
  }
});
test("activation retains one previous shell and never deletes another application's caches", async () => {
  const w = worker({ initialKeys: ["stockflow-shell-old1", "unrelated-app", "stockflow-shell-old2"] });
  await w.lifecycle("install"); await w.lifecycle("activate");
  assert.deepEqual([...w.storage.keys()].sort(), ["unrelated-app", "stockflow-shell-old2", "stockflow-shell-current"].sort());
});
test("application shell assets are served offline without writing runtime data to cache", async () => {
  const w = worker({ offline: true }); await w.lifecycle("install");
  const result = await w.request("/_expo/static/entry.js"); assert.equal(await result.response.text(), "public shell");
  assert.equal(w.fetches, 0); assert.equal(w.additions.length, 3);
});
test("install manifest has correctly sized opaque icons and a stable root scope", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
  assert.equal(manifest.display, "standalone"); assert.equal(manifest.start_url, "/"); assert.equal(manifest.scope, "/");
  for (const icon of manifest.icons) {
    const png = await readFile(new URL("../public" + icon.src, import.meta.url));
    const [width, height] = icon.sizes.split("x").map(Number);
    assert.equal(png.readUInt32BE(16), width); assert.equal(png.readUInt32BE(20), height);
  }
});
test("generated production worker and HTML contain the manifest and no unreplaced build tokens", async () => {
  const sw = await readFile(new URL("../dist/sw.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  assert.ok(!sw.includes("__VERSION__") && !sw.includes("__PRECACHE__") && !sw.includes("__API_PATH__"));
  assert.ok(html.includes('/manifest.webmanifest') && html.includes('lang="pt-BR"') && html.includes('/_expo/static/js/web/'));
  assert.ok(!html.includes("%WEB_TITLE%"));
});

test("browser authentication persists one atomic session and clears invalid or inaccessible storage", async () => {
  const ts = await import("typescript");
  const source = await readFile(new URL("../services/authStorage.web.ts", import.meta.url), "utf8");
  const compiled = ts.default.transpileModule(source, { compilerOptions: { module: ts.default.ModuleKind.CommonJS, target: ts.default.ScriptTarget.ES2022 } }).outputText;
  const values = new Map(); const exports = {};
  const window = { localStorage: { getItem(key) { return values.get(key) ?? null; }, setItem(key, value) { values.set(key, value); }, removeItem(key) { values.delete(key); } } };
  vm.runInNewContext(compiled, { exports, window });
  const { authStorage, AUTH_STORAGE_KEY } = exports;
  assert.equal(await authStorage.token(), null);
  await authStorage.save("jwt", { id: "user-id", name: "Responsável", role: "ADMIN" });
  assert.equal(values.size, 1); assert.equal(await authStorage.token(), "jwt"); assert.equal((await authStorage.user()).name, "Responsável");
  values.set(AUTH_STORAGE_KEY, "invalid-json"); assert.equal(await authStorage.token(), null); assert.equal(values.size, 0);
  values.set(AUTH_STORAGE_KEY, JSON.stringify({ token: "jwt", user: { id: "broken" } })); assert.equal(await authStorage.user(), null);
  window.localStorage.setItem = () => { throw new Error("blocked"); };
  await assert.rejects(authStorage.save("jwt", { id: "user-id" }), /armazenamento/);
  window.localStorage.getItem = () => { throw new Error("blocked"); }; assert.equal(await authStorage.token(), null);
});

test("web confirmation preserves button callbacks and does not silently confirm an operation", async () => {
  const ts = await import("typescript");
  const source = await readFile(new URL("../services/feedback.web.ts", import.meta.url), "utf8");
  const compiled = ts.default.transpileModule(source, { compilerOptions: { module: ts.default.ModuleKind.CommonJS, target: ts.default.ScriptTarget.ES2022 } }).outputText;
  const exports = {}; vm.runInNewContext(compiled, { exports });
  let current; let applied = 0;
  exports.subscribeFeedback(notice => { current = notice; });
  exports.Alert.alert("Faturar?", "Confira no iApp", [{ text: "Voltar", style: "cancel" }, { text: "Confirmar", onPress() { applied++; } }]);
  assert.equal(applied, 0); assert.equal(current.buttons.length, 2);
  exports.dismissFeedback(0); assert.equal(applied, 0); assert.equal(current, null);
  exports.Alert.alert("Faturar?", "Confira no iApp", [{ text: "Confirmar", onPress() { applied++; } }]);
  exports.dismissFeedback(0); assert.equal(applied, 1);
});

test("interrupted installation removes its incomplete shell and preserves the active version", async () => {
  const w = worker({ initialKeys: ["stockflow-shell-previous"], failInstall: true });
  await assert.rejects(w.lifecycle("install"), /install interrupted/);
  assert.deepEqual([...w.storage.keys()], ["stockflow-shell-previous"]); assert.equal(w.skips, 0);
});

test("preview serves deep links and worker correctly, without converting API or missing JavaScript to HTML", async () => {
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [new URL("../scripts/preview-pwa.mjs", import.meta.url).pathname], { env: { ...process.env, HOST: "127.0.0.1", PORT: "0", PWA_API_PROXY_TARGET: "" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    const base = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Preview did not start")), 10000);
      child.on("error", error => { clearTimeout(timeout); reject(error); });
      child.stdout.on("data", value => { const match = value.toString().match(/http:\/\/127\.0\.0\.1:\d+/); if (match) { clearTimeout(timeout); resolve(match[0]); } });
    });
    const deep = await fetch(base + "/pedido/test-id"); assert.equal(deep.status, 200); assert.ok((await deep.text()).includes("Stockflow"));
    const api = await fetch(base + "/api/orders"); assert.equal(api.status, 503); assert.ok(api.headers.get("content-type").includes("application/json"));
    assert.equal((await fetch(base + "/_expo/not-found.js")).status, 404);
    const worker = await fetch(base + "/sw.js"); assert.ok(worker.headers.get("content-type").includes("javascript")); assert.ok(worker.headers.get("cache-control").includes("no-cache"));
  } finally { child.kill(); }
});
