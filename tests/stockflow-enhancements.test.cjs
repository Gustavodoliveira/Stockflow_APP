const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const jsx = (type, props) => ({ type, props });

function load(file, mocks, globalMocks = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  }).outputText, {
    exports, ...globalMocks,
    require: (name) => {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (!(name in mocks)) throw new Error("Missing mock: " + name);
      return mocks[name];
    },
  }, { filename: file });
  return exports.default;
}
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== "object" || !node.props) return [];
  return [node, ...walk(node.props.children), ...walk(node.props.ListHeaderComponent)];
}
function tick() { return new Promise(resolve => setImmediate(resolve)); }

test("separador mantém Pedidos e não recebe Produção ou Relatórios; admin recebe ambos", async () => {
  for (const role of ["PICKER", "ROLE_ADMIN", "SUPERVISOR", "PRODUCTION"]) {
    let effect, saved = "";
    const tabs = { Screen: "screen", Protected: "protected" };
    const render = load("app/(session)/(tabs)/_layout.tsx", {
      "@expo/vector-icons": { Ionicons: "icon" },
      "expo-router": { Tabs: tabs, useSegments: () => ["(session)", "(tabs)", "estoque"] },
      react: { useEffect: f => { effect = f; }, useState: () => [saved, s => { saved = s; }] },
      "react-native-safe-area-context": { useSafeAreaInsets: () => ({ bottom: 20 }) },
      "@/services/auth": { getUser: async () => ({ role }) },
    });
    render(); effect(); await tick();
    const tree = render();
    const orders = walk(tree).find(x => x.type === "screen" && x.props.name === "pedidos");
    assert.equal(orders.props.options.href, "/pedidos");
    const access = Object.fromEntries(walk(tree).filter(x => x.type === "protected").map(x => [x.props.children.props.name, x.props.guard]));
    assert.equal(access.producao, role !== "PICKER");
    assert.equal(access.relatorios, ["ROLE_ADMIN", "SUPERVISOR"].includes(role));
    assert.equal(tree.props.initialRouteName, "estoque");
    assert.equal(tree.props.screenOptions.tabBarStyle.height, 68);
    assert.equal(tree.props.screenOptions.tabBarStyle.paddingBottom, 24);
    assert.equal(tree.props.screenOptions.tabBarLabelStyle.fontSize, 10);
  }
});

test("estoque busca só a última digitação e cancela o pedido anterior", async () => {
  let cursor=0, next=0;
  const saved=[], effects=[], scheduled=[], timers=new Map(), requests=[];
  const ui=new Proxy({ StyleSheet: { create: x => x } }, { get: (obj,key) => typeof key==="string" ? (obj[key]??key) : undefined });
  const render=load("app/(session)/(tabs)/estoque.tsx", {
    "expo-router": { useRouter: () => ({}) },
    "@/components/input": { default: "input" },
    "@/components/button": { default: "button" },
    "@/services/auth": { clearAuth: async()=>{}, getUser: async()=>({ role: "PICKER" }) },
    "@/services/operationalRoles": { normalizeRole: role => role, canSupervise: () => false },
    "@/services/StockApi": { getDepositos: async()=>[], getProdutosByDescription: (query, warehouse, signal) => {
      requests.push({query,warehouse,signal}); return new Promise(()=>{});
    } },
    "@expo/vector-icons": { Ionicons: "icon" },
    "expo-linear-gradient": { LinearGradient: "gradient" },
    "react-native": ui,
    "react-native-safe-area-context": { SafeAreaView: "safe" },
    react: {
      useState: init => { const key=cursor++; if (!(key in saved)) saved[key]=init; return [saved[key], v=>{saved[key]=v}]; },
      useRef: init => { const key=cursor++; return saved[key]??(saved[key]={ current:init }); },
      useCallback: (f,deps) => { const key=cursor++; const p=saved[key]; if(p&&same(p.deps,deps)) return p.f; saved[key]={f,deps}; return f; },
      useEffect: (f,deps) => { const key=cursor++; if(effects[key]&&same(effects[key].deps,deps)) return; scheduled.push(()=>{ effects[key]?.stop?.(); effects[key]={deps,stop:f()}; }); },
    },
  }, { AbortController, setTimeout:(f,ms)=>{const id=++next; timers.set(id,{f,ms});return id;}, clearTimeout:id=>timers.delete(id) });
  function same(a,b){return a?.length===b?.length&&a.every((x,i)=>Object.is(x,b[i]));}
  function current(){cursor=0; const x=render(); scheduled.splice(0).forEach(f=>f()); return walk(x).find(y=>y.type==="input");}
  function type(s){current().props.onChangeText(s); current();}
  function clock(){const items=[...timers.values()];timers.clear();for(const t of items){assert.equal(t.ms,550);t.f();}}
  current(); await tick();
  type("l"); clock(); assert.equal(requests.length,0);
  type("le"); type("lev"); assert.equal(timers.size,1); assert.equal(requests.length,0);
  clock(); assert.deepEqual(requests.map(x=>x.query),["lev"]);
  type("leve"); assert.equal(requests[0].signal.aborted,true);
  clock(); assert.deepEqual(requests.map(x=>x.query),["lev","leve"]);
});
