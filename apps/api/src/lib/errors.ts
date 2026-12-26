export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export class IntegrationNotConfiguredError extends AppError {
  constructor(provider: string, requiredEnv: string, message?: string) {
    super(
      503,
      'INTEGRATION_NOT_CONFIGURED',
      message ??
        `${provider} integration is not configured on this server. Set ${requiredEnv} in apps/api/.env to enable live functionality.`,
      {
        provider,
        requiredEnv,
        setupGuide: 'docs/AI_INTEGRATION_SETUP.md',
      },
    );
  }
}

export class PlanLimitError extends AppError {
  constructor(message: string, details?: unknown) {
    super(402, 'PLAN_LIMIT_REACHED', message, details);
  }
}
