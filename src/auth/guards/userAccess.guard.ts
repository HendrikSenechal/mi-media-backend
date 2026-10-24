import {
  Injectable,
  CanActivate,
  ExecutionContext,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from '../../common/enums';

// Users may only see themselves ("me" or their own id); administrators and
// managers may see everyone
@Injectable()
export class CheckUserAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();

    if (!request.user) {
      throw new UnauthorizedException('You need to be signed in');
    }

    const { id: userId, roles } = request.user;
    const id = request.params.id;

    if (
      id !== 'me' &&
      id !== String(userId) &&
      !roles.includes(Role.ADMINISTRATOR) &&
      !roles.includes(Role.MANAGER)
    ) {
      throw new NotFoundException('No user with this id exists');
    }

    return true;
  }
}
