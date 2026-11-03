import { Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gte, lt } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { commission, cost } from '../drizzle/schema';
import {
  CostResponseDto,
  CreateCostRequestDto,
  UpdateCostRequestDto,
} from './cost.dto';

@Injectable()
export class CostService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
  ) {}

  /** The year's costs, newest first. */
  async getAll(year: number): Promise<CostResponseDto[]> {
    return this.select(
      and(gte(cost.date, `${year}-01-01`), lt(cost.date, `${year + 1}-01-01`)),
    );
  }

  async create(
    dto: CreateCostRequestDto,
    userId: number,
  ): Promise<CostResponseDto> {
    const [{ id }] = await this.db
      .insert(cost)
      .values({ ...toRow(dto), createdBy: userId })
      .$returningId();
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateCostRequestDto,
  ): Promise<CostResponseDto> {
    await this.getById(id);
    await this.db.update(cost).set(toRow(dto)).where(eq(cost.id, id));
    return this.getById(id);
  }

  async remove(id: number): Promise<void> {
    await this.getById(id);
    await this.db.delete(cost).where(eq(cost.id, id));
  }

  private async getById(id: number): Promise<CostResponseDto> {
    const [row] = await this.select(eq(cost.id, id));
    if (!row) throw new NotFoundException('No cost with this id exists');
    return row;
  }

  private async select(
    where: ReturnType<typeof eq> | undefined,
  ): Promise<CostResponseDto[]> {
    const rows = await this.db
      .select({
        cost,
        commissionTitle: commission.title,
      })
      .from(cost)
      .leftJoin(commission, eq(commission.id, cost.commissionId))
      .where(where)
      .orderBy(desc(cost.date), desc(cost.id));
    return rows.map(({ cost: row, commissionTitle }) => ({
      id: row.id,
      date: row.date,
      description: row.description,
      category: row.category,
      amount: Number(row.amount),
      commission:
        row.commissionId && commissionTitle
          ? { id: row.commissionId, title: commissionTitle }
          : null,
    }));
  }
}

// The request's values as the table takes them
const toRow = (dto: CreateCostRequestDto) => ({
  date: dto.date,
  description: dto.description,
  category: dto.category,
  amount: dto.amount,
  commissionId: dto.commissionId ?? null,
});
