export function createSingleFlight<T>(
  operation: () => Promise<T>
): () => Promise<T> {
  let inFlight: Promise<T> | undefined;

  return () => {
    if (inFlight) {
      return inFlight;
    }

    inFlight = Promise.resolve()
      .then(operation)
      .finally(() => {
        inFlight = undefined;
      });

    return inFlight;
  };
}
