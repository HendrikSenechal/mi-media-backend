import { Body, Controller, Get, HttpStatus, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('Commissions')
@Controller('commission')
export class CommissionController {
  @Get()
  getAllCommissions(): string {
    return 'this action returns all commissions';
  }

  @Get(':id')
  getCommissionById(@Param('id') id:string): string {
    return `This action returns a #${id} commission`;
  }

  // @Res() voor meer controle over response body
  @Post()
  @HttpCode(HttpStatus.CREATED) // 👈
  createCommission(@Body() body: any): string {
    return `This action adds a new commission for ${body.name}`;
  }





}
