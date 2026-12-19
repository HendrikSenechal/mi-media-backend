import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { AuthService } from '../auth.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  ALLOW_PLANNER_KEY,
  PLANNER_ROLE,
} from '../decorators/planner.decorator';
import {
  type PlannerConfig,
  type ServerConfig,
} from '../../config/configuration';

// Compared as hashes: same length, in constant time
const digest = (value: string) => createHash('sha256').update(value).digest();

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly plannerKey: Buffer | null;

  constructor(
    private authService: AuthService,
    private reflector: Reflector,
    configService: ConfigService<ServerConfig>,
  ) {
    const key = configService.get<PlannerConfig>('planner')?.apiKey;
    this.plannerKey = key ? digest(key) : null;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();

    // The content planner (the photo pipeline on the NAS), with its key: only
    // on the routes opened to it
    const apiKey = request.headers['x-api-key'];
    if (typeof apiKey === 'string' && apiKey) {
      if (
        !this.plannerKey ||
        !timingSafeEqual(digest(apiKey), this.plannerKey)
      ) {
        throw new UnauthorizedException('Invalid API key');
      }
      const allowed = this.reflector.getAllAndOverride<boolean>(
        ALLOW_PLANNER_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (!allowed) {
        throw new ForbiddenException(
          'The planner has no access to this resource',
        );
      }
      request.user = { id: 0, email: '', roles: [PLANNER_ROLE], planner: true };
      return true;
    }

    const token = this.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException('You need to be signed in');
    }

    let payload: Awaited<ReturnType<AuthService['verifyJwt']>>;
    try {
      payload = await this.authService.verifyJwt(token);
    } catch (err) {
      if (err instanceof Error && err.name === 'TokenExpiredError') {
        throw new UnauthorizedException('Token has expired');
      } else {
        throw new UnauthorizedException('Invalid authentication token');
      }
    }

    // The account as it is now, not as it was when the token was made: a
    // deactivated or deleted account is signed out straight away, and a
    // changed role counts from the next request
    const account = await this.authService.getActiveAccount(payload.sub);
    if (!account) {
      throw new UnauthorizedException('This account is no longer active');
    }

    request.user = {
      id: account.id,
      roles: [account.role],
      email: account.email,
    };
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
