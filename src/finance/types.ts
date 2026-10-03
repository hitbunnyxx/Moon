export type AssetSnapshotInput = {
  id: string;
  snapshot_date: string;
  currency: 'CNY';
  funds: { code: string; amount_cents: number }[];
  bank_gold_cents: number;
  bank_card_balance_cents: number;
  other_balances_cents: number;
  fixed_term_deposit_cents: number;
  bank_card_allocation_status: 'mixed';
  earmarked_amount_cents: null;
};

export type AssetSnapshot = AssetSnapshotInput & { recorded_at: string };

export type FundPlanStatus = 'planned' | 'executed' | 'pending';
export type ObligationCadence = 'monthly' | 'annual' | 'recurring';
export type ObligationExecutionStatus = 'pending' | 'completed';

export type LivingExpenseCheckpoint = {
  id: string;
  checkpoint_date: string;
  balance_cents: number;
  created_at: string;
};

export type FundPlanAllocation = {
  id: string;
  title: string;
  planned_cents: number;
  executed_cents: number;
  status: FundPlanStatus;
  updated_at: string;
};

export type FinanceObligation = {
  id: string;
  title: string;
  aliases: string[];
  cadence: ObligationCadence;
  created_at: string;
  updated_at: string;
};

export type ObligationExecution = {
  id: string;
  obligation_id: string;
  status: ObligationExecutionStatus;
  amount_cents?: number;
  completed_at?: string;
  updated_at: string;
};

export type MonthlyFinanceState = {
  month: string;
  salary_cents: number;
  other_income_cents: number;
  living_expense_reserved_cents: number;
  checkpoints: LivingExpenseCheckpoint[];
  fund_plans: FundPlanAllocation[];
  obligations: FinanceObligation[];
  obligation_executions: ObligationExecution[];
  updated_at: string;
};

export type FinanceAction =
  | { type: 'set_salary'; month: string; amount_cents: number }
  | { type: 'set_other_income'; month: string; amount_cents: number }
  | { type: 'set_living_expense_reserved'; month: string; amount_cents: number }
  | { type: 'add_living_expense_checkpoint'; month: string; date: string; balance_cents: number }
  | { type: 'upsert_fund_plan'; month: string; title: string; planned_cents: number; executed_cents?: number; status: FundPlanStatus }
  | { type: 'set_fund_plan_status'; month: string; title: string; status: FundPlanStatus; executed_cents?: number }
  | { type: 'create_obligation'; month: string; title: string; aliases?: string[]; cadence: ObligationCadence }
  | { type: 'set_obligation_execution'; month: string; title: string; status: ObligationExecutionStatus; amount_cents?: number };

export type FinanceViewModel = {
  month: string;
  salary_cents: number;
  other_income_cents: number;
  total_income_cents: number;
  living_expense_reserved_cents: number;
  living_expense_balance_cents: number;
  living_expense_spent_cents: number;
  living_expense_remaining_percent: number;
  planned_funds_cents: number;
  disposable_cents: number;
  checkpoints: LivingExpenseCheckpoint[];
  fund_plans: FundPlanAllocation[];
  obligations: Array<FinanceObligation & { execution: ObligationExecution | null }>;
  execution: Record<FundPlanStatus, { amount_cents: number; percent: number }>;
  execution_percent: number;
};
