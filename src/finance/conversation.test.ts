import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFinanceActions } from './actions';
import { formatFinanceProposal, isExplicitFinanceConfirmation, normalizeFinancePlanningError, parseFinancePlanningResponse, validateFinanceProposalAgainstState } from './conversation';

test('only explicit confirmation phrases authorize a pending proposal', () => {
  assert.equal(isExplicitFinanceConfirmation('确认执行'), true);
  assert.equal(isExplicitFinanceConfirmation('按这个更新'), true);
  assert.equal(isExplicitFinanceConfirmation('嗯'), false);
  assert.equal(isExplicitFinanceConfirmation('可以考虑'), false);
});

test('finance planning response accepts only the controlled action vocabulary', () => {
  const valid = parseFinancePlanningResponse({
    kind: 'proposal',
    reply: '待更新：工资 ¥31,800，生活费 ¥9,000。请回复“确认执行”后更新。',
    proposal: { month: '2026-08', actions: [
      { type: 'set_salary', month: '2026-08', amount_cents: 3180000 },
      { type: 'set_living_expense_reserved', month: '2026-08', amount_cents: 900000 },
    ] },
  });
  assert.equal(valid?.kind, 'proposal');
  assert.equal(valid?.kind === 'proposal' && valid.proposal.actions.length, 2);
  assert.equal(parseFinancePlanningResponse({ kind: 'proposal', reply: 'bad', proposal: { month: '2026-08', actions: [{ type: 'write_database', month: '2026-08' }] } }), null);
});

test('unknown obligation proposal is validated but remains non-mutating until confirmation', () => {
  const parsed = parseFinancePlanningResponse({
    kind: 'proposal',
    reply: '将物业费保存为每月固定财务责任，并记录本月已完成。请回复“确认执行”后更新。',
    proposal: { month: '2026-08', actions: [
      { type: 'create_obligation', month: '2026-08', title: '物业费', cadence: 'monthly' },
      { type: 'set_obligation_execution', month: '2026-08', title: '物业费', status: 'completed' },
    ] },
  });
  assert.equal(parsed?.kind, 'proposal');
  assert.equal(parsed?.kind === 'proposal' && parsed.proposal.actions.length, 2);
});

test('obligation completion accepts an unknown amount but rejects arbitrary fields', () => {
  const valid = parseFinancePlanningResponse({
    kind: 'proposal', reply: '记录完成。', proposal: { month: '2026-08', actions: [
      { type: 'set_obligation_execution', month: '2026-08', title: '车贷', status: 'completed' },
    ] },
  });
  assert.equal(valid?.kind, 'proposal');
  assert.equal(parseFinancePlanningResponse({
    kind: 'proposal', reply: 'bad', proposal: { month: '2026-08', actions: [
      { type: 'set_obligation_execution', month: '2026-08', title: '车贷', status: 'paid', amount: 100 },
    ] },
  }), null);
});

test('proposal preflight turns an ambiguous object conflict into clarification before confirmation', () => {
  const timestamp = new Date(2026, 7, 16, 12).toISOString();
  const state = {
    month: '2026-08', salary_cents: 0, other_income_cents: 0, living_expense_reserved_cents: 0,
    checkpoints: [], obligation_executions: [], updated_at: timestamp,
    fund_plans: [{ id: 'fund-1', title: '保险', planned_cents: 10000, executed_cents: 0, status: 'planned' as const, updated_at: timestamp }],
    obligations: [{ id: 'obligation-1', title: '宠物保险', aliases: ['保险'], cadence: 'annual' as const, created_at: timestamp, updated_at: timestamp }],
  };
  assert.match(validateFinanceProposalAgainstState({ month: '2026-08', actions: [
    { type: 'set_obligation_execution', month: '2026-08', title: '保险', status: 'completed' },
  ] }, state) ?? '', /请先澄清/);
});

test('ambiguous model result can only be a non-mutating clarification', () => {
  assert.deepEqual(parseFinancePlanningResponse({ kind: 'clarification', reply: '这笔 31800 是本月工资到账金额吗？' }), {
    kind: 'clarification', reply: '这笔 31800 是本月工资到账金额吗？',
  });
});

test('function 404 retains a safe deploy diagnostic', async () => {
  const source = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    context: new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }), { status: 404 }),
  });
  const error = await normalizeFinancePlanningError(source);
  assert.match(error.message, /FINANCE_FUNCTION_404/);
  assert.doesNotMatch(error.message, /Requested function/);
});

test('React Native response-like context is accepted without instanceof Response', async () => {
  const source = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    context: { status: 404, clone: () => ({ json: async () => ({ code: 'NOT_FOUND' }) }) },
  });
  const error = await normalizeFinancePlanningError(source);
  assert.match(error.message, /FINANCE_FUNCTION_404/);
});

test('upstream model status is distinguishable without exposing its response body', async () => {
  const source = Object.assign(new Error('failed'), {
    context: new Response(JSON.stringify({ code: 'UPSTREAM_HTTP', upstream_status: 429 }), { status: 502 }),
  });
  const error = await normalizeFinancePlanningError(source);
  assert.match(error.message, /FINANCE_UPSTREAM_429/);
});

test('confirmed batch replaces same-month salary and applies one coherent proposal', () => {
  const now = new Date(2026, 7, 20, 12);
  const first = applyFinanceActions(undefined, [{ type: 'set_salary', month: '2026-08', amount_cents: 3000000 }], now);
  const corrected = applyFinanceActions(first, [
    { type: 'set_salary', month: '2026-08', amount_cents: 3180000 },
    { type: 'set_living_expense_reserved', month: '2026-08', amount_cents: 900000 },
    { type: 'upsert_fund_plan', month: '2026-08', title: '车险', planned_cents: 450000, status: 'planned' },
  ], now);
  assert.equal(corrected.salary_cents, 3180000);
  assert.equal(corrected.living_expense_reserved_cents, 900000);
  assert.equal(corrected.fund_plans.length, 1);
});

test('a proposal cannot mix months', () => {
  assert.throws(() => applyFinanceActions(undefined, [
    { type: 'set_salary', month: '2026-08', amount_cents: 3180000 },
    { type: 'set_living_expense_reserved', month: '2026-09', amount_cents: 900000 },
  ]), /同一个月份/);
});

test('proposal display is derived from validated actions and states that it is not written yet', () => {
  const text = formatFinanceProposal({ month: '2026-08', actions: [
    { type: 'set_salary', month: '2026-08', amount_cents: 3180000 },
    { type: 'upsert_fund_plan', month: '2026-08', title: '车险', planned_cents: 450000, status: 'planned' },
  ] });
  assert.match(text, /工资\/薪资：¥31,800/);
  assert.match(text, /专项「车险」：¥4,500/);
  assert.match(text, /尚未写入/);
  assert.match(text, /确认执行/);
});
