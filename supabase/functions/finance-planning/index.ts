const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
type JsonRecord = Record<string, unknown>;
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Response | Promise<Response>): void };

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const allowedActionTypes = new Set([
  'set_salary', 'set_other_income', 'set_living_expense_reserved',
  'add_living_expense_checkpoint', 'upsert_fund_plan', 'set_fund_plan_status',
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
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
function validAction(value: unknown, month: string): boolean {
  if (!isRecord(value) || !allowedActionTypes.has(String(value.type)) || value.month !== month) return false;
  if (String(value.type).startsWith('set_') && value.type !== 'set_fund_plan_status') return validMoney(value.amount_cents);
  if (value.type === 'add_living_expense_checkpoint') {
    return typeof value.date === 'string' && value.date.startsWith(`${month}-`) && validMoney(value.balance_cents);
  }
  if (value.type === 'upsert_fund_plan') {
    return typeof value.title === 'string' && value.title.trim().length > 0 && validMoney(value.planned_cents)
      && ['planned', 'pending', 'executed'].includes(String(value.status))
      && (value.executed_cents === undefined || validMoney(value.executed_cents));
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
Only handle the current salary-planning session: salary/income, living-expense reserve, named fund allocations, execution status, and living-expense balance checkpoints.
Never give investment advice, ROI judgments, transaction bookkeeping, memory claims, or cross-domain actions. Never claim data was saved.
Use only these exact actions, with integer cents: set_salary, set_other_income, set_living_expense_reserved, add_living_expense_checkpoint, upsert_fund_plan, set_fund_plan_status.
If any amount, month, project identity, correction target, or conflicting fact is ambiguous, return {"kind":"clarification","reply":"a precise question"}. Never guess.
When facts are sufficient, return {"kind":"proposal","reply":"a concise readable summary ending with 请回复“确认执行”后更新。","proposal":{"month":"YYYY-MM","actions":[...]}}.
Every action must use the fixed fields defined by its name. Fund status is planned, pending, or executed. A correction to a singleton monthly fact must use set_*, never an additive entry.
Agreement is not mutation permission; the client handles explicit confirmation only after showing the proposal.`;

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const apiKey = Deno.env.get('DEEPSEEK_API_KEY');
  if (!apiKey) return json({ error: 'DEEPSEEK_API_KEY is not configured.' }, 500);
  let body: JsonRecord;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  if (typeof body.message !== 'string' || !body.message.trim() || !validMonth(body.month)) return json({ error: 'Invalid planning request.' }, 400);
  const context = {
    current_month: body.month,
    finance_state: body.finance_state ?? null,
    recent_turns: Array.isArray(body.turns) ? body.turns.slice(-8) : [],
    latest_message: body.message.trim(),
  };
  const response = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'deepseek-chat', response_format: { type: 'json_object' }, temperature: 0.1, messages: [
      { role: 'system', content: systemPrompt }, { role: 'user', content: JSON.stringify(context) },
    ] }),
  });
  if (!response.ok) return json({ error: 'Finance planning model unavailable.' }, 502);
  const completion = await response.json();
  const content = completion?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return json({ error: 'Invalid model response.' }, 502);
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { return json({ error: 'Model did not return valid JSON.' }, 502); }
  const validated = validateModelOutput(parsed);
  if (!validated) return json({ error: 'Model output failed finance schema validation.' }, 422);
  return json(validated);
});
