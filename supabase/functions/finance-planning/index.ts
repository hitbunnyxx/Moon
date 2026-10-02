const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const UPSTREAM_TIMEOUT_MS = 20_000;
type JsonRecord = Record<string, unknown>;
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Response | Promise<Response>): void };

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const allowedActionTypes = new Set([
  'set_salary', 'set_other_income', 'set_living_expense_reserved',
  'add_living_expense_checkpoint', 'upsert_fund_plan', 'set_fund_plan_status',
  'create_obligation', 'set_obligation_execution',
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
function fail(code: string, status: number, extra: JsonRecord = {}): Response {
  console.error(JSON.stringify({ event: 'finance_planning_error', code, status, ...extra }));
  return json({ code, ...extra }, status);
}
function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function validMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
function validMoney(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function explicitSalaryProposal(message: string, month: string): JsonRecord | null {
  if (!/(工资|薪资|发薪)/.test(message)) return null;
  const amounts = [...message.matchAll(/\d[\d,]*(?:\.\d{1,2})?/g)]
    .map((match) => Number(match[0].replaceAll(',', '')))
    .filter((amount) => Number.isFinite(amount) && amount >= 0);
  if (amounts.length === 0) return null;
  // A correction such as "不是31800，是32000" intentionally uses the latest amount.
  const yuan = amounts.at(-1)!;
  const amountCents = Math.round(yuan * 100);
  if (!validMoney(amountCents)) return null;
  return {
    kind: 'proposal',
    reply: `本月工资为${yuan.toLocaleString('zh-CN')}元。请回复“确认执行”后更新。`,
    proposal: { month, actions: [{ type: 'set_salary', month, amount_cents: amountCents }] },
  };
}
function validAction(value: unknown, month: string): boolean {
  if (!isRecord(value) || !allowedActionTypes.has(String(value.type)) || value.month !== month) return false;
  if (['set_salary', 'set_other_income', 'set_living_expense_reserved'].includes(String(value.type))) return validMoney(value.amount_cents);
  if (value.type === 'add_living_expense_checkpoint') {
    return typeof value.date === 'string' && value.date.startsWith(`${month}-`) && validMoney(value.balance_cents);
  }
  if (value.type === 'upsert_fund_plan') {
    return typeof value.title === 'string' && value.title.trim().length > 0 && validMoney(value.planned_cents)
      && ['planned', 'pending', 'executed'].includes(String(value.status))
      && (value.executed_cents === undefined || validMoney(value.executed_cents));
  }
  if (value.type === 'create_obligation') {
    return typeof value.title === 'string' && value.title.trim().length > 0
      && ['monthly', 'annual', 'recurring'].includes(String(value.cadence))
      && (value.aliases === undefined || (Array.isArray(value.aliases) && value.aliases.every((alias) => typeof alias === 'string' && alias.trim().length > 0)));
  }
  if (value.type === 'set_obligation_execution') {
    return typeof value.title === 'string' && value.title.trim().length > 0
      && ['pending', 'completed'].includes(String(value.status))
      && (value.amount_cents === undefined || validMoney(value.amount_cents));
  }
  return value.type === 'set_fund_plan_status' && typeof value.title === 'string' && value.title.trim().length > 0
    && ['planned', 'pending', 'executed'].includes(String(value.status))
    && (value.executed_cents === undefined || validMoney(value.executed_cents));
}
function validateModelOutput(value: unknown): JsonRecord | null {
  if (!isRecord(value) || typeof value.reply !== 'string' || !value.reply.trim()) return null;
  if (value.kind === 'clarification') return { kind: 'clarification', reply: value.reply.trim() };
  if (value.kind !== 'proposal' || !isRecord(value.proposal)) return null;
  const proposal = value.proposal;
  if (!validMonth(proposal.month) || !Array.isArray(proposal.actions)) return null;
  if (proposal.actions.length === 0 || proposal.actions.length > 12) return null;
  if (!proposal.actions.every((action) => validAction(action, proposal.month as string))) return null;
  return { kind: 'proposal', reply: value.reply.trim(), proposal };
}

const systemPrompt = `You are Moon's narrowly scoped Finance planning parser. Respond in Chinese and output JSON only.
Handle four Finance concepts: (1) salary/other income, (2) living-expense budget and balance checkpoints, (3) named allocations/goals, and (4) recurring or fixed obligations and their period executions.
Never give investment advice, ROI judgments, transaction bookkeeping, memory claims, or cross-domain actions. Never claim data was saved.
Use only these exact actions, with integer cents: set_salary, set_other_income, set_living_expense_reserved, add_living_expense_checkpoint, upsert_fund_plan, set_fund_plan_status, create_obligation, set_obligation_execution.
Every action MUST include month and MUST exactly match one of these shapes:
{"type":"set_salary","month":"YYYY-MM","amount_cents":3180000}
{"type":"set_other_income","month":"YYYY-MM","amount_cents":10000}
{"type":"set_living_expense_reserved","month":"YYYY-MM","amount_cents":900000}
{"type":"add_living_expense_checkpoint","month":"YYYY-MM","date":"YYYY-MM-DD","balance_cents":500000}
{"type":"upsert_fund_plan","month":"YYYY-MM","title":"车险","planned_cents":450000,"status":"planned"}
{"type":"set_fund_plan_status","month":"YYYY-MM","title":"车险","status":"executed","executed_cents":450000}
{"type":"create_obligation","month":"YYYY-MM","title":"车贷","aliases":["汽车贷款"],"cadence":"monthly"}
{"type":"set_obligation_execution","month":"YYYY-MM","title":"车贷","status":"completed"}
Do not use amount, salary, value, currency, or nested data fields. Convert yuan to cents exactly: 31800 yuan is 3180000 cents.
An obligation execution may omit amount_cents when the amount is unknown. Do not ask for an amount merely because it is missing when the user clearly said the obligation was paid/completed.
Use finance_state.obligations and finance_state.fund_plans as the authoritative object vocabulary. Resolve ordinary synonyms to one existing object (for example 车贷 and 汽车贷款), but when multiple candidates could match, return {"kind":"clarification","reply":"a precise question"}; never silently merge.
If a completion refers to an existing obligation, propose set_obligation_execution only. If it refers to an existing allocation/goal, propose set_fund_plan_status only. Never create a duplicate object.
If a clearly named recurring/fixed obligation does not exist, propose exactly two actions in order: create_obligation, then set_obligation_execution for the current period. The reply must explicitly say this will save a new fixed/recurring obligation and record this period completed, and must request confirmation. This proposal is the single create-on-confirm boundary; no write occurs before client confirmation.
Examples of obligation categories include loans, insurance premiums, property/parking fees, pensions, and subscriptions. These are examples, not an exhaustive hardcoded name list.
If any month, object identity, correction target, cadence, or conflicting fact is ambiguous, return {"kind":"clarification","reply":"a precise question"}. Never guess. Infer monthly for language such as 本月/每月 and annual for 今年/每年; otherwise clarify cadence before creating.
The supplied current_month resolves phrases such as 本月/这个月, so a clear salary statement with an amount is sufficient and must not be clarified.
When facts are sufficient, return {"kind":"proposal","reply":"a concise readable summary ending with 请回复“确认执行”后更新。","proposal":{"month":"YYYY-MM","actions":[...]}}.
Every action must use the fixed fields defined by its name. Fund status is planned, pending, or executed. A correction to a singleton monthly fact must use set_*, never an additive entry.
Example salary output: {"kind":"proposal","reply":"本月工资为31800元。请回复“确认执行”后更新。","proposal":{"month":"2026-08","actions":[{"type":"set_salary","month":"2026-08","amount_cents":3180000}]}}.
Example correction output uses the same set_salary action with the corrected amount; never add a second salary action.
Agreement is not mutation permission; the client handles explicit confirmation only after showing the proposal.`;

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return fail('METHOD_NOT_ALLOWED', 405);
  let body: JsonRecord;
  try { body = await request.json(); } catch { return fail('REQUEST_INVALID_JSON', 400); }
  if (typeof body.message !== 'string' || !body.message.trim() || !validMonth(body.month)) return fail('REQUEST_SCHEMA_INVALID', 400);
  const salaryProposal = explicitSalaryProposal(body.message.trim(), body.month);
  if (salaryProposal) return json(salaryProposal);
  const apiKey = Deno.env.get('DEEPSEEK_API_KEY');
  if (!apiKey) return fail('CONFIG_MISSING', 500);
  const context = {
    current_month: body.month,
    finance_state: body.finance_state ?? null,
    recent_turns: Array.isArray(body.turns) ? body.turns.slice(-8) : [],
    latest_message: body.message.trim(),
  };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(DEEPSEEK_URL, {
      method: 'POST', signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'deepseek-chat', response_format: { type: 'json_object' }, temperature: 0.1, messages: [
        { role: 'system', content: systemPrompt }, { role: 'user', content: JSON.stringify(context) },
      ] }),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'AbortError';
    return fail(timedOut ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_NETWORK', timedOut ? 504 : 502);
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) return fail('UPSTREAM_HTTP', 502, { upstream_status: response.status });
  let completion: any;
  try { completion = await response.json(); } catch { return fail('UPSTREAM_INVALID_JSON', 502); }
  const content = completion?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return fail('UPSTREAM_INVALID_JSON', 502);
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { return fail('UPSTREAM_INVALID_JSON', 502); }
  const validated = validateModelOutput(parsed);
  if (!validated) return fail('UPSTREAM_SCHEMA_INVALID', 422);
  return json(validated);
});
