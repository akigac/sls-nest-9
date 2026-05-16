import { Injectable } from '@nestjs/common';
import { DynamodbService } from '../dynamodb/dynamodb.service';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  private get table(): string {
    return process.env.USERS_TABLE!;
  }

  constructor(private readonly db: DynamodbService) {}

  findByUserId(userId: string): Promise<User | undefined> {
    return this.db.get<User>(this.table, { userId });
  }

  async create(userId: string, name: string): Promise<User> {
    const adminIds = (process.env.ADMIN_USER_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    const role: User['role'] = adminIds.includes(userId) ? 'admin' : 'staff';
    const user: User = { userId, name, role, createdAt: new Date().toISOString() };
    await this.db.put(this.table, user as unknown as Record<string, unknown>);
    return user;
  }
}
