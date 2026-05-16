export type ShiftStatus = 'pending' | 'approved' | 'rejected';

export interface Shift {
  shiftId: string;
  userId: string;
  userName: string;
  date: string;
  startTime: string;
  endTime: string;
  status: ShiftStatus;
  createdAt: string;
}
