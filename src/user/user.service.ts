import {
  BadRequestException,
  ConflictException,
  FileTypeValidator,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { assignment, isGreyish, media, user } from '../drizzle/schema';
import { StorageService } from '../storage/storage.service';
import { MediaRow } from '../media/media.service';
import { ALLOWED_TYPES } from '../media/media.constants';
import { AuthService } from '../auth/auth.service';
import { settleCommissions } from '../commission/commission.settle';
import {
  ChangePasswordRequestDto,
  CreateUserRequestDto,
  ManagedUserResponseDto,
  PublicUserResponseDto,
  UpdateManagedUserRequestDto,
  UpdateUserProfileRequestDto,
  UpdateUserSettingsRequestDto,
} from './user.dto';
import { Role } from '../common/enums';
import { type Session } from '../types/auth';

// The webapp sends a cropped square of at most a few hundred pixels
export const MAX_AVATAR_SIZE = 2 * 1024 * 1024; // 2 MB

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly authService: AuthService,
    private readonly storage: StorageService,
  ) {}

  async getById(id: number): Promise<PublicUserResponseDto> {
    // Never select the password hash
    const [row] = await this.db
      .select({
        id: user.id,
        email: user.email,
        name: user.name,
        lastname: user.lastname,
        role: user.role,
        theme: user.theme,
        colorMode: user.colorMode,
        address: user.address,
        latitude: user.latitude,
        longitude: user.longitude,
        avatarKey: media.storageKey,
      })
      .from(user)
      .leftJoin(media, eq(media.id, user.avatarMediaId))
      .where(eq(user.id, id));

    if (!row) {
      throw new NotFoundException('No user with this id exists');
    }

    const { avatarKey, ...currentUser } = row;

    return {
      ...currentUser,
      avatarUrl: avatarKey ? await this.storage.getUrl(avatarKey) : null,
    };
  }

  async updateSettings(
    id: number,
    { theme, colorMode }: UpdateUserSettingsRequestDto,
  ): Promise<PublicUserResponseDto> {
    await this.getById(id);

    if (theme !== undefined || colorMode !== undefined) {
      await this.db
        .update(user)
        .set({ theme, colorMode })
        .where(eq(user.id, id));
    }

    return this.getById(id);
  }

  async updateProfile(
    id: number,
    dto: UpdateUserProfileRequestDto,
  ): Promise<PublicUserResponseDto> {
    await this.getById(id);

    const changes = {
      name: dto.name?.trim(),
      lastname: dto.lastname?.trim(),
      email: dto.email?.trim(),
      ...addressChanges(dto),
    };

    if (changes.email !== undefined) {
      const [taken] = await this.db
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.email, changes.email), ne(user.id, id)));

      if (taken) {
        throw new ConflictException('This email address is already in use');
      }
    }

    if (Object.values(changes).some((value) => value !== undefined)) {
      await this.db.update(user).set(changes).where(eq(user.id, id));
    }

    return this.getById(id);
  }

  async changePassword(
    id: number,
    { currentPassword, newPassword }: ChangePasswordRequestDto,
  ): Promise<void> {
    const [current] = await this.db
      .select({ password: user.password })
      .from(user)
      .where(eq(user.id, id));

    if (!current) {
      throw new NotFoundException('No user with this id exists');
    }

    // 400 rather than 401: the session itself is still valid
    const valid = await this.authService.verifyPassword(
      currentPassword,
      current.password,
    );
    if (!valid) {
      throw new BadRequestException('The current password is incorrect');
    }

    await this.db
      .update(user)
      .set({ password: await this.authService.hashPassword(newPassword) })
      .where(eq(user.id, id));
  }

  /**
   * Sets the profile picture. A previous picture is deleted (database row
   * and file), so storage only holds the picture in use.
   */
  async setAvatar(
    id: number,
    file: Express.Multer.File,
  ): Promise<PublicUserResponseDto> {
    await this.getById(id);

    if (file.size > MAX_AVATAR_SIZE) {
      throw new BadRequestException(
        `This file is larger than ${MAX_AVATAR_SIZE / 1024 / 1024} MB`,
      );
    }

    const typeOk = await new FileTypeValidator({
      fileType: ALLOWED_TYPES,
    }).isValid(file);
    if (!typeOk) {
      throw new BadRequestException(
        'A profile picture must be an image (jpeg, png, webp, avif or gif)',
      );
    }

    // Upload first: if anything below fails, the current picture stays
    const storageKey = await this.storage.upload(`users/${id}`, file);
    let previous: MediaRow | undefined;

    try {
      await this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ media })
          .from(user)
          .innerJoin(media, eq(media.id, user.avatarMediaId))
          .where(eq(user.id, id))
          .for('update');

        const [{ id: mediaId }] = await tx
          .insert(media)
          .values({
            storageKey,
            originalName: file.originalname,
            contentType: file.mimetype,
            sizeBytes: file.size,
            category: 'avatar',
          })
          .$returningId();

        await tx
          .update(user)
          .set({ avatarMediaId: mediaId })
          .where(eq(user.id, id));

        if (existing) {
          await tx.delete(media).where(eq(media.id, existing.media.id));
          previous = existing.media;
        }
      });
    } catch (error) {
      // Nothing points to the new file: remove it again
      await this.deleteFile(storageKey);
      throw error;
    }

    if (previous) {
      await this.deleteFile(previous.storageKey);
    }

    return this.getById(id);
  }

  /** Removes the profile picture (database row and file). */
  async removeAvatar(id: number): Promise<PublicUserResponseDto> {
    await this.getById(id);

    const removed = await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ media })
        .from(user)
        .innerJoin(media, eq(media.id, user.avatarMediaId))
        .where(eq(user.id, id))
        .for('update');

      if (!existing) return undefined;

      await tx.update(user).set({ avatarMediaId: null }).where(eq(user.id, id));
      await tx.delete(media).where(eq(media.id, existing.media.id));

      return existing.media;
    });

    if (removed) {
      await this.deleteFile(removed.storageKey);
    }

    return this.getById(id);
  }

  // ---- User management (administrators) ----

  /** Every account, for the webapp's users page. */
  async getAll(): Promise<ManagedUserResponseDto[]> {
    const rows = await this.db
      .select({
        id: user.id,
        email: user.email,
        name: user.name,
        lastname: user.lastname,
        role: user.role,
        theme: user.theme,
        colorMode: user.colorMode,
        address: user.address,
        latitude: user.latitude,
        longitude: user.longitude,
        active: user.active,
        hourlyRate: user.hourlyRate,
        kmRate: user.kmRate,
        unpaid: user.unpaid,
        calendarColour: user.calendarColour,
        avatarKey: media.storageKey,
      })
      .from(user)
      .leftJoin(media, eq(media.id, user.avatarMediaId))
      .orderBy(asc(user.name), asc(user.lastname));

    return Promise.all(rows.map((row) => this.toManaged(row)));
  }

  async getManaged(id: number): Promise<ManagedUserResponseDto> {
    const [row] = await this.db
      .select({
        active: user.active,
        hourlyRate: user.hourlyRate,
        kmRate: user.kmRate,
        unpaid: user.unpaid,
        calendarColour: user.calendarColour,
      })
      .from(user)
      .where(eq(user.id, id));
    if (!row) {
      throw new NotFoundException('No user with this id exists');
    }
    return {
      ...(await this.getById(id)),
      ...row,
      active: Boolean(row.active),
      unpaid: Boolean(row.unpaid),
    };
  }

  async create(
    dto: CreateUserRequestDto,
    actor: Session,
  ): Promise<ManagedUserResponseDto> {
    if (isManager(actor) && dto.role === Role.ADMINISTRATOR) {
      throw new ForbiddenException(
        'Managers cannot make someone an administrator',
      );
    }
    const email = dto.email.trim();
    await this.assertEmailFree(email);
    assertColour(dto.calendarColour);

    const [{ id }] = await this.db
      .insert(user)
      .values({
        email,
        name: dto.name.trim(),
        lastname: dto.lastname.trim(),
        role: dto.role,
        password: await this.authService.hashPassword(dto.password),
        ...addressChanges(dto),
        hourlyRate: dto.hourlyRate ?? null,
        kmRate: dto.kmRate ?? null,
        unpaid: dto.unpaid ? 1 : 0,
        calendarColour: dto.calendarColour ?? null,
      })
      .$returningId();

    return this.getManaged(id);
  }

  /**
   * Changes another account. Nobody can deactivate or demote themselves
   * (they'd lock themselves out of this page), and there's always at least
   * one active administrator left. Managers can't change administrators,
   * make anyone an administrator or deactivate another manager.
   */
  async updateManaged(
    id: number,
    actor: Session,
    dto: UpdateManagedUserRequestDto,
  ): Promise<ManagedUserResponseDto> {
    const current = await this.getManaged(id);
    const self = id === actor.id;

    if (isManager(actor)) {
      assertNotAdministrator(current.role);
      if (dto.role === Role.ADMINISTRATOR) {
        throw new ForbiddenException(
          'Managers cannot make someone an administrator',
        );
      }
      if (!self && current.role === Role.MANAGER && dto.active === false) {
        throw new ForbiddenException(
          'Managers cannot deactivate other managers',
        );
      }
    }

    if (self && dto.active === false) {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    if (self && dto.role !== undefined && dto.role !== current.role) {
      throw new BadRequestException('You cannot change your own role');
    }

    const losesAdmin =
      current.role === Role.ADMINISTRATOR &&
      current.active &&
      ((dto.role !== undefined && dto.role !== Role.ADMINISTRATOR) ||
        dto.active === false);
    if (losesAdmin) await this.assertNotLastAdmin(id);
    assertColour(dto.calendarColour);

    const changes = {
      name: dto.name?.trim(),
      lastname: dto.lastname?.trim(),
      email: dto.email?.trim(),
      role: dto.role,
      active: dto.active === undefined ? undefined : dto.active ? 1 : 0,
      ...addressChanges(dto),
      hourlyRate: dto.hourlyRate,
      kmRate: dto.kmRate,
      unpaid: dto.unpaid === undefined ? undefined : dto.unpaid ? 1 : 0,
      calendarColour: dto.calendarColour,
    };
    if (changes.email !== undefined) {
      await this.assertEmailFree(changes.email, id);
    }

    if (Object.values(changes).some((value) => value !== undefined)) {
      await this.db.transaction(async (tx) => {
        await tx.update(user).set(changes).where(eq(user.id, id));
        // Without pay from now on: the fees not paid yet on their jobs go
        // (the ones already paid stay, as what happened)
        if (dto.unpaid && !current.unpaid) {
          await tx
            .update(assignment)
            .set({ fee: null, feeRate: null, travelFee: null })
            .where(
              and(eq(assignment.employeeId, id), isNull(assignment.feePaidAt)),
            );
        }
        // Working with or without pay changes what's still owed
        if (dto.unpaid !== undefined) await settleCommissions(tx);
      });
    }

    return this.getManaged(id);
  }

  /**
   * Sets a new password for another account (no current password needed).
   * Not for managers on administrators: they could sign in as one.
   */
  async setPassword(
    id: number,
    newPassword: string,
    actor: Session,
  ): Promise<void> {
    const target = await this.getManaged(id);
    if (isManager(actor)) assertNotAdministrator(target.role);
    await this.db
      .update(user)
      .set({ password: await this.authService.hashPassword(newPassword) })
      .where(eq(user.id, id));
  }

  /**
   * Deletes an account and its profile picture. Never your own; managers
   * don't delete managers or administrators.
   */
  async remove(id: number, actor: Session): Promise<void> {
    if (id === actor.id) {
      throw new BadRequestException('You cannot delete your own account');
    }
    const current = await this.getManaged(id);
    if (
      isManager(actor) &&
      (current.role === Role.ADMINISTRATOR || current.role === Role.MANAGER)
    ) {
      throw new ForbiddenException(
        'Managers cannot delete managers or administrators',
      );
    }
    if (current.role === Role.ADMINISTRATOR && current.active) {
      await this.assertNotLastAdmin(id);
    }

    const removed = await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ media })
        .from(user)
        .innerJoin(media, eq(media.id, user.avatarMediaId))
        .where(eq(user.id, id))
        .for('update');

      await tx.delete(user).where(eq(user.id, id));
      await settleCommissions(tx);
      if (existing) {
        await tx.delete(media).where(eq(media.id, existing.media.id));
      }
      return existing?.media;
    });

    if (removed) {
      await this.deleteFile(removed.storageKey);
    }
  }

  private async toManaged(row: {
    avatarKey: string | null;
    active: number;
    unpaid: number;
    [key: string]: unknown;
  }): Promise<ManagedUserResponseDto> {
    const { avatarKey, active, unpaid, ...rest } = row;
    return {
      ...(rest as Omit<
        ManagedUserResponseDto,
        'active' | 'unpaid' | 'avatarUrl'
      >),
      active: Boolean(active),
      unpaid: Boolean(unpaid),
      avatarUrl: avatarKey ? await this.storage.getUrl(avatarKey) : null,
    };
  }

  private async assertEmailFree(email: string, exceptId?: number) {
    const [taken] = await this.db
      .select({ id: user.id })
      .from(user)
      .where(
        exceptId === undefined
          ? eq(user.email, email)
          : and(eq(user.email, email), ne(user.id, exceptId)),
      );
    if (taken) {
      throw new ConflictException('This email address is already in use');
    }
  }

  // At least one other active administrator must remain
  private async assertNotLastAdmin(id: number) {
    const others = await this.db
      .select({ id: user.id })
      .from(user)
      .where(
        and(
          eq(user.role, Role.ADMINISTRATOR),
          eq(user.active, 1),
          ne(user.id, id),
        ),
      );
    if (others.length === 0) {
      throw new BadRequestException(
        'There must always be at least one active administrator',
      );
    }
  }

  // The database is already correct at this point; a failed delete only
  // leaves an unused file behind, so log it instead of failing the request.
  private async deleteFile(key: string) {
    try {
      await this.storage.delete(key);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Could not delete ${key} from storage: ${reason}`);
    }
  }
}

/**
 * The address and its coordinates change together: sent without an address
 * nothing changes, an empty one clears all three. An address without
 * coordinates (typed, not picked) is kept but gives no route.
 */
function addressChanges(dto: {
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}) {
  if (dto.address === undefined) return {};
  const address = dto.address?.trim() || null;
  const located =
    address !== null &&
    typeof dto.latitude === 'number' &&
    typeof dto.longitude === 'number';
  return {
    address,
    latitude: located ? dto.latitude : null,
    longitude: located ? dto.longitude : null,
  };
}

// A manager (and not also an administrator): limited around other accounts
const isManager = (actor: Session) =>
  actor.roles.includes(Role.MANAGER) &&
  !actor.roles.includes(Role.ADMINISTRATOR);

function assertNotAdministrator(role: string) {
  if (role === Role.ADMINISTRATOR) {
    throw new ForbiddenException(
      'Managers cannot change administrator accounts',
    );
  }
}

// A calendar colour must stand apart from the grey of a job nobody is on
function assertColour(hex: string | null | undefined): void {
  if (hex && isGreyish(hex)) {
    throw new BadRequestException(
      'This calendar colour is too close to grey (the colour of a job without an employee)',
    );
  }
}
