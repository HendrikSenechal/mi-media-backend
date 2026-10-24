import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { StorageService } from '../storage/storage.service';
import { AiService } from '../ai/ai.service';
import { ServiceStatusDto, StatusResponseDto } from './status.dto';

// The AI checks are real (tiny) requests that count towards the free limits:
// reuse a result for a minute, and a refresh no sooner than 10 s after it
const CACHE_MS = 60_000;
const MIN_REFRESH_MS = 10_000;

/** The status of the services the backend depends on, for administrators. */
@Injectable()
export class StatusService {
  private cached: { at: number; result: Promise<StatusResponseDto> } | null =
    null;

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly storage: StorageService,
    private readonly ai: AiService,
  ) {}

  get(refresh = false): Promise<StatusResponseDto> {
    const age = this.cached ? Date.now() - this.cached.at : Infinity;
    if (age > CACHE_MS || (refresh && age > MIN_REFRESH_MS)) {
      const result = this.check();
      this.cached = { at: Date.now(), result };
      // A failed check isn't worth keeping
      result.catch(() => (this.cached = null));
    }
    return this.cached!.result;
  }

  private async check(): Promise<StatusResponseDto> {
    const [database, storage, ai] = await Promise.all([
      timed('database', 'MySQL', () => this.db.execute(sql`select 1`)),
      timed('storage', 'R2', () => this.storage.check()),
      this.ai.status(),
    ]);

    return {
      checkedAt: new Date().toISOString(),
      services: [database, storage, ...ai],
    };
  }
}

async function timed(
  kind: 'database' | 'storage',
  name: string,
  run: () => Promise<unknown>,
): Promise<ServiceStatusDto> {
  const start = Date.now();
  try {
    await run();
    return { key: kind, kind, name, status: 'ok', ms: Date.now() - start };
  } catch (error) {
    return {
      key: kind,
      kind,
      name,
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
      ms: Date.now() - start,
    };
  }
}
