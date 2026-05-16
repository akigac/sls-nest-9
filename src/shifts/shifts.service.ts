import { Injectable } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { DynamodbService } from '../dynamodb/dynamodb.service';
import { Shift, ShiftStatus } from './entities/shift.entity';

@Injectable()
export class ShiftsService {
  private get table(): string {
    return process.env.SHIFTS_TABLE!;
  }

  constructor(private readonly db: DynamodbService) {}

  async create(data: Omit<Shift, 'shiftId' | 'status' | 'createdAt'>): Promise<Shift> {
    const shift: Shift = {
      ...data,
      shiftId: uuidv4(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    await this.db.put(this.table, shift as unknown as Record<string, unknown>);
    return shift;
  }

  findByUserId(userId: string): Promise<Shift[]> {
    return this.db.query<Shift>(this.table, 'userId = :uid', { ':uid': userId }, 'userId-index');
  }

  findPending(): Promise<Shift[]> {
    return this.db.scan<Shift>(
      this.table,
      '#s = :pending',
      { ':pending': 'pending' },
      { '#s': 'status' },
    );
  }

  findById(shiftId: string): Promise<Shift | undefined> {
    return this.db.get<Shift>(this.table, { shiftId });
  }

  updateStatus(shiftId: string, status: ShiftStatus): Promise<void> {
    return this.db.update(this.table, { shiftId }, { status });
  }
}
