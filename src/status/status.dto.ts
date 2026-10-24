import { ApiProperty } from '@nestjs/swagger';

// ok: works. overloaded: the provider is too busy (503). limit: free limit or
// credit used up (429/402). key: the key is wrong or not allowed. model: the
// model doesn't exist (any more). slow: no answer in time. error: anything
// else. off: not set up (no key).
export const SERVICE_STATES = [
  'ok',
  'overloaded',
  'limit',
  'key',
  'model',
  'slow',
  'error',
  'off',
] as const;
export type ServiceState = (typeof SERVICE_STATES)[number];

export class LastUseDto {
  @ApiProperty({ enum: SERVICE_STATES, example: 'overloaded' })
  status: ServiceState;

  @ApiProperty({
    required: false,
    example: 'This model is currently experiencing high demand.',
  })
  message?: string;

  @ApiProperty({ example: '2026-10-24T15:46:03.000Z' })
  at: string;
}

export class ServiceStatusDto {
  @ApiProperty({ example: 'ai:gemini-3.5-flash' })
  key: string;

  @ApiProperty({ enum: ['database', 'storage', 'ai'] })
  kind: 'database' | 'storage' | 'ai';

  @ApiProperty({ example: 'Gemini' })
  name: string;

  @ApiProperty({ required: false, example: 'gemini-3.5-flash' })
  model?: string;

  @ApiProperty({
    required: false,
    enum: ['write', 'translate'],
    description: 'AI only: writes alt texts or translates them',
  })
  job?: 'write' | 'translate';

  @ApiProperty({ enum: SERVICE_STATES })
  status: ServiceState;

  @ApiProperty({ required: false })
  message?: string;

  @ApiProperty({
    required: false,
    example: 840,
    description: 'Response time of the check',
  })
  ms?: number;

  @ApiProperty({
    required: false,
    nullable: true,
    type: LastUseDto,
    description:
      'AI only: how its last real request went (since the server started)',
  })
  lastUse?: LastUseDto | null;
}

export class StatusResponseDto {
  @ApiProperty({ example: '2026-10-24T15:50:00.000Z' })
  checkedAt: string;

  @ApiProperty({ type: [ServiceStatusDto] })
  services: ServiceStatusDto[];
}
