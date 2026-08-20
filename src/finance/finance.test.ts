import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFinanceAction } from './actions';
import { deriveFinanceView } from './derive';
import { parseFinanceMessage } from './parser';

const now = new Date(2026, 7, 16, 12);

test('salary correction replaces the same month value instead of adding income', () => {
  const first = applyFinanceAction(undefined, { type: 'set_salary', month: '2026-08', amount_cents: 3200000 }, now);
  const corrected = applyFinanceAction(first, { type: 'set_salary', month: '2026-08', amount_cents: 3300000 }, now);
  assert.equal(corrected.salary_cents, 3300000);
  assert.equal(deriveFinanceView(corrected).total_income_cents, 3300000);
});

test('same-month checkpoints append and latest balance drives the snapshot', () => {
  let state = applyFinanceAction(undefined, { type: 'set_living_expense_reserved', month: '2026-08', amount_cents: 800000 }, now);
  state = applyFinanceAction(state, { type: 'add_living_expense_checkpoint', month: '2026-08', date: '2026-08-08', balance_cents: 650000 }, new Date(2026, 7, 8, 12));
  state = applyFinanceAction(state, { type: 'add_living_expense_checkpoint', month: '2026-08', date: '2026-08-16', balance_cents: 420000 }, now);
  const view = deriveFinanceView(state);
  assert.equal(view.checkpoints.length, 2);
  assert.equal(view.living_expense_balance_cents, 420000);
  assert.equal(view.living_expense_spent_cents, 380000);
});

test('fund plan status drives execution progress', () => {
  let state = applyFinanceAction(undefined, { type: 'upsert_fund_plan', month: '2026-08', title: '旅行', planned_cents: 200000, status: 'planned' }, now);
  state = applyFinanceAction(state, { type: 'set_fund_plan_status', month: '2026-08', title: '旅行', status: 'executed' }, now);
  assert.equal(deriveFinanceView(state).execution_percent, 100);
});

test('deterministic parser emits fixed finance actions', () => {
  assert.deepEqual(parseFinanceMessage('2026年8月工资更正为33000', now), { ok: true, action: { type: 'set_salary', month: '2026-08', amount_cents: 3300000 }, confirmation: '2026-08 工资已更新。' });
  const checkpoint = parseFinanceMessage('今天生活费还剩4200', now);
  assert.equal(checkpoint.ok && checkpoint.action.type, 'add_living_expense_checkpoint');
});
