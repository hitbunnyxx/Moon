export type MoonDomain = 'finance' | 'tennis' | 'unknown';
export type ActiveMoonDomain = Exclude<MoonDomain, 'unknown'> | null;

export type MoonRoutingContext = {
  activeDomain: ActiveMoonDomain;
};

const FINANCE_INTENT = /(工资|薪资|发薪|到账|收入|生活费|预算|余额|还剩|专项|基金|资金|财务|贷款|还款|偿还|还了.{0,12}贷|保险|保费|养老金|物业费|车位费|订阅|缴费)/;
const TENNIS_INTENT = /(网球|tennis)/i;

export function routeMoonMessage(text: string, context: MoonRoutingContext): MoonDomain {
  const normalized = text.trim();
  if (!normalized) return 'unknown';

  const isFinance = FINANCE_INTENT.test(normalized);
  const isTennis = TENNIS_INTENT.test(normalized);

  // Conflicting explicit domains must not be guessed or handed to a mutating parser.
  if (isFinance && isTennis) return 'unknown';
  if (isFinance) return 'finance';
  if (isTennis) return 'tennis';

  // Once the user has entered a controlled workflow, short follow-ups belong to that
  // workflow until an explicit cue switches domains or the client clears the thread.
  return context.activeDomain ?? 'unknown';
}

export function isExplicitThreadCancellation(text: string): boolean {
  return /^(取消|取消这次|算了|不用了|结束|退出)[。！!\s]*$/.test(text.trim());
}
