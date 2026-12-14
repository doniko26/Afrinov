import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AllowUnverified, CurrentUser } from '../common/decorators';
import type { AuthUser } from '../common/types';
import { ConfirmPhoneCodeDto, StartPhoneVerificationDto } from './dto';
import { PhoneService } from './phone.service';

@ApiTags('auth')
@ApiBearerAuth()
@AllowUnverified()
@Controller('auth/phone')
export class PhoneController {
  constructor(private readonly phone: PhoneService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('start')
  start(@CurrentUser() user: AuthUser, @Body() dto: StartPhoneVerificationDto) {
    return this.phone.start(user.id, dto);
  }

  @Get(':id')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.phone.status(user.id, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':id/confirm')
  confirm(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ConfirmPhoneCodeDto) {
    return this.phone.confirm(user.id, id, dto.code);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':id/use-sender-number')
  useSender(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.phone.useSenderNumber(user.id, id);
  }
}
