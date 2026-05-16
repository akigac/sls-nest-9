import { Injectable } from '@nestjs/common';
import { DynamodbService } from '../dynamodb/dynamodb.service';
import { Session, SessionStep } from './entities/session.entity';

const TTL_SECONDS = 30 * 60;

@Injectable()
export class SessionsService {
  private get table(): string {
    return process.env.SESSIONS_TABLE!;
  }

  constructor(private readonly db: DynamodbService) {}

  get(userId: string): Promise<Session | undefined> {
    return this.db.get<Session>(this.table, { userId });
  }

  set(userId: string, step: SessionStep, data: Record<string, string> = {}): Promise<void> {
    const session: Session = {
      userId,
      step,
      data,
      ttl: Math.floor(Date.now() / 1000) + TTL_SECONDS,
    };
    return this.db.put(this.table, session as unknown as Record<string, unknown>);
  }

  clear(userId: string): Promise<void> {
    return this.db.delete(this.table, { userId });
  }
}
