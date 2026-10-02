import { applyFinanceActions, createEmptyFinanceMonth, validateFinanceAction } from './actions';
import type { FinanceAction, MonthlyFinanceState } from './types';

export type FinanceConversationTurn = { role: 'user' | 'assistant'; text: string };
export type FinanceProposal = { month: string; actions: FinanceAction[] };
export type FinancePlanningResponse =
  | { kind: 'clarification'; reply: string }
  | { kind: 'proposal'; reply: string; proposal: FinanceProposal };

type FunctionErrorLike = Error & { context?: unknown };
type FunctionErrorResponse = {
  status: number;
  clone: () => { json: () => Promise<unknown> };
};

const ACTION_TYPES = new Set<FinanceAction['type']>([
  'set_salary', 'set_other_income', 'set_living_expense_reserved',
  'add_living_expense_checkpoint', 'upsert_fund_plan', 'set_fund_plan_status',
  'create_obligation', 'set_obligation_execution',
]);

export function isExplicitFinanceConfirmation(text: string): boolean {
  return /^(确认|确认执行|执行|按这个更新|就这样|可以执行)[。！!\s]*$/.test(text.trim());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseAction(value: unknown): FinanceAction | null {
  if (!isRecord(value) || typeof value.type !== 'string' || !ACTION_TYPES.has(value.type as FinanceAction['type'])) return null;
  if (typeof value.month !== 'string') return null;
  if (['set_salary', 'set_other_income', 'set_living_expense_reserved'].includes(value.type)
    && (typeof value.amount_cents !== 'number' || !Number.isSafeInteger(value.amount_cents))) return null;
  if (value.type === 'add_living_expense_checkpoint'
    && (typeof value.date !== 'string' || typeof value.balance_cents !== 'number' || !Number.isSafeInteger(value.balance_cents))) return null;
  if ((value.type === 'upsert_fund_plan' || value.type === 'set_fund_plan_status')
    && (typeof value.title !== 'string' || typeof value.status !== 'string')) return null;
  if (value.type === 'upsert_fund_plan' && (typeof value.planned_cents !== 'number' || !Number.isSafeInteger(value.planned_cents))) return null;
  if (value.type === 'create_obligation'
    && (typeof value.title !== 'string' || typeof value.cadence !== 'string'
      || (value.aliases !== undefined && (!Array.isArray(value.aliases) || value.aliases.some((alias) => typeof alias !== 'string'))))) return null;
  if (value.type === 'set_obligation_execution'
    && (typeof value.title !== 'string' || typeof value.status !== 'string'
      || (value.amount_cents !== undefined && (typeof value.amount_cents !== 'number' || !Number.isSafeInteger(value.amount_cents))))) return null;
  const action = value as unknown as FinanceAction;
  return validateFinanceAction(action) ? null : action;
}

export function parseFinancePlanningResponse(value: unknown): FinancePlanningResponse | null {
  if (!isRecord(value) || typeof value.kind !== 'string' || typeof value.reply !== 'string' || !value.reply.trim()) return null;
  if (value.kind === 'clarification') return { kind: 'clarification', reply: value.reply.trim() };
  if (value.kind !== 'proposal' || !isRecord(value.proposal)) return null;
  const proposal = value.proposal;
  if (typeof proposal.month !== 'string' || !Array.isArray(proposal.actions)) return null;
  if (proposal.actions.length === 0 || proposal.actions.length > 12) return null;
  const actions = proposal.actions.map(parseAction);
  if (actions.some((action) => action === null)) return null;
  if (actions.some((action) => action!.month !== proposal.month)) return null;
  return { kind: 'proposal', reply: value.reply.trim(), proposal: { month: proposal.month, actions: actions as FinanceAction[] } };
}

export function compactFinanceState(states: MonthlyFinanceState[], month: string): MonthlyFinanceState | null {
  const current = states.find((state) => state.month === month);
  if (current) return current;
  const obligations = states.find((state) => state.obligations?.length)?.obligations ?? [];
  return obligations.length ? { ...createEmptyFinanceMonth(month), obligations } : null;
}

export function currentLocalMonth(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatMoney(cents: number): string {
  return `¥${(cents / 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
}

export function formatFinanceProposal(proposal: FinanceProposal): string {
  const statusLabels = { planned: '未开始', pending: '执行中', executed: '已执行' } as const;
  const lines = proposal.actions.map((action) => {
    if (action.type === 'set_salary') return `工资/薪资：${formatMoney(action.amount_cents)}`;
    if (action.type === 'set_other_income') return `其他收入：${formatMoney(action.amount_cents)}`;
    if (action.type === 'set_living_expense_reserved') return `生活费预留：${formatMoney(action.amount_cents)}`;
    if (action.type === 'add_living_expense_checkpoint') return `${action.date} 生活费余额：${formatMoney(action.balance_cents)}`;
    if (action.type === 'upsert_fund_plan') return `专项「${action.title}」：${formatMoney(action.planned_cents)} · ${statusLabels[action.status]}`;
    if (action.type === 'set_fund_plan_status') return `专项「${action.title}」状态：${statusLabels[action.status]}${action.executed_cents === undefined ? '' : ` · 已执行 ${formatMoney(action.executed_cents)}`}`;
    if (action.type === 'create_obligation') return `新建固定财务责任「${action.title}」· ${action.cadence === 'monthly' ? '每月' : action.cadence === 'annual' ? '每年' : '周期性'}`;
    return `固定财务责任「${action.title}」：${action.status === 'completed' ? '本期已完成' : '本期待处理'}${action.amount_cents === undefined ? ' · 金额未知' : ` · ${formatMoney(action.amount_cents)}`}`;
  });
  return `待更新 ${proposal.month}：\n${lines.map((line) => `• ${line}`).join('\n')}\n\n以上内容尚未写入。请回复“确认执行”后更新。`;
}

export function validateFinanceProposalAgainstState(proposal: FinanceProposal, state: MonthlyFinanceState | null): string | null {
  try {
    applyFinanceActions(state ?? createEmptyFinanceMonth(proposal.month), proposal.actions);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : '这份财务计划需要先澄清。';
  }
}

function safeDiagnosticMessage(status: number, code?: string, upstreamStatus?: number): string {
  if (status === 401) return '财务服务鉴权失败 [FINANCE_FUNCTION_401]。';
  if (status === 404) return '财务服务尚未部署或名称不匹配 [FINANCE_FUNCTION_404]。';
  if (code === 'UPSTREAM_HTTP') return `财务模型服务返回错误 [FINANCE_UPSTREAM_${upstreamStatus ?? 'HTTP'}]。`;
  if (code === 'UPSTREAM_TIMEOUT') return '财务模型服务超时 [FINANCE_UPSTREAM_TIMEOUT]。';
  if (code === 'UPSTREAM_NETWORK') return '财务模型服务网络失败 [FINANCE_UPSTREAM_NETWORK]。';
  if (code === 'UPSTREAM_INVALID_JSON') return '财务模型响应无法解析 [FINANCE_UPSTREAM_INVALID_JSON]。';
  if (code === 'UPSTREAM_SCHEMA_INVALID') return '财务模型响应格式无效 [FINANCE_MODEL_SCHEMA_INVALID]。';
  return `财务服务请求失败 [FINANCE_FUNCTION_${status || 500}]。`;
}

export async function normalizeFinancePlanningError(error: unknown): Promise<Error> {
  const candidate = error as FunctionErrorLike;
  const context = candidate?.context as Partial<FunctionErrorResponse> | undefined;
  const response = context && typeof context.status === 'number' && typeof context.clone === 'function'
    ? context as FunctionErrorResponse
    : null;
  if (!response) return error instanceof Error ? error : new Error('财务服务请求失败 [FINANCE_CLIENT_UNKNOWN]。');
  let payload: Record<string, unknown> = {};
  try {
    const value: unknown = await response.clone().json();
    if (isRecord(value)) payload = value;
  } catch {
    // HTTP status is still actionable when a gateway returns a non-JSON body.
  }
  const code = typeof payload.code === 'string' ? payload.code : undefined;
  const upstreamStatus = typeof payload.upstream_status === 'number' ? payload.upstream_status : undefined;
  return new Error(safeDiagnosticMessage(response.status, code, upstreamStatus));
}

export async function requestFinancePlanning(input: {
  message: string;
  month: string;
  financeState: MonthlyFinanceState | null;
  turns: FinanceConversationTurn[];
}): Promise<FinancePlanningResponse> {
  const { requireUserId, supabase } = await import('../lib/supabase');
  if (!supabase) throw new Error('Supabase 尚未配置。');
  await requireUserId();
  const { data, error } = await supabase.functions.invoke('finance-planning', {
    body: { message: input.message, month: input.month, finance_state: input.financeState, turns: input.turns.slice(-8) },
  });
  if (error) throw await normalizeFinancePlanningError(error);
  const parsed = parseFinancePlanningResponse(data);
  if (!parsed) throw new Error('Moon 返回了无效的财务计划，未执行任何更新。');
  return parsed;
}
