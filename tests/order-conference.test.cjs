const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const vm = require('node:vm');
const jsx = (type, props) => ({ type, props });
const tick = () => new Promise(resolve => setImmediate(resolve));

function load(path, mocks = {}, apiUrl = "https://stockflow.example") {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  }).outputText, {
    exports, process: {env: { EXPO_PUBLIC_API_URL: apiUrl }}, require(name) {
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (!(name in mocks)) throw new Error('Missing mock: ' + name);
      return mocks[name];
    },
  });
  return exports;
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree?.props) return [];
  return [tree,...nodes(tree.props.children)];
}
const roles = load('services/operationalRoles.ts');
const logic = load('services/orderConference.ts', { './operationalRoles': roles });
const period = load('services/orderPeriod.ts');
const pedido = {
  id: 'p1', orderSource: 'OMIE', statusInterno: 'separado', numeroPedido: 42, cliente: 1, userId: 'pessoa1',
  itens: [{ id: 'produto1', produto: 121, nomeProduto: 'Chá', qtde: 5, unidade: 'KG',
    reservas: [{ id: 'r1', lote: 'A-1', separatedQuantity: 2 },{ id: 'r2', lote: 'B-2', separatedQuantity: 3 }] }],
};

function harness(actor = { id: 'outra', role: 'SUPERVISOR' }, initial = pedido, stages = [], apiUrl) {
  let order = initial, cursor = 0, effect, alert, dispatches = 0;
  const saved = [];
  const confirmed = [];
  const ui = new Proxy({ StyleSheet: { create: values => values } }, { get: (obj, key) => obj[key] ?? key });
  const Screen = load('app/(session)/conferencia/[id].tsx', {
    'react': {
      useState: init => { const key = cursor++; if (!(key in saved)) saved[key]=init;
        return [saved[key], value => { saved[key] = typeof value === 'function' ? value(saved[key]) : value; }]; },
      useRef: init => { const key = cursor++; return saved[key] ?? (saved[key] = { current: init }); },
      useCallback: f => f,
      useEffect: f => { effect=f; },
    },
    '@react-native': ui,
    'react-native': ui,
    'react-native-safe-area-context': { SafeAreaView: 'safe' },
    'expo-router': { useLocalSearchParams: () => ({ id: 'p1' }), useRouter: () => ({ replace() {} }) },
    '@/services/feedback': { Alert: { alert: (heading, body, buttons) => { alert = { heading, body, buttons }; } } },
    '@/services/auth': { getUser: async () => actor },
    '@/services/orderConference': logic,
    '@/services/operationalRoles': roles,
    '@/services/Order': {
      getRawOrder: async () => order, getConferenceQueueOrder: async () => order, orderStatusLabel: status => status,
      confirmOrderConference: async (_id, request) => { confirmed.push(JSON.parse(JSON.stringify(request))); order = { ...order, statusInterno: 'conferido' }; },
      getOrderDispatch: async () => stages,
      dispatchOrder: async () => { dispatches++; order = { ...order, statusInterno: 'pronto_faturar' }; return { status: 'pronto_faturar' }; },
    },
  }, apiUrl).default;
  function render() { cursor=0;return nodes(Screen()); }
  function button(label) { return render().find(n => n.type==='TouchableOpacity' && nodes(n).some(x => x.type==='Text' && x.props.children===label)); }
  function input(label) { return render().find(n => n.type==='TextInput' && n.props.accessibilityLabel===label); }
  function setVolumes(quantidade = '50', localizacao = ' E-4,8 ') {
    input('Quantidade de volumes').props.onChangeText(quantidade);
    input('Localização no estoque').props.onChangeText(localizacao);
  }
  return {
    async open() { render(); effect(); await tick(); },
    render, button, input, setVolumes, confirmed,
    get alert() { return alert; },
    get dispatches() { return dispatches; },
  };
}

