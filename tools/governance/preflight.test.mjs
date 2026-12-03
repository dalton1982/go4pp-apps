import assert from "node:assert/strict";
import test from "node:test";
import { assess, runPreflight } from "./preflight.mjs";

const now = Math.floor(Date.now()/1000);
const publicKey = seat => Buffer.alloc(32,seat + 1).toString("base64");
const payer = seat => "rla1" + String(seat + 1).padStart(40,"0");
function fixture() {
  return {
    summary:{ chain:"rla-mainnet-1", regime:"producao", currency:"RLA", validator_hosts:1, provider_gateway:"unavailable",
      cadeia:{ rede:"rla-mainnet-1", protocolo:8, unidade:1_000_000, versao:"0.7.0", versao_minima:"0.7.0",
        altura:100, tempo:now, validadores:7, taxa_por_transacao:"1000", taxa_base:"1000", propostas_em_votacao:0,
        genesis_file_sha256:"6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d" } },
    operators:{ caucao_exigida:"50000000", validadores:Array.from({length:7},(_,seat) => ({validador:publicKey(seat),poder:1})) },
    parameters:{ votacao_seg:259200, atraso_seg:86400, quorum_bp:0, aprovacao_bp:6667, deposito_proposta:10_000_000, taxa:"1000" },
    incentives:{ rede:"rla-mainnet-1", protocolo:8, altura:100, recompensas_ativas:false,
      carteira_venda:payer(17), fundo:"500000000000000000", saldo:"500000000000000000" },
    proposals:[],
  };
}
function bind(report, count, sameWallet = false) {
  report.operators.validadores.slice(0,count).forEach((seat,index) => {
    seat.operador = {endereco:payer(sameWallet ? 0 : index),caucao:"50000000",afastado:0};
  });
}
test("clearly describes observed economic gates and exact minor units", () => {
  const source = fixture();
  const result = assess(source,now);
  assert.equal(result.voting.depositPlusObservedFee.rla,"10.001");
  assert.equal(result.incentives.remaining.rla,"500000000000");
  assert.equal(result.incentives.rewards,"disabled_reported");
  assert.equal(result.sale.status,"locked_by_reviewed_release_rules");
  assert.equal(result.voting.requiredYesPower,5);
  assert.equal(result.voting.powerStillNeeded,5);
  assert.deepEqual(result.blockers,["insufficient_linked_validator_power","all_validators_reported_on_one_host"]);
  const json = JSON.stringify(result);
  assert.ok(!json.includes(publicKey(0)) && !json.includes(payer(17)));
});
test("expects strictly more than two thirds of all active power", () => {
  const source = fixture();
  source.summary.validator_hosts = 7;
  bind(source,4);
  assert.equal(assess(source,now).voting.powerStillNeeded,1);
  bind(source,5);
  const enough = assess(source,now);
  assert.equal(enough.voting.requiredYesSeatsIfEqualWeights,5);
  assert.equal(enough.voting.minimumEligibleWalletsForYesThreshold,5);
  assert.equal(enough.publicPreflight,"manual_checks_required");
  assert.deepEqual(enough.blockers,[]);
  const json = JSON.stringify(enough);
  assert.ok(!json.includes(payer(0)) && !json.includes(publicKey(0)));
  source.operators.validadores[4].operador.afastado = now;
  assert.equal(assess(source,now).voting.eligiblePower,4);
});
test("scores weighted seats and reports concentrated operator power safely", () => {
  const source = fixture();
  source.summary.validator_hosts = 7;
  bind(source,5,true);
  source.operators.validadores[0].poder = 2;
  const result = assess(source,now);
  assert.equal(result.voting.totalPower,8);
  assert.equal(result.voting.requiredYesPower,6);
  assert.equal(result.voting.eligiblePower,6);
  assert.equal(result.voting.minimumEligibleWalletsForYesThreshold,1);
  assert.equal(result.voting.requiredYesSeatsIfEqualWeights,null);
  assert.ok(result.blockers.includes("one_wallet_has_the_validator_yes_threshold"));
});
test("rejects wrong chain, protocol, genesis, cross-report identity and duplicate validators", () => {
  for (const change of [
    report => { report.summary.chain = "rla-test"; },
    report => { report.summary.cadeia.protocolo = 9; },
    report => { report.summary.cadeia.genesis_file_sha256 = "4".repeat(64); },
    report => { report.incentives.rede = "rla-test"; },
    report => { report.operators.validadores[1].validador = report.operators.validadores[0].validador; },
  ]) {
    const source = fixture();
    change(source);
    assert.throws(() => assess(source,now),/Invalid or inconsistent/);
  }
});
test("flags stale public data and avoids guessing sale status under another release", () => {
  const source = fixture();
  source.summary.cadeia.versao = "0.8.0";
  source.summary.cadeia.tempo = now - 190;
  source.incentives.recompensas_ativas = true;
  const result = assess(source,now);
  assert.ok(result.blockers.includes("ledger_time_outside_preflight_window"));
  assert.equal(result.sale.status,"unverified_for_reported_release");
  assert.equal(result.incentives.rewards,"enabled_reported");
});
test("keeps release pins and omits proposal authors, votes and descriptions", () => {
  const source = fixture();
  source.proposals.push({
    id:"p2", tipo:"versao", estado:"aprovada", versao:"0.8.0", sha256:"4".repeat(64), aplicar_em:now + 2000,
    autor:payer(0), descricao:"Synthetic release candidate", votos_validadores:{[publicKey(0)]:{operador:payer(0),opcao:"sim"}},
  });
  const result = assess(source,now);
  assert.equal(result.proposals.versionPins[0].executableSha256,"4".repeat(64));
  assert.ok(result.blockers.includes("another_release_proposal_is_pending"));
  const out = JSON.stringify(result);
  assert.ok(!out.includes("Synthetic release candidate") && !out.includes(publicKey(0)) && !out.includes(payer(0)));
});
test("uses five public HTTPS GETs with no credentials and rejects redirects", async () => {
  const source = fixture();
  const endpoints = new Map([
    ["/rede/api/resumo",source.summary],
    ["/rede/api/cadeia/operadores",source.operators],
    ["/rede/api/cadeia/parametros",source.parameters],
    ["/rede/api/cadeia/incentivos",source.incentives],
    ["/rede/api/cadeia/propostas",source.proposals],
  ]);
  const requests = [];
  const result = await runPreflight(async (url,options) => {
    assert.equal(url.origin,"https://go4pp.com");
    assert.equal(url.search,"");
    assert.equal(options.method,"GET");
    assert.equal(options.redirect,"error");
    assert.equal(options.credentials,"omit");
    assert.equal(options.headers.authorization,undefined);
    assert.ok(endpoints.has(url.pathname));
    requests.push(url.pathname);
    return Response.json(endpoints.get(url.pathname));
  });
  assert.equal(result.network.height,100);
  assert.deepEqual(requests.sort(),[...endpoints.keys()].sort());
  await assert.rejects(runPreflight(async () => Response.redirect("https://example.invalid/")),/unavailable or invalid: summary/);
});
test("ends immediately after a wrong summary and never emits raw response text", async () => {
  const source = fixture();
  source.summary.cadeia.rede = "other";
  let calls = 0;
  await assert.rejects(runPreflight(async () => {
    calls++;
    return Response.json(source.summary);
  }),/official network identity/);
  assert.equal(calls,1);
});
