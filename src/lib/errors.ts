/** Readable text for anything thrown or rejected; plugin-sql rejects with plain strings. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
