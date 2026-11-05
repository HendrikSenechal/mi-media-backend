import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, count, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { cost, supplier } from '../drizzle/schema';
import {
  normalizeEnterpriseNumber,
  normalizeTelephone,
} from '../client/client.format';
import {
  CreateSupplierRequestDto,
  SupplierResponseDto,
  UpdateSupplierRequestDto,
} from './supplier.dto';

type SupplierRow = typeof supplier.$inferSelect;

@Injectable()
export class SupplierService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
  ) {}

  /** Every supplier, by name, with how many costs it has. */
  async getAll(): Promise<SupplierResponseDto[]> {
    const rows = await this.db
      .select({ supplier, costCount: count(cost.id) })
      .from(supplier)
      .leftJoin(cost, eq(cost.supplierId, supplier.id))
      .groupBy(supplier.id)
      .orderBy(asc(supplier.name));
    return rows.map((row) => toResponse(row.supplier, row.costCount));
  }

  async getById(id: number): Promise<SupplierResponseDto> {
    const [row] = await this.db
      .select({ supplier, costCount: count(cost.id) })
      .from(supplier)
      .leftJoin(cost, eq(cost.supplierId, supplier.id))
      .where(eq(supplier.id, id))
      .groupBy(supplier.id);
    if (!row) throw new NotFoundException('No supplier with this id exists');
    return toResponse(row.supplier, row.costCount);
  }

  async create(dto: CreateSupplierRequestDto): Promise<SupplierResponseDto> {
    const [{ id }] = await this.db
      .insert(supplier)
      .values(toRow(dto))
      .$returningId();
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateSupplierRequestDto,
  ): Promise<SupplierResponseDto> {
    await this.getById(id);
    await this.db.update(supplier).set(toRow(dto)).where(eq(supplier.id, id));
    return this.getById(id);
  }

  /** Deletes the supplier; its costs stay, without a supplier. */
  async remove(id: number): Promise<void> {
    await this.getById(id);
    await this.db.delete(supplier).where(eq(supplier.id, id));
  }
}

// The request's values as the table takes them: a Belgian enterprise number
// checked and as 10 digits, a foreign VAT number without spaces
function toRow(dto: CreateSupplierRequestDto) {
  const belgian = dto.type === 'be_company';
  return {
    type: dto.type,
    enterpriseNumber: belgian
      ? normalizeEnterpriseNumber(dto.enterpriseNumber)
      : dto.type === 'foreign_company' && dto.enterpriseNumber
        ? dto.enterpriseNumber.replace(/[\s.]/g, '').toUpperCase()
        : null,
    name: dto.name,
    email: dto.email ?? null,
    // "+32 (0) 2 588 25 77": the (0) isn't dialled from abroad
    telephone: normalizeTelephone(dto.telephone?.replace('(0)', '')),
    street: dto.street ?? null,
    houseNumber: dto.houseNumber ?? null,
    box: dto.box ?? null,
    postalCode: dto.postalCode ?? null,
    city: dto.city ?? null,
    country: belgian ? 'BE' : (dto.country ?? 'BE').toUpperCase(),
    defaultCategory: dto.defaultCategory ?? null,
    defaultProfessionalUse: dto.defaultProfessionalUse,
    defaultVatDeduction: dto.defaultVatDeduction,
    remarks: dto.remarks ?? null,
  };
}

function toResponse(row: SupplierRow, costCount: number): SupplierResponseDto {
  return {
    id: row.id,
    type: row.type,
    enterpriseNumber: row.enterpriseNumber,
    name: row.name,
    email: row.email,
    telephone: row.telephone,
    street: row.street,
    houseNumber: row.houseNumber,
    box: row.box,
    postalCode: row.postalCode,
    city: row.city,
    country: row.country,
    defaultCategory: row.defaultCategory,
    defaultProfessionalUse: row.defaultProfessionalUse,
    defaultVatDeduction: row.defaultVatDeduction,
    remarks: row.remarks,
    costCount,
  };
}
