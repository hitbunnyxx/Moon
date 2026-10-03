import type { AssetSnapshot } from './types';
export function deriveAssetView(snapshots: AssetSnapshot[]) {
  const latest = [...snapshots].sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date) || a.recorded_at.localeCompare(b.recorded_at)).at(-1);
  if (!latest) return null;
  const fundsTotal = latest.funds.reduce((sum, fund) => sum + fund.amount_cents, 0);
  const composition = [
    { label: '基金合计', amount_cents: fundsTotal },
    { label: '银行黄金', amount_cents: latest.bank_gold_cents },
    { label: '银行卡余额', amount_cents: latest.bank_card_balance_cents },
    { label: '其他零钱 / 余额', amount_cents: latest.other_balances_cents },
    { label: '定期存款', amount_cents: latest.fixed_term_deposit_cents },
  ];
  return {
    snapshot_date: latest.snapshot_date, funds: latest.funds, funds_total_cents: fundsTotal,
    total_assets_cents: composition.reduce((sum, item) => sum + item.amount_cents, 0), composition,
    bank_card_allocation_status: latest.bank_card_allocation_status,
    earmarked_amount_cents: latest.earmarked_amount_cents,
    spendable_cash_cents: null,
    allocation_note: '银行卡含专项资金，未拆分',
  };
}

import type { FinanceViewModel, FundPlanStatus, MonthlyFinanceState } from './types';

const STATUSES: FundPlanStatus[] = ['executed', 'pending', 'planned'];

export function deriveFinanceView(state: MonthlyFinanceState): FinanceViewModel {
  const checkpoints = [...state.checkpoints].sort((a, b) => a.checkpoint_date.localeCompare(b.checkpoint_date) || a.created_at.localeCompare(b.created_at));
  const latestBalance = checkpoints.at(-1)?.balance_cents ?? state.living_expense_reserved_cents;
  const totalIncome = state.salary_cents + state.other_income_cents;
  const plannedFunds = state.fund_plans.reduce((sum, plan) => sum + plan.planned_cents, 0);
  const livingSpent = Math.max(0, state.living_expense_reserved_cents - latestBalance);
  const executionAmounts = Object.fromEntries(STATUSES.map((status) => [status, state.fund_plans.filter((plan) => plan.status === status).reduce((sum, plan) => sum + plan.planned_cents, 0)])) as Record<FundPlanStatus, number>;
  const executedCents = state.fund_plans.reduce((sum, plan) => sum + Math.min(plan.planned_cents, plan.executed_cents), 0);
  const percent = (value: number, total: number) => total > 0 ? Math.round(value / total * 100) : 0;
  return {
    month: state.month,
    salary_cents: state.salary_cents,
    other_income_cents: state.other_income_cents,
    total_income_cents: totalIncome,
    living_expense_reserved_cents: state.living_expense_reserved_cents,
    living_expense_balance_cents: latestBalance,
    living_expense_spent_cents: livingSpent,
    living_expense_remaining_percent: percent(latestBalance, state.living_expense_reserved_cents),
    planned_funds_cents: plannedFunds,
    disposable_cents: totalIncome - state.living_expense_reserved_cents - plannedFunds,
    checkpoints,
    fund_plans: state.fund_plans,
    obligations: (state.obligations ?? []).map((obligation) => ({
      ...obligation,
      execution: (state.obligation_executions ?? []).find((item) => item.obligation_id === obligation.id) ?? null,
    })),
    execution: Object.fromEntries(STATUSES.map((status) => [status, { amount_cents: executionAmounts[status], percent: percent(executionAmounts[status], plannedFunds) }])) as FinanceViewModel['execution'],
    execution_percent: percent(executedCents, plannedFunds),
  };
}
