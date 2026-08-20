import type { FinanceAction, FundPlanAllocation, MonthlyFinanceState } from './types';

export function createEmptyFinanceMonth(month: string, now = new Date()): MonthlyFinanceState {
  return { month, salary_cents: 0, other_income_cents: 0, living_expense_reserved_cents: 0, checkpoints: [], fund_plans: [], updated_at: now.toISOString() };
}

function isMonth(value: string): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  return true;
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
}

function validMoney(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

export function validateFinanceAction(action: FinanceAction): string | null {
  if (!isMonth(action.month)) return '月份无效。';
  if ('amount_cents' in action && !validMoney(action.amount_cents)) return '金额必须是有效的非负数。';
  if (action.type === 'add_living_expense_checkpoint') {
    if (!isDate(action.date) || !action.date.startsWith(action.month)) return '余额日期必须属于所选月份。';
    if (!validMoney(action.balance_cents)) return '余额必须是有效的非负数。';
  }
  if (action.type === 'upsert_fund_plan' || action.type === 'set_fund_plan_status') {
    if (!action.title.trim()) return '专项项目名称不能为空。';
    if (!['planned', 'pending', 'executed'].includes(action.status)) return '专项项目状态无效。';
    if ('planned_cents' in action && !validMoney(action.planned_cents)) return '计划金额无效。';
    if (action.executed_cents !== undefined && !validMoney(action.executed_cents)) return '执行金额无效。';
  }
  return null;
}

export function applyFinanceAction(current: MonthlyFinanceState | undefined, action: FinanceAction, now = new Date()): MonthlyFinanceState {
  const error = validateFinanceAction(action);
  if (error) throw new Error(error);
  const state = current ? { ...current, checkpoints: [...current.checkpoints], fund_plans: [...current.fund_plans] } : createEmptyFinanceMonth(action.month, now);
  const updatedAt = now.toISOString();

  if (action.type === 'set_salary') state.salary_cents = action.amount_cents;
  if (action.type === 'set_other_income') state.other_income_cents = action.amount_cents;
  if (action.type === 'set_living_expense_reserved') state.living_expense_reserved_cents = action.amount_cents;
  if (action.type === 'add_living_expense_checkpoint') {
    state.checkpoints.push({ id: `checkpoint-${now.getTime()}-${state.checkpoints.length}`, checkpoint_date: action.date, balance_cents: action.balance_cents, created_at: updatedAt });
    state.checkpoints.sort((a, b) => a.checkpoint_date.localeCompare(b.checkpoint_date) || a.created_at.localeCompare(b.created_at));
  }
  if (action.type === 'upsert_fund_plan') {
    const existing = state.fund_plans.find((plan) => plan.title === action.title.trim());
    const plan: FundPlanAllocation = {
      id: existing?.id ?? `fund-${now.getTime()}-${state.fund_plans.length}`,
      title: action.title.trim(),
      planned_cents: action.planned_cents,
      executed_cents: action.executed_cents ?? (action.status === 'executed' ? action.planned_cents : existing?.executed_cents ?? 0),
      status: action.status,
      updated_at: updatedAt,
    };
    state.fund_plans = [...state.fund_plans.filter((item) => item.title !== plan.title), plan];
  }
  if (action.type === 'set_fund_plan_status') {
    const existing = state.fund_plans.find((plan) => plan.title === action.title.trim());
    if (!existing) throw new Error('没有找到这个专项项目。');
    const executed = action.executed_cents ?? (action.status === 'executed' ? existing.planned_cents : existing.executed_cents);
    state.fund_plans = state.fund_plans.map((plan) => plan.id === existing.id ? { ...plan, status: action.status, executed_cents: executed, updated_at: updatedAt } : plan);
  }
  state.updated_at = updatedAt;
  return state;
}

export function applyFinanceActions(current: MonthlyFinanceState | undefined, actions: FinanceAction[], now = new Date()): MonthlyFinanceState {
  if (actions.length === 0) throw new Error('没有可执行的财务更新。');
  const month = actions[0].month;
  if (actions.some((action) => action.month !== month)) throw new Error('一份计划只能更新同一个月份。');
  return actions.reduce<MonthlyFinanceState | undefined>((state, action) => applyFinanceAction(state, action, now), current)!;
}
