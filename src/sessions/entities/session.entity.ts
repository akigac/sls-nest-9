export type SessionStep =
  | 'REGISTER_NAME'
  | 'SHIFT_DATE'
  | 'SHIFT_START_TIME'
  | 'SHIFT_END_TIME';

export interface Session {
  userId: string;
  step: SessionStep;
  data: Record<string, string>;
  ttl: number;
}
