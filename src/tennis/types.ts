export type TennisSession = {
  id: string;
  session_date: string;
  duration_minutes: number;
  created_at: string;
};

export type TennisRecordProposal = {
  activity: 'tennis';
  date: string;
  duration_minutes: number;
};

