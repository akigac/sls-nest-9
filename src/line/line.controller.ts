import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import { Request } from 'express';
import { webhook } from '@line/bot-sdk';
import { LineService } from './line.service';

@Controller('webhook')
export class LineController {
  constructor(private readonly lineService: LineService) {}

  @Post()
  @HttpCode(200)
  async handleWebhook(
    @Headers('x-line-signature') signature: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: { events: webhook.Event[] },
  ) {
    const rawBody = req.rawBody?.toString('utf8') ?? JSON.stringify(body);
    if (!this.validateSignature(rawBody, signature)) {
      throw new BadRequestException('Invalid signature');
    }
    await Promise.all(body.events.map((event) => this.lineService.handleEvent(event)));
    return { status: 'ok' };
  }

  private validateSignature(body: string, signature: string): boolean {
    const secret = process.env.LINE_CHANNEL_SECRET ?? '';
    const hash = createHmac('sha256', secret).update(body).digest('base64');
    return hash === signature;
  }
}
