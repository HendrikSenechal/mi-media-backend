import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../common/enums';

export class PublicUserResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'admin@mimedia.be' })
  email: string;

  @ApiProperty({ example: 'Mirco' })
  name: string;

  @ApiProperty({ example: 'Peeters' })
  lastname: string;

  @ApiProperty({ example: Role.ADMINISTRATOR, enum: Role })
  role: Role;
}
