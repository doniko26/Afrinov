import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString } from 'class-validator';
import type { Request } from 'express';
import { AllowUnverified, CurrentUser, Public, ReqLang } from '../common/decorators';
import type { AuthUser, Lang } from '../common/types';
import { clientIp } from '../common/utils/request-context';
import { AuthService } from './auth.service';
import {
  AdminLoginDto,
  ChangePasswordDto,
  CheckEmailDto,
  ForgotPasswordDto,
  GoogleLoginDto,
  LoginCodeRequestDto,
  LoginCodeVerifyDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyCodeDto,
} from './dto/auth.dto';

class LogoutDto {
  @IsOptional() @IsString() refreshToken?: string;
}

const STRICT = { default: { limit: 10, ttl: 60_000 } };
const VERY_STRICT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private meta(req: Request) {
    return { ip: clientIp(req), userAgent: String(req.headers['user-agent'] ?? '') };
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('check-email')
  checkEmail(@Body() dto: CheckEmailDto) {
    return this.auth.checkEmail(dto.email);
  }

  @Public()
  @Throttle(VERY_STRICT)
  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: Request, @ReqLang() lang: Lang) {
    return this.auth.register(dto, this.meta(req), lang);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto, this.meta(req));
  }

  /** Administration web : mot de passe, puis code reçu par e-mail. */
  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('admin/login')
  adminLogin(@Body() dto: AdminLoginDto, @Req() req: Request) {
    return this.auth.adminLogin(dto, this.meta(req));
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('google')
  google(@Body() dto: GoogleLoginDto, @Req() req: Request, @ReqLang() lang: Lang) {
    return this.auth.loginWithGoogle(dto, this.meta(req), lang);
  }

  /** Connexion sans mot de passe : un code à 6 chiffres est envoyé à l'adresse e-mail (réponse identique que le compte existe ou non). */
  @Public()
  @Throttle(VERY_STRICT)
  @HttpCode(200)
  @Post('login-code/request')
  requestLoginCode(@Body() dto: LoginCodeRequestDto, @ReqLang() lang: Lang) {
    return this.auth.requestLoginCode(dto, lang);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('login-code/verify')
  verifyLoginCode(@Body() dto: LoginCodeVerifyDto, @Req() req: Request, @ReqLang() lang: Lang) {
    return this.auth.verifyLoginCode(dto, this.meta(req), lang);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    return this.auth.refresh(dto.refreshToken, this.meta(req));
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @HttpCode(200)
  @Post('logout')
  logout(@CurrentUser() user: AuthUser, @Body() dto: LogoutDto) {
    return this.auth.logout(dto.refreshToken, user.id, user.sessionFamily);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @HttpCode(200)
  @Post('logout-all')
  logoutAll(@CurrentUser() user: AuthUser) {
    return this.auth.logoutAll(user.id);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Throttle(VERY_STRICT)
  @HttpCode(200)
  @Post('email/resend')
  resend(@CurrentUser() user: AuthUser) {
    return this.auth.resendEmailVerification(user.id);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('email/verify')
  verifyEmail(@CurrentUser() user: AuthUser, @Body() dto: VerifyCodeDto) {
    return this.auth.verifyEmail(user.id, dto.code);
  }

  @Public()
  @Throttle(VERY_STRICT)
  @HttpCode(200)
  @Post('password/forgot')
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('password/reset')
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('password/change')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto, user.sessionFamily);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Get('sessions')
  sessions(@CurrentUser() user: AuthUser) {
    return this.auth.sessions(user.id, user.sessionFamily);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @HttpCode(200)
  @Post('sessions/revoke-others')
  revokeOthers(@CurrentUser() user: AuthUser) {
    return this.auth.revokeOtherSessions(user.id, user.sessionFamily);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Delete('sessions/:id')
  revokeSession(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.auth.revokeSession(user.id, id);
  }
}
