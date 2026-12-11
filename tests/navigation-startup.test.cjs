const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const vm = require("node:vm");

const jsx = (type, props) => ({ type, props });
const slot = Symbol("Slot");
const view = Symbol("View");
const provider = Symbol("SafeAreaProvider");

function load(file, mocks, window) {
  const source = fs.readFileSync(file, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, {
    require(name) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (!(name in mocks)) throw new Error("Missing mock: " + name);
      return mocks[name];
    },
    exports, window,
  }, { filename: file });
  return exports.default;
}

async function tick() { await new Promise(resolve => setImmediate(resolve)); }

function session({
  route = ["(session)", "(tabs)", "index"],
  ready = true, token = null, expired = false, brokenStorage = false, platform = "android",
} = {}) {
  let checked = null;
  let reads = 0;
  let clears = 0;
  let cleanup;
  let effect;
  let dependencies;
  const router = { replace(href) {
    if (!ready) throw Error("Root navigator not mounted");
    redirects.push(href);
  } };
  const redirects = [];
  const subscriptions = new Map();
  // React Native aliases window to a global object without browser storage events.
  const window = platform === "web" ? {
    addEventListener: (label, callback) => subscriptions.set(label, callback),
    removeEventListener: (label) => subscriptions.delete(label),
  } : {};
  const component = load("app/(session)/_layout.tsx", {
    react: {
      useState: () => [checked, value => { checked = value; }],
      useEffect: (f, deps) => { effect = f; dependencies = deps; },
    },
    "expo-router": {
      Slot: slot,
      useSegments: () => route,
      useRootNavigationState: () => ready ? { key: "mounted-root" } : undefined,
      useRouter: () => router,
    },
    "react-native": { Platform: { OS: platform } },
    "@/services/authStorage": { AUTH_STORAGE_KEY: "stockflow.auth.v1" },
    "@/services/auth": {
      async getToken() { reads++; if (brokenStorage) throw Error("unavailable"); return token; },
      async clearAuth() { clears++; },
      isTokenExpired: () => expired,
    },
  }, window);
  assert.equal(component(), null);
  cleanup = effect();
  return { component, redirects, subscriptions, cleanup, navDeps: () => Array.from(dependencies), reads: () => reads, clears: () => clears };
}

test("root mounts its navigator on the first render, before session lookup", () => {
  const root = load("app/_layout.tsx", {
    "expo-router": { Slot: slot },
    "react-native": { StyleSheet: { create: x => x }, View: view },
    "react-native-safe-area-context": { SafeAreaProvider: provider },
    "@/components/PwaRuntime": { default: Symbol("PwaRuntime") },
    "@/components/FeedbackHost": { default: Symbol("FeedbackHost") },
  });
  const children = root().props.children.props.children;
  assert.ok(children.some(child => child.type === slot));
});

test("fresh Android install waits for root readiness and then redirects to login", async () => {
  const unready = session({ ready: false });
  await tick();
  assert.equal(unready.reads(), 0);
  assert.deepEqual(unready.redirects, []);
  const ready = session();
  await tick();
  assert.deepEqual(ready.redirects, ["/login"]);
  assert.equal(ready.component(), null);
});

test("login screen renders when no session exists; valid session reaches inventory", async () => {
  const route = ["(session)", "(tabs)", "login"];
  const guest = session({ route });
  const signed = session({ route, token: "valid" });
  await tick();
  assert.equal(guest.component().type, slot);
  assert.deepEqual(signed.redirects, ["/estoque"]);
});

test("expired and unreadable credentials do not open private routes", async () => {
  const expired = session({ token: "expired", expired: true });
  const broken = session({ brokenStorage: true });
  await tick();
  assert.equal(expired.clears(), 1);
  assert.deepEqual(expired.redirects, ["/login"]);
  assert.deepEqual(broken.redirects, ["/login"]);
});

test("web storage updates recheck the session and clean up the listener", async () => {
  const web = session({ platform: "web", route: ["(session)", "(tabs)", "login"] });
  await tick();
  web.subscriptions.get("storage")({ key: "stockflow.auth.v1" });
  await tick();
  assert.equal(web.reads(), 2);
  assert.equal(web.component().type, slot);
  web.cleanup();
  assert.equal(web.subscriptions.size, 0);
});

test("switching from Estoque to Pedidos keeps the navigator mounted without restarting session checks", async () => {
  const route = ["(session)", "(tabs)", "estoque"];
  const active = session({ route, token: "valid" });
  await tick();
  assert.equal(active.component().type, slot);
  const deps = active.navDeps();
  route[2] = "pedidos";
  assert.equal(active.component().type, slot);
  assert.deepEqual(active.navDeps(), deps);
  assert.equal(active.reads(), 1);
  assert.deepEqual(active.redirects, []);
});
