import { Injectable } from '@nestjs/common';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';

@Injectable()
export class DynamodbService {
  readonly client: DynamoDBDocumentClient;

  constructor() {
    const ddb = new DynamoDBClient({ region: process.env.AWS_REGION ?? 'ap-northeast-1' });
    this.client = DynamoDBDocumentClient.from(ddb, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async get<T>(table: string, key: Record<string, unknown>): Promise<T | undefined> {
    const { Item } = await this.client.send(new GetCommand({ TableName: table, Key: key }));
    return Item as T | undefined;
  }

  async put(table: string, item: Record<string, unknown>): Promise<void> {
    await this.client.send(new PutCommand({ TableName: table, Item: item }));
  }

  async update(
    table: string,
    key: Record<string, unknown>,
    updates: Record<string, unknown>,
  ): Promise<void> {
    const entries = Object.entries(updates);
    const setExpr = entries.map((_, i) => `#k${i} = :v${i}`).join(', ');
    const names = entries.reduce<Record<string, string>>((a, [k], i) => ({ ...a, [`#k${i}`]: k }), {});
    const values = entries.reduce<Record<string, unknown>>((a, [, v], i) => ({ ...a, [`:v${i}`]: v }), {});

    await this.client.send(
      new UpdateCommand({
        TableName: table,
        Key: key,
        UpdateExpression: `SET ${setExpr}`,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      }),
    );
  }

  async query<T>(
    table: string,
    keyCondition: string,
    values: Record<string, unknown>,
    indexName?: string,
    names?: Record<string, string>,
  ): Promise<T[]> {
    const { Items } = await this.client.send(
      new QueryCommand({
        TableName: table,
        IndexName: indexName,
        KeyConditionExpression: keyCondition,
        ExpressionAttributeValues: values,
        ExpressionAttributeNames: names,
      }),
    );
    return (Items ?? []) as T[];
  }

  async scan<T>(
    table: string,
    filter?: string,
    values?: Record<string, unknown>,
    names?: Record<string, string>,
  ): Promise<T[]> {
    const { Items } = await this.client.send(
      new ScanCommand({
        TableName: table,
        FilterExpression: filter,
        ExpressionAttributeValues: values,
        ExpressionAttributeNames: names,
      }),
    );
    return (Items ?? []) as T[];
  }

  async delete(table: string, key: Record<string, unknown>): Promise<void> {
    await this.client.send(new DeleteCommand({ TableName: table, Key: key }));
  }
}
