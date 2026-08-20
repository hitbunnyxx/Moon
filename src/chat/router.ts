export type MoonDomain = 'finance' | 'tennis' | 'unknown';

export type MoonRoutingContext = {
  financePlanningActive: boolean;
  hasPendingFinanceProposal: boolean;
};

const FINANCE_INTENT = /(工资|薪资|发薪|到账|收入|生活费|预算|余额|还剩|专项|基金|车险|资金|财务)/;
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

  // Only Finance currently supports multi-turn context. Explicit Tennis always wins above.
  if (context.financePlanningActive || context.hasPendingFinanceProposal) return 'finance';
  return 'unknown';
}
