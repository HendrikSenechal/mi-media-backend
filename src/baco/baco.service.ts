import { Injectable } from '@nestjs/common';
import { count, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { bacoClick, user } from '../drizzle/schema';
import { BacoCountResponseDto } from './baco.dto';

// How many of the latest clicks the counter shows
const RECENT = 20;

/** The Baco counter: how many Baco's Mirco drank, one click per glass. */
@Injectable()
export class BacoService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  async get(): Promise<BacoCountResponseDto> {
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(bacoClick);
    const rows = await this.db
      .select({
        id: bacoClick.id,
        clickedAt: bacoClick.clickedAt,
        name: user.name,
        lastname: user.lastname,
      })
      .from(bacoClick)
      .leftJoin(user, eq(user.id, bacoClick.clickedBy))
      .orderBy(desc(bacoClick.id))
      .limit(RECENT);

    return {
      total: Number(total),
      recent: rows.map(({ id, clickedAt, name, lastname }) => ({
        id,
        clickedAt,
        clickedBy: name ? [name, lastname].filter(Boolean).join(' ') : null,
      })),
    };
  }

  /** One more Baco, now, by this account. */
  async click(userId: number): Promise<BacoCountResponseDto> {
    await this.db.insert(bacoClick).values({ clickedBy: userId });
    return this.get();
  }
}
