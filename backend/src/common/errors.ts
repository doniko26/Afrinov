import { HttpException, HttpStatus } from '@nestjs/common';
import type { TranslateParams } from '../i18n/i18n.service';

/**
 * Exception métier : `key` est une clé i18n (errors.xxx.yyy) traduite
 * automatiquement par le filtre global selon la langue du client.
 */
export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    public readonly key: string,
    public readonly params?: TranslateParams,
    public readonly details?: unknown,
  ) {
    super({ key, params, details }, status);
  }
}

export const E = {
  badRequest: (key: string, params?: TranslateParams, details?: unknown) =>
    new AppException(HttpStatus.BAD_REQUEST, key, params, details),
  unauthorized: (key = 'errors.auth.unauthorized', params?: TranslateParams) =>
    new AppException(HttpStatus.UNAUTHORIZED, key, params),
  forbidden: (key = 'errors.common.forbidden', params?: TranslateParams) =>
    new AppException(HttpStatus.FORBIDDEN, key, params),
  notFound: (key = 'errors.common.notFound', params?: TranslateParams) =>
    new AppException(HttpStatus.NOT_FOUND, key, params),
  conflict: (key = 'errors.common.conflict', params?: TranslateParams) =>
    new AppException(HttpStatus.CONFLICT, key, params),
  unavailable: (key: string, params?: TranslateParams) =>
    new AppException(HttpStatus.SERVICE_UNAVAILABLE, key, params),
  tooMany: (key = 'errors.common.tooManyRequests', params?: TranslateParams) =>
    new AppException(HttpStatus.TOO_MANY_REQUESTS, key, params),
};
