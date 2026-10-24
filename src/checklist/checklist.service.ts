import { Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { checklistItem } from '../drizzle/schema';
import {
  ChecklistItemResponseDto,
  CreateChecklistItemRequestDto,
  UpdateChecklistItemRequestDto,
} from './checklist.dto';

type ChecklistItemRow = typeof checklistItem.$inferSelect;

@Injectable()
export class ChecklistService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
  ) {}

  async getAll(): Promise<ChecklistItemResponseDto[]> {
    const rows = await this.db
      .select()
      .from(checklistItem)
      .orderBy(asc(checklistItem.id));

    return rows.map(toResponse);
  }

  async create({
    name,
  }: CreateChecklistItemRequestDto): Promise<ChecklistItemResponseDto> {
    const [{ id }] = await this.db
      .insert(checklistItem)
      .values({ name })
      .$returningId();

    return this.getById(id);
  }

  async update(
    id: number,
    { checked }: UpdateChecklistItemRequestDto,
  ): Promise<ChecklistItemResponseDto> {
    await this.getById(id);

    await this.db
      .update(checklistItem)
      .set({ checked: checked ? 1 : 0 })
      .where(eq(checklistItem.id, id));

    return this.getById(id);
  }

  async remove(id: number): Promise<void> {
    await this.getById(id);
    await this.db.delete(checklistItem).where(eq(checklistItem.id, id));
  }

  /** Deletes every checked item; returns how many were deleted. */
  async removeChecked(): Promise<number> {
    const [result] = await this.db
      .delete(checklistItem)
      .where(eq(checklistItem.checked, 1));

    return result.affectedRows;
  }

  private async getById(id: number): Promise<ChecklistItemResponseDto> {
    const [row] = await this.db
      .select()
      .from(checklistItem)
      .where(eq(checklistItem.id, id));

    if (!row) {
      throw new NotFoundException('No checklist item with this id exists');
    }

    return toResponse(row);
  }
}

function toResponse(row: ChecklistItemRow): ChecklistItemResponseDto {
  return {
    id: row.id,
    name: row.name,
    checked: row.checked === 1,
    createdAt: row.createdAt,
  };
}
