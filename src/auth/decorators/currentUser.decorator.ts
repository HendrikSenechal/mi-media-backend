import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Session } from '../../types/auth';

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Session => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
