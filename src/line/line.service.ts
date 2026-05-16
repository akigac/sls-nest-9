import { Injectable } from '@nestjs/common';
import { messagingApi, webhook } from '@line/bot-sdk';
import { Session } from '../sessions/entities/session.entity';
import { Shift } from '../shifts/entities/shift.entity';
import { User } from '../users/entities/user.entity';
import { SessionsService } from '../sessions/sessions.service';
import { ShiftsService } from '../shifts/shifts.service';
import { UsersService } from '../users/users.service';

@Injectable()
export class LineService {
  private readonly client: messagingApi.MessagingApiClient;

  constructor(
    private readonly users: UsersService,
    private readonly shifts: ShiftsService,
    private readonly sessions: SessionsService,
  ) {
    this.client = new messagingApi.MessagingApiClient({
      channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN ?? '',
    });
  }

  async handleEvent(event: webhook.Event): Promise<void> {
    if (event.type === 'follow') {
      await this.handleFollow(event);
    } else if (event.type === 'message' && event.message.type === 'text') {
      await this.handleTextMessage(event as webhook.MessageEvent);
    } else if (event.type === 'postback') {
      await this.handlePostback(event);
    }
  }

  private async handleFollow(event: webhook.FollowEvent): Promise<void> {
    const userId = this.getUserId(event);
    if (!userId) return;

    const existing = await this.users.findByUserId(userId);
    if (!existing) {
      await this.sessions.set(userId, 'REGISTER_NAME');
      await this.reply(event.replyToken, 'こんにちは！シフト管理ボットです。\nあなたのお名前を教えてください。');
    } else {
      await this.reply(event.replyToken, `おかえりなさい、${existing.name}さん！\n\n${this.helpText(existing.role)}`);
    }
  }

  private async handleTextMessage(event: webhook.MessageEvent): Promise<void> {
    const userId = this.getUserId(event);
    if (!userId) return;
    const text = (event.message as webhook.TextMessageContent).text.trim();

    if (text === 'キャンセル') {
      await this.sessions.clear(userId);
      await this.reply(event.replyToken, '操作をキャンセルしました。');
      return;
    }

    const session = await this.sessions.get(userId);
    if (session) {
      await this.handleSessionStep(event.replyToken, userId, session, text);
      return;
    }

    const user = await this.users.findByUserId(userId);
    if (!user) {
      await this.sessions.set(userId, 'REGISTER_NAME');
      await this.reply(event.replyToken, 'お名前を教えてください。');
      return;
    }

    await this.handleCommand(event.replyToken, user, text);
  }

  private async handleCommand(replyToken: string, user: User, text: string): Promise<void> {
    switch (text) {
      case 'シフト希望':
        await this.sessions.set(user.userId, 'SHIFT_DATE');
        await this.reply(replyToken, '希望日を入力してください。\n例: 2024-12-25');
        break;
      case 'シフト確認':
        await this.handleShiftList(replyToken, user.userId);
        break;
      case '承認待ち':
        if (user.role === 'admin') {
          await this.handlePendingShifts(replyToken);
        } else {
          await this.reply(replyToken, 'この操作は管理者のみ利用できます。');
        }
        break;
      default:
        await this.reply(replyToken, `${user.name}さん、\n\n${this.helpText(user.role)}`);
    }
  }

