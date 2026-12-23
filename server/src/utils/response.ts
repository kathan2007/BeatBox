import type { Response } from 'express';
import type { ApiErrorResponse, ApiSuccessResponse } from '@beatbox/shared';

export function sendSuccess<T>(res: Response, data: T, status = 200): Response {
  const payload: ApiSuccessResponse<T> = { data };
  return res.status(status).json(payload);
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string
): Response {
  const payload: ApiErrorResponse = {
    error: { code, message },
  };
  return res.status(status).json(payload);
}
