/**
 * Simple API Error handling
 * Provides type-safe error handling for HTTP API requests
 */

/**
 * Simple API Error class for HTTP requests
 */
export class ApiError extends Error {
  public readonly httpStatusCode: number;
  public readonly endpoint?: string;
  public readonly responseBody?: string;
  public readonly method?: string;
  public readonly timestamp: Date;

  constructor(
    message: string,
    httpStatusCode: number,
    endpoint?: string,
    responseBody?: string,
    method?: string
  ) {
    super(message);
    this.name = 'ApiError';
    this.httpStatusCode = httpStatusCode;
    this.endpoint = endpoint;
    this.responseBody = responseBody;
    this.method = method;
    this.timestamp = new Date();

    // Maintains proper stack trace for where our error was thrown (only available on V8)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, ApiError);
    }
  }

  /**
   * Check if error is authentication related (401)
   */
  isAuthError(): boolean {
    return this.httpStatusCode === 401;
  }

  /**
   * Check if error is due to invalid credentials (401 with specific indicators)
   */
  isInvalidCredentials(): boolean {
    return this.httpStatusCode === 401 &&
      (this.responseBody?.toLowerCase().includes('invalid') ||
        this.responseBody?.toLowerCase().includes('unauthorized') ||
        this.responseBody?.toLowerCase().includes('credentials'));
  }

  /**
   * Check if error is due to expired token (401 with token indicators)
   */
  isTokenExpired(): boolean {
    return this.httpStatusCode === 401 &&
      (this.responseBody?.toLowerCase().includes('expired') ||
        this.responseBody?.toLowerCase().includes('token'));
  }

  /**
   * Check if error is a client error (4xx)
   */
  isClientError(): boolean {
    return this.httpStatusCode >= 400 && this.httpStatusCode < 500;
  }

  /**
   * Check if error is a server error (5xx)
   */
  isServerError(): boolean {
    return this.httpStatusCode >= 500 && this.httpStatusCode < 600;
  }

  /**
   * Check if error should be retried (server errors and some specific client errors)
   */
  isRetryable(): boolean {
    // Retry on server errors (5xx) or rate limiting (429)
    return this.httpStatusCode >= 500 || this.httpStatusCode === 429;
  }

  /**
   * Returns a structured error object for logging
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      httpStatusCode: this.httpStatusCode,
      endpoint: this.endpoint,
      method: this.method,
      responseBody: this.responseBody,
      timestamp: this.timestamp.toISOString(),
      stack: this.stack
    };
  }
}

/**
 * Type guard to check if error is ApiError
 */
export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * Utility functions for API error handling
 */
export const ApiErrorUtils = {
  /**
   * Check if an error should be retried
   */
  shouldRetry(error: unknown, maxRetries: number = 3, currentRetry: number = 0): boolean {
    if (currentRetry >= maxRetries) return false;

    if (isApiError(error)) {
      return error.isRetryable();
    }

    // For unknown errors, don't retry
    return false;
  },

  /**
   * Calculate retry delay with exponential backoff
   */
  calculateRetryDelay(attempt: number, baseDelay: number = 1000, maxDelay: number = 30000): number {
    const delay = baseDelay * Math.pow(2, attempt);
    return Math.min(delay, maxDelay);
  },

  /**
   * Extract user-friendly message from any error
   */
  getUserMessage(error: unknown): string {
    if (isApiError(error)) {
      if (error.isInvalidCredentials()) {
        return 'Invalid username or password. Please check your credentials.';
      } else if (error.isTokenExpired()) {
        return 'Your session has expired. Please login again.';
      } else if (error.httpStatusCode === 404) {
        return 'The requested resource was not found.';
      } else if (error.httpStatusCode === 403) {
        return 'You do not have permission to access this resource.';
      } else if (error.isServerError()) {
        return 'A server error occurred. Please try again later.';
      } else {
        return error.message;
      }
    }

    if (error instanceof Error) {
      return error.message;
    }

    return 'An unexpected error occurred';
  },

  /**
   * Convert any error to a structured log object
   */
  toLogObject(error: unknown): object {
    if (isApiError(error)) {
      return error.toJSON();
    }

    if (error instanceof Error) {
      return {
        name: error.name,
        message: error.message,
        stack: error.stack,
        timestamp: new Date().toISOString()
      };
    }

    return {
      error: String(error),
      timestamp: new Date().toISOString()
    };
  }
};
