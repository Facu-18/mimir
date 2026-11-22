/** `@db.Date` columns round-trip through a JS Date at UTC midnight. */
export function toDbDate(date: string): Date;
export function toDbDate(date: string | null): Date | null;
export function toDbDate(date: string | null): Date | null {
  return date === null ? null : new Date(`${date}T00:00:00.000Z`);
}

export function fromDbDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}
