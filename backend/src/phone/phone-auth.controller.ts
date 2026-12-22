import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AllowUnverified, CurrentUser, Public, ReqLang } from '../common/decorators';
import type { AuthUser, Lang } from '../common/types';
import { clientIp } from '../common/utils/request-context';
import { AddEmailDto, ConfirmEmailDto, PhoneCheckDto, PhoneChallengeDto, PhoneConfirmDto, PhonePinLoginDto, PhoneRegisterDto, PhoneResetDto, SetPinDto } from './phone-auth.dto';
import { PhoneAuthService } from './phone-auth.service';
import { PhoneChallengeService } from './phone-challenge.service';

const STRICT = { default: { limit: 10, ttl: 60_000 } };
const VERY_STRICT = { default: { limit: 5, ttl: 60_000 } };

/** Connexion par numéro + code secret. Les routes publiques sont sous /auth/phone-login ; celles du compte connecté sous /auth/pin et /auth/email. */
@ApiTags('Authentification')
@Controller('auth')
export class PhoneAuthController {
  constructor(
    private readonly phoneAuth: PhoneAuthService,
    private readonly challenges: PhoneChallengeService,
  ) {}

  private meta(req: Request) {
    return { ip: clientIp(req), userAgent: String(req.headers['user-agent'] ?? '') };
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('phone-login/check')
  check(@Body() dto: PhoneCheckDto) {
    return this.phoneAuth.check(dto);
  }

  /** Lance la preuve du numéro par WhatsApp (création du compte ou nouveau code secret). */
  @Public()
  @Throttle(VERY_STRICT)
  @HttpCode(200)
  @Post('phone-login/challenge')
  challenge(@Body() dto: PhoneChallengeDto, @Req() req: Request, @ReqLang() lang: Lang) {
    return this.challenges.start(dto, clientIp(req), lang);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('phone-login/challenge/:id')
  challengeStatus(@Param('id') id: string) {
    return this.challenges.status(id);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('phone-login/challenge/:id/confirm')
  confirm(@Param('id') id: string, @Body() dto: PhoneConfirmDto) {
    return this.challenges.confirm(id, dto.code);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('phone-login/challenge/:id/use-sender-number')
  useSender(@Param('id') id: string) {
    return this.challenges.useSenderNumber(id);
  }

  @Public()
  @Throttle(VERY_STRICT)
  @Post('phone-login/register')
  register(@Body() dto: PhoneRegisterDto, @Req() req: Request, @ReqLang() lang: Lang) {
    return this.phoneAuth.register(dto, this.meta(req), lang);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('phone-login/login')
  login(@Body() dto: PhonePinLoginDto, @Req() req: Request) {
    return this.phoneAuth.login(dto, this.meta(req));
  }

  @Public()
  @Throttle(VERY_STRICT)
  @HttpCode(200)
  @Post('phone-login/reset')
  reset(@Body() dto: PhoneResetDto, @Req() req: Request) {
    return this.phoneAuth.reset(dto, this.meta(req));
  }

  // ---------------------------------------------------------------- compte connecté
  @ApiBearerAuth()
  @AllowUnverified()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('pin')
  setPin(@CurrentUser() user: AuthUser, @Body() dto: SetPinDto) {
    return this.phoneAuth.setPin(user.id, dto, user.sessionFamily);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Throttle(VERY_STRICT)
  @HttpCode(200)
  @Post('email/add')
  addEmail(@CurrentUser() user: AuthUser, @Body() dto: AddEmailDto, @ReqLang() lang: Lang) {
    return this.phoneAuth.addEmail(user.id, dto, lang);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('email/confirm')
  confirmEmail(@CurrentUser() user: AuthUser, @Body() dto: ConfirmEmailDto) {
    return this.phoneAuth.confirmEmail(user.id, dto);
  }
}
