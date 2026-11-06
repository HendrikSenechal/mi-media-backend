import {
  BadRequestException,
  ConflictException,
  FileTypeValidator,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { costDay, FiscalService } from '../fiscal/fiscal.service';
import { StorageService } from '../storage/storage.service';
import {
  ALLOWED_RECEIPT_TYPES,
  MAX_RECEIPT_SIZE,
  RECEIPT_CATEGORY,
} from '../media/media.constants';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { commission, cost, media, supplier } from '../drizzle/schema';
import { costFigures } from './cost.figures';
import {
  CostReceiptDto,
  CostResponseDto,
  CreateCostRequestDto,
  UpdateCostRequestDto,
} from './cost.dto';

@Injectable()
export class CostService {
  private readonly logger = new Logger(CostService.name);

  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly storage: StorageService,
    private readonly fiscal: FiscalService,
  ) {}

  /** The fiscal year's costs (by the day they're booked on), newest first. */
  async getAll(year: number): Promise<CostResponseDto[]> {
    return this.select(
      and(gte(costDay, `${year}-01-01`), lt(costDay, `${year + 1}-01-01`)),
    );
  }

  async create(
    dto: CreateCostRequestDto,
    userId: number,
  ): Promise<CostResponseDto> {
    await this.fiscal.assertOpen(bookedOn(dto));
    await this.checkReceipt(dto.receiptMediaId, null);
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
    const before = await this.getById(id);
    // Neither from nor into a closed quarter
    await this.fiscal.assertOpen(bookedOn(before), bookedOn(dto));
    await this.checkReceipt(dto.receiptMediaId, id);
    await this.db.update(cost).set(toRow(dto)).where(eq(cost.id, id));
    // A receipt replaced or taken off is gone
    if (before.receipt && before.receipt.id !== (dto.receiptMediaId ?? null)) {
      await this.deleteReceipt(before.receipt.id);
    }
    return this.getById(id);
  }

  /** Deletes the cost and its receipt. */
  async remove(id: number): Promise<void> {
    const before = await this.getById(id);
    await this.fiscal.assertOpen(bookedOn(before));
    await this.db.delete(cost).where(eq(cost.id, id));
    if (before.receipt) await this.deleteReceipt(before.receipt.id);
  }

  /**
   * Stores a receipt (an image or a PDF) for a cost that's being filled in;
   * saving the cost with its id ties them together.
   */
  async uploadReceipt(file: Express.Multer.File): Promise<CostReceiptDto> {
    if (file.size > MAX_RECEIPT_SIZE) {
      throw new BadRequestException(
        `This file is larger than ${MAX_RECEIPT_SIZE / 1024 / 1024} MB`,
      );
    }
    const typeOk = await new FileTypeValidator({
      fileType: ALLOWED_RECEIPT_TYPES,
    }).isValid(file);
    if (!typeOk) {
      throw new BadRequestException(
        'A receipt must be an image (jpeg, png, webp, avif or gif) or a PDF',
      );
    }
    const storageKey = await this.storage.upload('receipts', file);
    try {
      const [{ id }] = await this.db
        .insert(media)
        .values({
          storageKey,
          originalName: file.originalname,
          contentType: file.mimetype,
          sizeBytes: file.size,
          category: RECEIPT_CATEGORY,
        })
        .$returningId();
      return {
        id,
        url: await this.storage.getUrl(storageKey),
        name: file.originalname,
        contentType: file.mimetype,
      };
    } catch (error) {
      await this.deleteFile(storageKey);
      throw error;
    }
  }

  /** Deletes a receipt no cost has (one left behind by a cancelled form). */
  async discardReceipt(mediaId: number): Promise<void> {
    const [row] = await this.db
      .select({ id: media.id, costId: cost.id })
      .from(media)
      .leftJoin(cost, eq(cost.receiptMediaId, media.id))
      .where(and(eq(media.id, mediaId), eq(media.category, RECEIPT_CATEGORY)));
    if (!row) throw new NotFoundException('No receipt with this id exists');
    if (row.costId) {
      throw new ConflictException('This receipt belongs to a cost');
    }
    await this.deleteReceipt(mediaId);
  }

  // A receipt to save with a cost: an uploaded one, not another cost's
  private async checkReceipt(
    mediaId: number | null | undefined,
    costId: number | null,
  ) {
    if (!mediaId) return;
    const [row] = await this.db
      .select({ id: media.id, costId: cost.id })
      .from(media)
      .leftJoin(cost, eq(cost.receiptMediaId, media.id))
      .where(and(eq(media.id, mediaId), eq(media.category, RECEIPT_CATEGORY)));
    if (!row) throw new BadRequestException('No receipt with this id exists');
    if (row.costId && row.costId !== costId) {
      throw new ConflictException('This receipt belongs to another cost');
    }
  }

  // The receipt's row and file
  private async deleteReceipt(mediaId: number) {
    const [row] = await this.db
      .select({ storageKey: media.storageKey })
      .from(media)
      .where(eq(media.id, mediaId));
    if (!row) return;
    await this.db.delete(media).where(eq(media.id, mediaId));
    await this.deleteFile(row.storageKey);
  }

  private async deleteFile(key: string) {
    try {
      await this.storage.delete(key);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Could not delete ${key} from storage: ${reason}`);
    }
  }

  private async getById(id: number): Promise<CostResponseDto> {
    const [row] = await this.select(eq(cost.id, id));
    if (!row) throw new NotFoundException('No cost with this id exists');
    return row;
  }

  private async select(
    where: ReturnType<typeof eq> | undefined,
  ): Promise<CostResponseDto[]> {
    const closed = await this.fiscal.closedTest();
    const rows = await this.db
      .select({
        cost,
        commissionTitle: commission.title,
        supplierName: supplier.name,
        receipt: {
          id: media.id,
          storageKey: media.storageKey,
          name: media.originalName,
          contentType: media.contentType,
        },
      })
      .from(cost)
      .leftJoin(commission, eq(commission.id, cost.commissionId))
      .leftJoin(supplier, eq(supplier.id, cost.supplierId))
      .leftJoin(media, eq(media.id, cost.receiptMediaId))
      .where(where)
      .orderBy(desc(costDay), desc(cost.date), desc(cost.id));
    return Promise.all(
      rows.map(
        async ({ cost: row, commissionTitle, supplierName, receipt }) => ({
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
          locked: closed(bookedOn(row)),
          receipt: receipt
            ? {
                id: receipt.id,
                url: await this.storage.getUrl(receipt.storageKey),
                name: receipt.name,
                contentType: receipt.contentType,
              }
            : null,
        }),
      ),
    );
  }
}

// The day it's booked on: its booking day, else its document's
const bookedOn = (row: { date: string; bookingDate?: string | null }) =>
  row.bookingDate || row.date;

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
  receiptMediaId: dto.receiptMediaId ?? null,
});
