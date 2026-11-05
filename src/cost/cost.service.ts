import { Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gte, lt } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { commission, cost, supplier } from '../drizzle/schema';
import { costFigures } from './cost.figures';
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
        supplierName: supplier.name,
      })
      .from(cost)
      .leftJoin(commission, eq(commission.id, cost.commissionId))
      .leftJoin(supplier, eq(supplier.id, cost.supplierId))
      .where(where)
      .orderBy(desc(cost.date), desc(cost.id));
    return rows.map(({ cost: row, commissionTitle, supplierName }) => ({
      id: row.id,
      date: row.date,
      bookingDate: row.bookingDate,
      dueDate: row.dueDate,
      reference: row.reference,
      description: row.description,
      validVatInvoice: row.validVatInvoice === 1,
      category: row.category,
      professionalUse: row.professionalUse,
      vatDeduction: row.vatDeduction,
      amount: Number(row.amount),
      amountIncludesVat: row.amountIncludesVat === 1,
      vatRate: row.vatRate,
      ...costFigures(row),
      supplier:
        row.supplierId && supplierName
          ? { id: row.supplierId, name: supplierName }
          : null,
      commission:
        row.commissionId && commissionTitle
          ? { id: row.commissionId, name: commissionTitle }
          : null,
      remarks: row.remarks,
    }));
  }
}

// The request's values as the table takes them
const toRow = (dto: CreateCostRequestDto) => ({
  date: dto.date,
  bookingDate: dto.bookingDate ?? null,
  dueDate: dto.dueDate ?? null,
  reference: dto.reference ?? null,
  description: dto.description ?? null,
  validVatInvoice: dto.validVatInvoice ? 1 : 0,
  category: dto.category,
  professionalUse: dto.professionalUse,
  vatDeduction: dto.vatDeduction,
  amount: dto.amount,
  amountIncludesVat: dto.amountIncludesVat ? 1 : 0,
  vatRate: dto.vatRate,
  supplierId: dto.supplierId ?? null,
  commissionId: dto.commissionId ?? null,
  remarks: dto.remarks ?? null,
});
