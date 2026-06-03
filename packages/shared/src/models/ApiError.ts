export interface ApiErrorResponse {
  code: number;
  message: string;
}

export const ErrorCode = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE: 422,
  INTERNAL: 500,
  USER_NOT_FOUND: 4001,
} as const;

export class ApiError extends Error {
  code: number;

  constructor(code: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }

  toResponse(): ApiErrorResponse {
    return { code: this.code, message: this.message };
  }
}
