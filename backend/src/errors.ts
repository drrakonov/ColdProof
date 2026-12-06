import type { z } from 'zod';

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export function parseOrThrow<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  input: unknown
): z.output<TSchema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const pathLabel = issue?.path?.length ? `${issue.path.join('.')}: ` : '';
    throw new HttpError(400, `${pathLabel}${issue?.message ?? 'Invalid request payload'}`);
  }
  return result.data as z.output<TSchema>;
}
