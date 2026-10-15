import { Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { user } from '../drizzle/schema';
import { PublicUserResponseDto } from './user.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
  ) {}

  async getById(id: number): Promise<PublicUserResponseDto> {
    // Never select the password hash
    const [currentUser] = await this.db
      .select({
        id: user.id,
        email: user.email,
        name: user.name,
        lastname: user.lastname,
        role: user.role,
      })
      .from(user)
      .where(eq(user.id, id));

    if (!currentUser) {
      throw new NotFoundException('No user with this id exists');
    }

    return currentUser;
  }
}
