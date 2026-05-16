import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { ShiftsModule } from '../shifts/shifts.module';
import { UsersModule } from '../users/users.module';
import { LineController } from './line.controller';
import { LineService } from './line.service';

@Module({
  imports: [UsersModule, ShiftsModule, SessionsModule],
  controllers: [LineController],
  providers: [LineService],
})
export class LineModule {}
