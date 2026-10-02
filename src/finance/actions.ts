import type { FinanceAction, FinanceObligation, FundPlanAllocation, MonthlyFinanceState } from './types';

export function createEmptyFinanceMonth(month: string, now = new Date()): MonthlyFinanceState {
  return { month, salary_cents: 0, other_income_cents: 0, living_expense_reserved_cents: 0, checkpoints: [], fund_plans: [], obligations: [], obligation_executions: [], updated_at: now.toISOString() };
}

export function normalizeFinanceName(value: string): string {
  return value.trim().toLocaleLowerCase('zh-CN')
    .replace(/[\s·・,，。.!！?？“”"'‘’（）()\-_/]/g, '')
    .replace(/(?:汽车|车辆)/g, '车')
    .replace(/贷款/g, '贷')
    .replace(/(?:费用|缴费|付款|支付)$/g, '');
}

type FinanceTarget = { kind: 'obligation'; obligation: FinanceObligation } | { kind: 'fund_plan'; plan: FundPlanAllocation };

export function resolveFinanceTarget(state: MonthlyFinanceState, title: string): { kind: 'none' } | FinanceTarget | { kind: 'ambiguous'; candidates: string[] } {
  const needle = normalizeFinanceName(title);
  const obligationMatches = state.obligations.filter((item) => [item.title, ...item.aliases].some((name) => normalizeFinanceName(name) === needle));
  const fundMatches = state.fund_plans.filter((item) => normalizeFinanceName(item.title) === needle);
  const matches: FinanceTarget[] = [
    ...obligationMatches.map((obligation): FinanceTarget => ({ kind: 'obligation', obligation })),
    ...fundMatches.map((plan): FinanceTarget => ({ kind: 'fund_plan', plan })),
  ];
  if (matches.length === 0) return { kind: 'none' };
  if (matches.length > 1) return { kind: 'ambiguous', candidates: matches.map((item) => item.kind === 'obligation' ? item.obligation.title : item.plan.title) };
  return matches[0];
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
  if ('amount_cents' in action && action.amount_cents !== undefined && !validMoney(action.amount_cents)) return '金额必须是有效的非负数。';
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
  if (action.type === 'create_obligation') {
    if (!action.title.trim()) return '固定财务责任名称不能为空。';
    if (!['monthly', 'annual', 'recurring'].includes(action.cadence)) return '固定财务责任周期无效。';
    if (action.aliases?.some((alias) => !alias.trim())) return '固定财务责任别名不能为空。';
  }
  if (action.type === 'set_obligation_execution') {
    if (!action.title.trim()) return '固定财务责任名称不能为空。';
    if (!['pending', 'completed'].includes(action.status)) return '固定财务责任执行状态无效。';
    if (action.amount_cents !== undefined && !validMoney(action.amount_cents)) return '执行金额无效。';
  }
  return null;
}

export function applyFinanceAction(current: MonthlyFinanceState | undefined, action: FinanceAction, now = new Date()): MonthlyFinanceState {
  const error = validateFinanceAction(action);
  if (error) throw new Error(error);
  const state = current ? {
    ...current,
    checkpoints: [...current.checkpoints],
    fund_plans: [...current.fund_plans],
    obligations: [...(current.obligations ?? [])],
    obligation_executions: [...(current.obligation_executions ?? [])],
  } : createEmptyFinanceMonth(action.month, now);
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
    if (!existing) {
      const resolved = resolveFinanceTarget(state, action.title);
      if (resolved.kind === 'ambiguous') throw new Error(`“${action.title}”可能指多个财务对象，请先澄清。`);
      if (resolved.kind === 'obligation') throw new Error(`“${action.title}”已是固定财务责任，请确认要更新哪一类对象。`);
    }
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
    const resolved = resolveFinanceTarget(state, action.title);
    if (resolved.kind === 'ambiguous') throw new Error(`“${action.title}”可能指多个财务对象，请先澄清。`);
    if (resolved.kind === 'obligation') throw new Error(`“${action.title}”是固定财务责任，请确认要更新专项还是固定财务责任。`);
    const existing = state.fund_plans.find((plan) => plan.title === action.title.trim());
    if (!existing) throw new Error('没有找到这个专项项目。');
    const executed = action.executed_cents ?? (action.status === 'executed' ? existing.planned_cents : existing.executed_cents);
    state.fund_plans = state.fund_plans.map((plan) => plan.id === existing.id ? { ...plan, status: action.status, executed_cents: executed, updated_at: updatedAt } : plan);
  }
  if (action.type === 'create_obligation') {
    const aliases = [...new Set((action.aliases ?? []).map((alias) => alias.trim()).filter(Boolean))];
    for (const name of [action.title, ...aliases]) {
      const resolved = resolveFinanceTarget(state, name);
      if (resolved.kind === 'ambiguous') throw new Error(`“${name}”可能指多个财务对象，请先澄清。`);
      if (resolved.kind !== 'none') throw new Error(`“${name}”已存在，未重复创建。`);
    }
    state.obligations.push({
      id: `obligation-${now.getTime()}-${state.obligations.length}`,
      title: action.title.trim(), aliases, cadence: action.cadence, created_at: updatedAt, updated_at: updatedAt,
    });
  }
  if (action.type === 'set_obligation_execution') {
    const resolved = resolveFinanceTarget(state, action.title);
    if (resolved.kind === 'none') throw new Error(`没有找到固定财务责任“${action.title}”，请先确认创建。`);
    if (resolved.kind === 'ambiguous') throw new Error(`“${action.title}”可能指多个财务对象，请先澄清。`);
    if (resolved.kind === 'fund_plan') throw new Error(`“${action.title}”是专项资金，请确认要更新专项还是固定财务责任。`);
    const existing = state.obligation_executions.find((item) => item.obligation_id === resolved.obligation.id);
    const execution = {
      id: existing?.id ?? `obligation-execution-${now.getTime()}-${state.obligation_executions.length}`,
      obligation_id: resolved.obligation.id,
      status: action.status,
      ...(action.amount_cents === undefined ? (existing?.amount_cents === undefined ? {} : { amount_cents: existing.amount_cents }) : { amount_cents: action.amount_cents }),
      ...(action.status === 'completed' ? { completed_at: updatedAt } : {}),
      updated_at: updatedAt,
    };
    state.obligation_executions = [...state.obligation_executions.filter((item) => item.obligation_id !== resolved.obligation.id), execution];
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
