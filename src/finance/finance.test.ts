import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFinanceAction, applyFinanceActions, resolveFinanceTarget } from './actions';
import { deriveFinanceView } from './derive';
import { parseFinanceMessage } from './parser';
import { migrateFinanceV1 } from './migration';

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

test('existing car-loan obligation is marked completed for the current month', () => {
  let state = applyFinanceAction(undefined, { type: 'create_obligation', month: '2026-08', title: '汽车贷款', aliases: ['车贷'], cadence: 'monthly' }, now);
  state = applyFinanceAction(state, { type: 'set_obligation_execution', month: '2026-08', title: '车贷', status: 'completed' }, now);
  assert.equal(state.obligations.length, 1);
  assert.equal(state.obligation_executions[0].status, 'completed');
  assert.equal(state.obligation_executions[0].amount_cents, undefined);
});

test('unknown obligation is created and completed atomically only when actions execute', () => {
  const proposal = [
    { type: 'create_obligation', month: '2026-08', title: '物业费', cadence: 'monthly' },
    { type: 'set_obligation_execution', month: '2026-08', title: '物业费', status: 'completed' },
  ] as const;
  const before = createEmptyFinanceMonthForTest();
  assert.equal(before.obligations.length, 0);
  const after = applyFinanceActions(before, [...proposal], now);
  assert.equal(after.obligations[0].title, '物业费');
  assert.equal(after.obligation_executions[0].status, 'completed');
});

test('existing allocation is resolved instead of creating a duplicate obligation', () => {
  const state = applyFinanceAction(undefined, { type: 'upsert_fund_plan', month: '2026-08', title: '车险', planned_cents: 450000, status: 'planned' }, now);
  assert.equal(resolveFinanceTarget(state, '车险').kind, 'fund_plan');
  assert.throws(() => applyFinanceAction(state, { type: 'create_obligation', month: '2026-08', title: '车险', cadence: 'annual' }, now), /已存在/);
  const completed = applyFinanceAction(state, { type: 'set_fund_plan_status', month: '2026-08', title: '车险', status: 'executed' }, now);
  assert.equal(completed.fund_plans.length, 1);
  assert.equal(completed.fund_plans[0].status, 'executed');
});

test('ambiguous name conflict requires clarification instead of a silent merge', () => {
  let state = applyFinanceAction(undefined, { type: 'upsert_fund_plan', month: '2026-08', title: '保险', planned_cents: 300000, status: 'planned' }, now);
  state = { ...state, obligations: [{ id: 'obligation-existing', title: '宠物保险', aliases: ['保险'], cadence: 'annual', created_at: now.toISOString(), updated_at: now.toISOString() }] };
  assert.equal(resolveFinanceTarget(state, '保险').kind, 'ambiguous');
  assert.throws(() => applyFinanceAction(state, { type: 'set_obligation_execution', month: '2026-08', title: '保险', status: 'completed' }, now), /请先澄清/);
});

test('Finance v0.1 months migrate without changing existing facts', () => {
  const legacy = [{
    month: '2026-08', salary_cents: 3180000, other_income_cents: 0, living_expense_reserved_cents: 900000,
    checkpoints: [], fund_plans: [{ id: 'fund-1', title: '旅行', planned_cents: 200000, executed_cents: 0, status: 'planned', updated_at: now.toISOString() }],
    updated_at: now.toISOString(),
  }];
  const migrated = migrateFinanceV1(legacy);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.months[0].salary_cents, 3180000);
  assert.equal(migrated.months[0].fund_plans[0].title, '旅行');
  assert.deepEqual(migrated.months[0].obligation_executions, []);
  assert.deepEqual(migrated.obligations, []);
});

function createEmptyFinanceMonthForTest() {
  return {
    month: '2026-08', salary_cents: 0, other_income_cents: 0, living_expense_reserved_cents: 0,
    checkpoints: [], fund_plans: [], obligations: [], obligation_executions: [], updated_at: now.toISOString(),
  };
}
