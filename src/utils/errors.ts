/** An error the user can act on. `code` is a key under `errors` in the translations. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly params: Record<string, string | number> = {},
  ) {
    super(code);
    this.name = 'AppError';
  }
}
