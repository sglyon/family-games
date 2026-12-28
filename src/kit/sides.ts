// Hidden sides: how many players can secretly be on the small side (foxes, spies, odd ones).
// Browser-safe, so the lobby says the same number the game will deal.

/** The most a table of `n` can have: they always start outnumbered. */
export const mostHidden = (n: number): number => Math.max(1, Math.ceil(n / 2) - 1);

/** What a table of `n` gets: the number asked for (0 means `auto`), up to `mostHidden`. */
export const hiddenCount = (n: number, asked: number, auto: number): number => Math.min(asked > 0 ? asked : auto, mostHidden(n));
