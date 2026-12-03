import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { I18nService } from '../../i18n/i18n.service';
import { AnalyticsService } from '../../analytics/analytics.service';
import { AppException } from '../errors';
import { resolveLang } from '../utils/request-context';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  constructor(
    private readonly i18n: I18nService,
    private readonly analytics: AnalyticsService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return; // les erreurs WebSocket sont gérées par la gateway
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const lang = resolveLang(req);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'errors.common.internal';
    let message: string | undefined;
    let details: unknown;

    if (exception instanceof AppException) {
      status = exception.getStatus();
      code = exception.key;
      message = this.i18n.t(exception.key, lang, exception.params);
      details = exception.details;
    } else if (exception instanceof ThrottlerException) {
      status = HttpStatus.TOO_MANY_REQUESTS;
      code = 'errors.common.tooManyRequests';
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as string | { message?: string | string[] };
      const raw = typeof body === 'string' ? body : body.message;
      if (Array.isArray(raw)) {
        code = 'errors.common.validation';
        details = raw;
      } else if (typeof raw === 'string' && this.i18n.has(raw)) {
        code = raw;
      } else {
        code = this.defaultKey(status);
        message = typeof raw === 'string' ? raw : undefined;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'errors.common.conflict';
        details = exception.meta?.target;
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = 'errors.common.notFound';
      } else {
        this.logger.error(`Prisma ${exception.code}: ${exception.message}`);
      }
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    if (status >= 500) {
      const msg = exception instanceof Error ? exception.message : String(exception);
      this.analytics.reportServerError({ message: msg, path: req.url, method: req.method, userId: (req as Request & { user?: { id?: string } }).user?.id });
    }

    res.status(status).json({
      statusCode: status,
      code,
      message: message ?? this.i18n.t(code, lang),
      ...(details !== undefined ? { details } : {}),
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }

  private defaultKey(status: number): string {
    switch (status) {
      case 401:
        return 'errors.auth.unauthorized';
      case 403:
        return 'errors.common.forbidden';
      case 404:
        return 'errors.common.notFound';
      case 409:
        return 'errors.common.conflict';
      case 429:
        return 'errors.common.tooManyRequests';
      case 400:
        return 'errors.common.validation';
      default:
        return 'errors.common.internal';
    }
  }
}
