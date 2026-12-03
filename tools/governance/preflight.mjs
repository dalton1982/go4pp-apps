import { pathToFileURL } from "node:url";

const origin = "https://go4pp.com";
const official = Object.freeze({
  chain: "rla-mainnet-1",
  protocol: 8,
  genesisSha256: "6a69642757db6edae15a00647ee9416fe4ae812542439ba227c57bdb1a5c863d",
  unit: 1_000_000,
  reviewedRelease: "0.7.0",
});
const paths = Object.freeze({
  summary: "/rede/api/resumo",
  operators: "/rede/api/cadeia/operadores",
  parameters: "/rede/api/cadeia/parametros",
  incentives: "/rede/api/cadeia/incentivos",
  proposals: "/rede/api/cadeia/propostas",
});
const codeVersion = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const wallet = /^rla1[0-9a-f]{40}$/;
const validatorKey = /^[A-Za-z0-9+/]{43}=$/;
const digest = /^[0-9a-f]{64}$/;

class PreflightError extends Error {}
function requireValue(ok, field) {
  if (!ok) throw new PreflightError("Invalid or inconsistent " + field);
}
function integer(value, field, min = 0, max = Number.MAX_SAFE_INTEGER) {
  requireValue(Number.isSafeInteger(value) && value >= min && value <= max, field);
  return value;
}
function atoms(value, field) {
  if (typeof value === "number") integer(value, field);
  else requireValue(typeof value === "string" && /^(0|[1-9]\d{0,19})$/.test(value), field);
  return BigInt(value);
}
function amount(value) {
  const unit = BigInt(official.unit);
  const whole = value / unit;
  const fraction = String(value % unit).padStart(6,"0").replace(/0+$/,"");
  return { minorUnits: String(value), rla: whole.toString() + (fraction ? "." + fraction : "") };
}
function checkSnapshot(summary) {
  const state = summary?.cadeia;
  requireValue(summary?.chain === official.chain && state?.rede === official.chain &&
    state.protocolo === official.protocol && state.genesis_file_sha256 === official.genesisSha256 &&
    state.unidade === official.unit && summary.regime === "producao" && summary.currency === "RLA", "official network identity");
  requireValue(codeVersion.test(state.versao) && codeVersion.test(state.versao_minima), "release version");
  return state;
}
function operatorPower(operators, validatorCount) {
  requireValue(Array.isArray(operators?.validadores), "validator seats");
  const keys = new Set();
  const powerByWallet = new Map();
  let seats = 0, linkedSeats = 0, eligibleSeats = 0, bondedEligibleSeats = 0, total = 0, eligible = 0;
  const bond = atoms(operators.caucao_exigida,"operator bond");
  for (const seat of operators.validadores) {
    requireValue(validatorKey.test(seat?.validador) && !keys.has(seat.validador), "unique validator seat");
    keys.add(seat.validador);
    const power = integer(seat.poder,"validator power",0,1000);
    if (power === 0) continue;
    seats++;
    total += power;
    const operator = seat.operador;
    if (!operator) continue;
    if (operator.endereco) {
      requireValue(wallet.test(operator.endereco),"operator wallet");
      linkedSeats++;
    }
    const inactive = integer(operator.afastado ?? 0,"operator suspension");
    const held = atoms(operator.caucao ?? 0,"posted operator bond");
    if (!operator.endereco || inactive) continue;
    powerByWallet.set(operator.endereco, (powerByWallet.get(operator.endereco) || 0) + power);
    eligible += power;
    eligibleSeats++;
    if (held >= bond) bondedEligibleSeats++;
  }
  requireValue(total > 0 && seats === validatorCount && Number.isSafeInteger(total), "active validator count");
  const required = Number(BigInt(total) * 2n / 3n + 1n);
  const walletPowers = [...powerByWallet.values()].sort((left,right) => right - left);
  let coalitionPower = 0;
  const coalitionIndex = walletPowers.findIndex(power => (coalitionPower += power) >= required);
  return { seats, linkedSeats, eligibleSeats, bondedEligibleSeats, distinctEligibleWallets:powerByWallet.size,
    totalPower:total, eligiblePower:eligible, requiredYesPower:required, powerStillNeeded:Math.max(0,required - eligible),
    requiredYesSeatsIfEqualWeights:total % seats === 0 && operators.validadores.every(s => !s.poder || s.poder === total / seats)
      ? Math.floor(seats * 2 / 3) + 1 : null,
    minimumEligibleWalletsForYesThreshold:coalitionIndex < 0 ? null : coalitionIndex + 1,
    bondPerSeat:amount(bond) };
}
function proposalCounts(proposals) {
  requireValue(Array.isArray(proposals) && proposals.length <= 512, "proposal list");
  let voting = 0, approved = 0, versionsVoting = 0, versionsApproved = 0;
  const versionPins = [];
  for (const proposal of proposals) {
    requireValue(proposal && typeof proposal === "object" && typeof proposal.estado === "string", "proposal shape");
    if (proposal.estado === "votacao") voting++;
    if (proposal.estado === "aprovada") approved++;
    if (proposal.tipo !== "versao") continue;
    if (proposal.estado === "votacao") versionsVoting++;
    if (proposal.estado === "aprovada") versionsApproved++;
    if (["aprovada","aplicada"].includes(proposal.estado)) {
      requireValue(/^p[1-9]\d{0,15}$/.test(proposal.id) && codeVersion.test(proposal.versao) &&
        digest.test(proposal.sha256), "approved release pin");
      versionPins.push({ id:proposal.id, status:proposal.estado, release:proposal.versao,
        executableSha256:proposal.sha256, applyAt:integer(proposal.aplicar_em,"release activation",1) });
    }
  }
  return { total:proposals.length, voting, approved, versionsVoting, versionsApproved, versionPins };
}
export function assess({summary,operators,parameters,incentives,proposals}, now = Math.floor(Date.now()/1000)) {
  const state = checkSnapshot(summary);
  const height = integer(state.altura,"network height",1);
  const blockTime = integer(state.tempo,"block time",1);
  requireValue(incentives?.rede === official.chain && incentives.protocolo === official.protocol &&
    typeof incentives.recompensas_ativas === "boolean", "incentive network identity");
  const incentiveHeight = integer(incentives.altura,"incentive height",1);
  const fund = atoms(incentives.fundo,"pioneer fund");
  const balance = atoms(incentives.saldo,"pioneer balance");
  requireValue(balance <= fund && wallet.test(incentives.carteira_venda), "pioneer balance or sale allocation");
  const voteSeconds = integer(parameters?.votacao_seg,"voting period",86400,30*86400);
  const timelockSeconds = integer(parameters?.atraso_seg,"timelock",86400,30*86400);
  const holderApprovalBP = integer(parameters?.aprovacao_bp,"holder approval",6667,10000);
  requireValue(parameters?.quorum_bp === 0, "holder participation rule");
  const deposit = atoms(parameters?.deposito_proposta,"proposal deposit");
  const fee = atoms(state.taxa_por_transacao,"current transaction fee");
  const baseFee = atoms(parameters?.taxa,"base transaction fee");
  requireValue(baseFee === atoms(state.taxa_base,"reported base fee"), "base fee snapshots");
  const votes = operatorPower(operators,integer(state.validadores,"validator count",7));
  const hostCount = integer(summary.validator_hosts,"published validator host count",1,votes.seats);
  const active = proposalCounts(proposals);
  requireValue(active.voting === integer(state.propostas_em_votacao,"open proposal count"), "proposal snapshots");
  const observedReviewedRelease = state.versao === official.reviewedRelease &&
    state.versao_minima === official.reviewedRelease && active.versionPins.every(pin => pin.status !== "aplicada");
  const saleStatus = observedReviewedRelease ? "locked_by_reviewed_release_rules" : "unverified_for_reported_release";
  const blockers = [];
  if (now - blockTime > 180 || blockTime - now > 45) blockers.push("ledger_time_outside_preflight_window");
  if (Math.abs(height - incentiveHeight) > 20) blockers.push("incentive_snapshot_too_far_from_network_head");
  if (votes.eligiblePower < votes.requiredYesPower) blockers.push("insufficient_linked_validator_power");
  if (votes.bondedEligibleSeats < votes.eligibleSeats) blockers.push("eligible_validator_bond_below_reported_requirement");
  if (votes.minimumEligibleWalletsForYesThreshold === 1) blockers.push("one_wallet_has_the_validator_yes_threshold");
  if (hostCount === 1) blockers.push("all_validators_reported_on_one_host");
  if (active.versionsVoting + active.versionsApproved) blockers.push("another_release_proposal_is_pending");
  if (active.voting + active.approved >= 8) blockers.push("active_proposal_limit_reached");
  if (active.total === 512) blockers.push("proposal_storage_limit_reached");
  return {
    network:{ chain:official.chain, protocol:official.protocol, genesisSha256:official.genesisSha256,
      height, blockTime, version:state.versao, minimumVersion:state.versao_minima, validatorHosts:hostCount },
    voting:{ voteSeconds, timelockSeconds, earliestRequestedActivationIfOpenedAtObservedBlock:blockTime + voteSeconds + timelockSeconds, holderApprovalBP, holderQuorumBP:0, validatorYesRule:"strictly_more_than_two_thirds_of_total_active_power",
      deposit:amount(deposit), fee:amount(fee), baseFee:amount(baseFee), depositPlusObservedFee:amount(deposit + fee), ...votes },
    proposals:active,
    incentives:{ observedAtHeight:incentiveHeight, rewards:incentives.recompensas_ativas ? "enabled_reported" : "disabled_reported",
      fund:amount(fund), remaining:amount(balance), providerGateway:summary.provider_gateway === "unavailable" ? "unavailable_reported" : "unverified" },
    sale:{ status:saleStatus, basis:observedReviewedRelease ? "reviewed_v0.7.0_consensus_rules_and_gateway_version" : "no_sale_activation_flag_in_public_api" },
    publicPreflight: blockers.length ? "blocked" : "manual_checks_required",
    blockers,
  };
}
async function readPublic(fetcher, name, path) {
  try {
    const response = await fetcher(new URL(path,origin),{
      method:"GET", headers:{accept:"application/json"}, credentials:"omit", redirect:"error", cache:"no-store",
      signal:AbortSignal.timeout(7000),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json") || !response.body) throw new Error();
    const limit = name === "proposals" ? 8 * 1024 * 1024 : name === "operators" ? 512 * 1024 : 64 * 1024;
    const chunks = [];
    let size = 0;
    for await (const part of response.body) {
      size += part.length;
      if (size > limit) throw new Error();
      chunks.push(Buffer.from(part));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new PreflightError("Public endpoint unavailable or invalid: " + name);
  }
}
export async function runPreflight(fetcher = fetch) {
  const summary = await readPublic(fetcher,"summary",paths.summary);
  checkSnapshot(summary);
  const entries = Object.entries(paths).filter(([name]) => name !== "summary");
  const reports = await Promise.all(entries.map(async ([name,path]) => [name,await readPublic(fetcher,name,path)]));
  return assess({summary,...Object.fromEntries(reports)});
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runPreflight();
    console.log(JSON.stringify(result,null,2));
    if (result.blockers.length) process.exitCode = 2;
  } catch (error) {
    console.error(error instanceof PreflightError ? error.message : "Preflight could not complete safely.");
    process.exitCode = 1;
  }
}
