const DAY = 86_400_000;

/** The whole days a deadline is away, rounded up, never below one. */
export const daysUntil = (left: number): number => Math.max(1, Math.ceil(left / DAY));