test('conferência usa pedido Omie completo e outra pessoa autorizada', () => {
  assert.equal(logic.canOpenOrderConference(pedido,{id:'outro', role:'ADMIN'}),true);
  assert.equal(logic.canOpenOrderConference({...pedido,conferenceAssigneeId:'outro'},{id:'outro', role:'CONFERENT'}),true);
  assert.equal(logic.canOpenOrderConference({...pedido,conferenceAssigneeId:'outro'},{id:'terceiro', role:'CONFERENT'}),false);
  assert.equal(logic.canOpenOrderConference(pedido,{id:'pessoa1', role:'ADMIN'}),false);
  assert.equal(logic.canOpenOrderConference(pedido,{id:'outro', role:'PICKER'}),false);
  assert.equal(logic.canOpenOrderConference({...pedido,orderSource:undefined},{id:'outro', role:'ADMIN'}),false);
  assert.equal(logic.canOpenOrderConference({...pedido,statusInterno:'separado_com_pendencias'},{id:'outro', role:'ADMIN'}),false);
});
test('tela não envia ao abrir ou ao registrar; envia só após confirmação explícita', async () => {
  const h = harness();
  await h.open();
  assert.equal(h.dispatches,0);
  assert.equal(h.button('Enviar para faturar'),undefined);
  await h.button('Registrar conferência').props.onPress();
  assert.equal(h.confirmed.length,0);
  for (const [lot,q] of [['A-1','2'],['B-2','3']]) {
    h.button('Confirmar produto físico').props.onPress();
    h.input('Bipagem do lote '+lot).props.onChangeText(lot.toLowerCase());
    h.input('Quantidade conferida do lote '+lot).props.onChangeText(q);
  }
  await h.button('Registrar conferência').props.onPress();
  assert.equal(h.confirmed.length,0);
  h.setVolumes();
  await h.button('Registrar conferência').props.onPress();
  assert.deepEqual(h.confirmed,[{quantidadeVolumes:50,localizacaoEstoque:"E-4,8",scans:[
    {reservationId:'r1',iappProductId:121,lot:'a-1',quantity:2},
    {reservationId:'r2',iappProductId:121,lot:'b-2',quantity:3},
  ]}]);
  assert.equal(h.dispatches,0);
  h.button('Enviar para faturar').props.onPress();
  assert.equal(h.dispatches,0);
  await h.alert.buttons[1].onPress();
  assert.equal(h.dispatches,1);
});
test('justificativa obrigatória, lote e quantidade divergentes não geram envio', async () => {
  const [target] = logic.conferenceTargets(pedido);
  assert.throws(() => logic.conferenceScan(target,{productConfirmed:true,lot:'wrong',quantity:'2'}),/lote/);
  assert.throws(() => logic.conferenceScan(target,{productConfirmed:true,lot:'A-1',quantity:'1'}),/quantidade/);
  const h=harness();await h.open();
  h.button('Usar conferência manual (exceção)').props.onPress();
  h.setVolumes();
  await h.button('Registrar conferência').props.onPress();
  assert.equal(h.confirmed.length,0);
  h.input('Motivo da conferência manual').props.onChangeText('Etiqueta danificada');
  await h.button('Registrar conferência').props.onPress();
  assert.deepEqual(h.confirmed,[{quantidadeVolumes:50,localizacaoEstoque:'E-4,8',manualReason:'Etiqueta danificada'}]); assert.equal(h.dispatches,0);
});
test('recusa volume inválido ou localização vazia nos dois modos de conferência', async () => {
  for (const [count,loc] of [['0','A'],['1.2','A'],['1000000000','A'],['1','  '],['1','X'.repeat(61)],['1','A\nB']]) {
    assert.throws(() => logic.conferenceVolumes(count,loc));
  }
  const h=harness(); await h.open();
  h.button('Usar conferência manual (exceção)').props.onPress();
  h.input('Motivo da conferência manual').props.onChangeText('Motivo');
  h.setVolumes('1',' ');
  await h.button('Registrar conferência').props.onPress();
  assert.equal(h.confirmed.length,0);
});

test('retomada por tela é bloqueada para baixa sem confirmação', async () => {
  const h=harness({id:'outro',role:'ADMIN'}, {...pedido,statusInterno:'envio_faturamento'}, [{sequence:1,action:'DEBIT',state:'UNCERTAIN'}]);
  await h.open(); assert.equal(h.button('Retomar envio para faturar'),undefined);
  assert.equal(h.dispatches,0);
});
test('importação Omie usa sete dias locais e limita intervalo explícito', () => {
  const result = period.omieOrderPeriod('', '', new Date('2026-12-11T02:30:00Z'));
  assert.equal(result.endDate,'2026-12-10'); assert.equal(result.startDate,'2026-12-04');
  assert.throws(() => period.omieOrderPeriod('01/10/2026','10/12/2026',new Date('2026-12-11T02:30:00Z')), /31 dias/);
});

test('APK de homologação em HTTP não oferece envio com baixa real', async () => {
  const h=harness({id:'outro',role:'ADMIN'}, {...pedido,statusInterno:'conferido'}, [], "http://stockflow.example");
  await h.open(); assert.equal(h.button('Enviar para faturar'),undefined);
  assert.equal(h.dispatches,0);
});
