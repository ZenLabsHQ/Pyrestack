export interface ApiErrorResponse {
  code: number;
  message: string;
  details?: string[];
}

export const ErrorCode = {
  UNAUTHORIZED:    401,
  FORBIDDEN:       403,
  NOT_FOUND:       404,
  CONFLICT:        409,
  UNPROCESSABLE:   422,
  RATE_LIMITED:    429,
  INTERNAL:        500,
  USER_NOT_FOUND:  4001,
} as const;

export class ApiError extends Error {
  code: number;
  details?: string[];

  constructor(code: number, message: string, details?: string[]) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }

  toResponse(): ApiErrorResponse {
    return {
      code: this.code,
      message: this.message,
      ...(this.details?.length ? { details: this.details } : {}),
    };
  }
}
