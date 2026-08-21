import { toLocalDateString } from '../tennis/date';
import type { FinanceAction, FundPlanStatus } from './types';

export type FinanceParserAdapter = (text: string, now?: Date) => { ok: true; action: FinanceAction; confirmation: string } | { ok: false; message: string };

function monthFrom(text: string, now: Date): string {
  const match = /(20\d{2})[年\-/.](\d{1,2})月?/.exec(text);
  return match ? `${match[1]}-${match[2].padStart(2, '0')}` : toLocalDateString(now).slice(0, 7);
}

function amountCents(raw: string): number | null {
  const amount = Number(raw.replace(/,/g, ''));
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : null;
}

function statusFrom(text: string): FundPlanStatus {
  if (/(已执行|完成)/.test(text)) return 'executed';
  if (/(待执行|执行中|pending)/i.test(text)) return 'pending';
  return 'planned';
}

export const parseFinanceMessage: FinanceParserAdapter = (text, now = new Date()) => {
  const normalized = text.trim();
  const month = monthFrom(normalized, now);
  const money = /([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/;
  let match = new RegExp(`(?:工资|薪资)(?:更新|更正|改成|为|是)*\\s*[¥￥]?${money.source}`).exec(normalized);
  if (match) return { ok: true, action: { type: 'set_salary', month, amount_cents: amountCents(match[1])! }, confirmation: `${month} 工资已更新。` };
  match = new RegExp(`(?:其他收入)(?:更新|更正|改成|为|是)*\\s*[¥￥]?${money.source}`).exec(normalized);
  if (match) return { ok: true, action: { type: 'set_other_income', month, amount_cents: amountCents(match[1])! }, confirmation: `${month} 其他收入已更新。` };
  match = new RegExp(`(?:生活费)(?:预留|预算)(?:更新|更正|改成|为|是)*\\s*[¥￥]?${money.source}`).exec(normalized);
  if (match) return { ok: true, action: { type: 'set_living_expense_reserved', month, amount_cents: amountCents(match[1])! }, confirmation: `${month} 生活费预留已更新。` };
  match = new RegExp(`(?:生活费)?(?:余额|还剩|剩余)(?:为|是)?\\s*[¥￥]?${money.source}`).exec(normalized);
  if (match) {
    const explicitDay = /(20\d{2})[年\-/.](\d{1,2})[月\-/.](\d{1,2})日?/.exec(normalized);
    const date = explicitDay ? `${explicitDay[1]}-${explicitDay[2].padStart(2, '0')}-${explicitDay[3].padStart(2, '0')}` : toLocalDateString(now);
    return { ok: true, action: { type: 'add_living_expense_checkpoint', month: date.slice(0, 7), date, balance_cents: amountCents(match[1])! }, confirmation: `${date} 生活费余额 checkpoint 已追加。` };
  }
  match = new RegExp(`(.{1,20}?)(?:专项|基金)(?:计划|分配|预留)?\\s*[¥￥]?${money.source}`).exec(normalized);
  if (match) {
    const title = match[1].replace(/20\d{2}年?\d{1,2}月?/, '').trim() || '专项资金';
    const planned = amountCents(match[2])!;
    const status = statusFrom(normalized);
    return { ok: true, action: { type: 'upsert_fund_plan', month, title, planned_cents: planned, status }, confirmation: `${month} ${title}专项计划已更新为${status}。` };
  }
  match = /(.{1,20}?)(?:专项|基金)?(?:状态)?(?:改成|设为|切换到)\s*(已执行|完成|待执行|执行中|pending|计划中|planned)/i.exec(normalized);
  if (match) {
    const status = statusFrom(match[2]);
    return { ok: true, action: { type: 'set_fund_plan_status', month, title: match[1].trim(), status }, confirmation: `${month} ${match[1].trim()}状态已更新。` };
  }
  return { ok: false, message: '这条消息不是完整的财务更新，暂时没有写入。请包含工资、生活费预留/余额，或专项项目名称、金额/状态。' };
};
