import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFinanceActions } from './actions';
import { formatFinanceProposal, isExplicitFinanceConfirmation, parseFinancePlanningResponse } from './conversation';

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

test('ambiguous model result can only be a non-mutating clarification', () => {
  assert.deepEqual(parseFinancePlanningResponse({ kind: 'clarification', reply: '这笔 31800 是本月工资到账金额吗？' }), {
    kind: 'clarification', reply: '这笔 31800 是本月工资到账金额吗？',
  });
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
