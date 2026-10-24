import { Injectable, UnauthorizedException } from '@nestjs/common';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { AuthConfig, ServerConfig } from '../config/configuration';
import { User } from '../types/user';
import { JwtPayload } from '../types/auth';
import { LoginRequestDto } from '../session/session.dto';
import { user } from '../drizzle/schema';

@Injectable()
export class AuthService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<ServerConfig>,
  ) {}

  async hashPassword(password: string): Promise<string> {
    const authConfig = this.configService.get<AuthConfig>('auth')!;

    return argon2.hash(password, {
      type: argon2.argon2id,
      hashLength: authConfig.hashLength,
      timeCost: authConfig.timeCost,
      memoryCost: authConfig.memoryCost,
    });
  }

  async verifyPassword(password: string, hash: string): Promise<boolean> {
    return await argon2.verify(hash, password);
  }

  // A remembered device gets a long-lived token; the account is still
  // checked on every request, so deactivating it signs it out right away
  private signJwt(user: User, remember = false): string {
    return this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        roles: [user.role],
      },
      remember
        ? {
            expiresIn: `${this.configService.get<AuthConfig>('auth')!.jwt.rememberInterval}s`,
          }
        : undefined,
    );
  }

  async verifyJwt(token: string): Promise<JwtPayload> {
    const payload = await this.jwtService.verifyAsync<JwtPayload>(token);

    if (!payload) {
      throw new UnauthorizedException('Invalid authentication token');
    }

    return payload;
  }

  /** The account behind a token, if it still exists and is active. */
  async getActiveAccount(
    id: number,
  ): Promise<{ id: number; email: string; role: string } | null> {
    const [account] = await this.db
      .select({
        id: user.id,
        email: user.email,
        role: user.role,
        active: user.active,
      })
      .from(user)
      .where(eq(user.id, id));
    if (!account || !account.active) return null;
    return { id: account.id, email: account.email, role: account.role };
  }

  async login({ email, password, remember }: LoginRequestDto): Promise<string> {
    const [currentUser] = await this.db
      .select()
      .from(user)
      .where(eq(user.email, email));

    if (!currentUser || !currentUser.active) {
      throw new UnauthorizedException(
        'The given email and password do not match',
      );
    }

    const passwordValid = await this.verifyPassword(
      password,
      currentUser.password,
    );

    if (!passwordValid) {
      throw new UnauthorizedException(
        'The given email and password do not match',
      );
    }

    return this.signJwt(currentUser, remember);
  }
}
