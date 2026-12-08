import { env } from "./env.js";

export type CachePolicy =
  | "administrative"
  | "search"
  | "no-store";

export function createPublicCacheControl(
  maxAge: number,
  staleWhileRevalidate: number
): string {
  if (
    !Number.isSafeInteger(maxAge) ||
    maxAge < 0 ||
    !Number.isSafeInteger(staleWhileRevalidate) ||
    staleWhileRevalidate < 0
  ) {
    throw new RangeError(
      "Cache durations must be non-negative safe integers."
    );
  }

  if (maxAge === 0) {
    return "no-store";
  }

  const directives = [
    "public",
    `max-age=${maxAge}`
  ];

  if (staleWhileRevalidate > 0) {
    directives.push(
      `stale-while-revalidate=${staleWhileRevalidate}`
    );
  }

  return directives.join(", ");
}

export function getCacheControl(
  policy: CachePolicy
): string {
  switch (policy) {
    case "administrative":
      return createPublicCacheControl(
        env.CACHE_MAX_AGE_SECONDS,
        env.CACHE_STALE_WHILE_REVALIDATE_SECONDS
      );

    case "search":
      return createPublicCacheControl(
        env.CACHE_SEARCH_MAX_AGE_SECONDS,
        env.CACHE_SEARCH_STALE_WHILE_REVALIDATE_SECONDS
      );

    case "no-store":
      return "no-store";
  }
}