  private async handleSessionStep(
    replyToken: string,
    userId: string,
    session: Session,
    text: string,
  ): Promise<void> {
    switch (session.step) {
      case 'REGISTER_NAME': {
        if (text.length < 1 || text.length > 20) {
          await this.reply(replyToken, '1〜20文字でお名前を入力してください。');
          return;
        }
        const user = await this.users.create(userId, text);
        await this.sessions.clear(userId);
        await this.reply(replyToken, `${text}さん、登録完了しました！\n\n${this.helpText(user.role)}`);
        break;
      }
      case 'SHIFT_DATE': {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
          await this.reply(replyToken, '日付の形式が正しくありません。\n例: 2024-12-25');
          return;
        }
        await this.sessions.set(userId, 'SHIFT_START_TIME', { date: text });
        await this.reply(replyToken, `${text} の開始時間を入力してください。\n例: 09:00`);
        break;
      }
      case 'SHIFT_START_TIME': {
        if (!/^\d{1,2}:\d{2}$/.test(text)) {
          await this.reply(replyToken, '時間の形式が正しくありません。\n例: 09:00');
          return;
        }
        await this.sessions.set(userId, 'SHIFT_END_TIME', { ...session.data, startTime: text });
        await this.reply(replyToken, `終了時間を入力してください。\n例: 17:00`);
        break;
      }
      case 'SHIFT_END_TIME': {
        if (!/^\d{1,2}:\d{2}$/.test(text)) {
          await this.reply(replyToken, '時間の形式が正しくありません。\n例: 17:00');
          return;
        }
        const user = await this.users.findByUserId(userId);
        await this.shifts.create({
          userId,
          userName: user!.name,
          date: session.data.date,
          startTime: session.data.startTime,
          endTime: text,
        });
        await this.sessions.clear(userId);
        await this.reply(
          replyToken,
          `✅ シフト希望を申請しました！\n📅 ${session.data.date}\n⏰ ${session.data.startTime}〜${text}\n\n管理者の承認をお待ちください。`,
        );
        break;
      }
    }
  }

  private async handleShiftList(replyToken: string, userId: string): Promise<void> {
    const list = await this.shifts.findByUserId(userId);
    if (list.length === 0) {
      await this.reply(replyToken, 'シフトの申請がまだありません。\n「シフト希望」と送って申請してください。');
      return;
    }
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    await this.client.replyMessage({
      replyToken,
      messages: [this.buildShiftListFlex(sorted)],
    });
  }

  private async handlePendingShifts(replyToken: string): Promise<void> {
    const pending = await this.shifts.findPending();
    if (pending.length === 0) {
      await this.reply(replyToken, '承認待ちのシフトはありません。');
      return;
    }
    await this.client.replyMessage({
      replyToken,
      messages: [this.buildPendingShiftsFlex(pending)],
    });
  }

  private async handlePostback(event: webhook.PostbackEvent): Promise<void> {
    const userId = this.getUserId(event);
    if (!userId) return;

    const user = await this.users.findByUserId(userId);
    if (user?.role !== 'admin') return;

    const [action, shiftId] = event.postback.data.split(':');
    const shift = await this.shifts.findById(shiftId);
    if (!shift) {
      await this.reply(event.replyToken, 'シフトが見つかりません。');
      return;
    }

    if (action === 'approve') {
      await this.shifts.updateStatus(shiftId, 'approved');
      await this.reply(event.replyToken, `✅ ${shift.userName}さん（${shift.date}）のシフトを承認しました。`);
      await this.push(shift.userId, `✅ シフトが承認されました！\n📅 ${shift.date}\n⏰ ${shift.startTime}〜${shift.endTime}`);
    } else if (action === 'reject') {
      await this.shifts.updateStatus(shiftId, 'rejected');
      await this.reply(event.replyToken, `❌ ${shift.userName}さん（${shift.date}）のシフトを却下しました。`);
      await this.push(shift.userId, `❌ シフトが却下されました。\n📅 ${shift.date}\n⏰ ${shift.startTime}〜${shift.endTime}\n\n再申請する場合は「シフト希望」と送ってください。`);
    }
  }

  private buildShiftListFlex(shifts: Shift[]): messagingApi.FlexMessage {
    const bubbles: messagingApi.FlexBubble[] = shifts.map((shift) => ({
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          { type: 'text', text: `📅 ${shift.date}`, weight: 'bold', size: 'md' },
          { type: 'text', text: `⏰ ${shift.startTime}〜${shift.endTime}`, size: 'sm', color: '#555555' },
          {
            type: 'text',
            text: shift.status === 'approved' ? '✅ 承認済み' : shift.status === 'rejected' ? '❌ 却下' : '⏳ 申請中',
            size: 'sm',
            color: shift.status === 'approved' ? '#00B900' : shift.status === 'rejected' ? '#FF0000' : '#FF8C00',
          },
        ],
      },
    }));

    return {
      type: 'flex',
      altText: 'シフト一覧',
      contents: { type: 'carousel', contents: bubbles },
    };
  }

  private buildPendingShiftsFlex(shifts: Shift[]): messagingApi.FlexMessage {
    const bubbles: messagingApi.FlexBubble[] = shifts.map((shift) => ({
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          { type: 'text', text: shift.userName, weight: 'bold', size: 'md' },
          { type: 'text', text: `📅 ${shift.date}`, size: 'sm' },
          { type: 'text', text: `⏰ ${shift.startTime}〜${shift.endTime}`, size: 'sm', color: '#555555' },
        ],
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: '#00B900',
            action: { type: 'postback', label: '✅ 承認', data: `approve:${shift.shiftId}` },
          },
          {
            type: 'button',
            style: 'primary',
            color: '#FF0000',
            action: { type: 'postback', label: '❌ 却下', data: `reject:${shift.shiftId}` },
          },
        ],
      },
    }));

    return {
      type: 'flex',
      altText: '承認待ちシフト一覧',
      contents: { type: 'carousel', contents: bubbles },
    };
  }

  private helpText(role: string): string {
    const base = '「シフト希望」→ シフト申請\n「シフト確認」→ 申請状況確認\n「キャンセル」→ 入力中断';
    return role === 'admin' ? base + '\n「承認待ち」→ 承認待ちシフト一覧（管理者）' : base;
  }

  private async reply(replyToken: string, text: string): Promise<void> {
    await this.client.replyMessage({ replyToken, messages: [{ type: 'text', text }] });
  }

  private async push(userId: string, text: string): Promise<void> {
    await this.client.pushMessage({ to: userId, messages: [{ type: 'text', text }] });
  }

  private getUserId(event: webhook.Event): string | undefined {
    return (event.source as { userId?: string })?.userId;
  }
}
