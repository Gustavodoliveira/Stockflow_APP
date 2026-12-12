import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

const calls = [];
const api = { post: async (url, body) => { calls.push({url,body}); return {data:{status:"pronto_faturar"}}; } };
async function load(name) {
  const source = await readFile(new URL(`../services/${name}.ts`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: () => ({api}) });
  return exports;
}
const { conferenceLines, validScan, confirmAndDispatch } = await load("conference");
const { inConference } = await load("Order");
const order = {orderSource:"OMIE", statusInterno:"separado", itens:[{produto:13, reservas:[
  {id:"1",lote:"AB",separatedQuantity:2}, {id:"2",lote:"CD",separatedQuantity:0},
]}]};
test("only fully separated Omie orders enter the conference queue", () => {
  assert.ok(inConference(order));
  assert.ok(!inConference({...order,statusInterno:"separado_com_pendencias"}));
  assert.ok(!inConference({...order,orderSource:"IAPP"}));
});
test("conference rejects wrong lots and mismatched quantities", () => {
  const lines = conferenceLines(order);
  assert.equal(lines.length,1);
  assert.equal(validScan(lines[0],{lot:"CD",quantity:"2"}),null);
  assert.equal(validScan(lines[0],{lot:"AB",quantity:"1"}),null);
  assert.equal(validScan(lines[0],{lot:"AB",quantity:"2.0"}),null);
});
test("confirmation uses one request to validate scans, debit lots and send to billing", async () => {
  const scan = validScan(conferenceLines(order)[0],{lot:" ab ",quantity:"2"});
  assert.equal(scan.reservationId,"1");
  await confirmAndDispatch("order",[scan],3,"A1");
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,"/orders/order/conferencia/confirmar-e-enviar");
  assert.equal(calls[0].body.quantidadeVolumes,3);
  assert.equal(calls[0].body.localizacaoEstoque,"A1");
});
