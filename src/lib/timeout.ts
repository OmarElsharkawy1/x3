// A phone's connection to the database can stall silently (after switching
// between Wi-Fi and mobile data, or reopening the app). Firestore then waits
// for a server answer forever. Server checks use this to give up instead.

export const SERVER_TIMEOUT_MS = 10_000;

export class ServerTimeoutError extends Error {
  constructor() {
    super("The server didn't answer in time.");
    this.name = "ServerTimeoutError";
  }
}

/** The promise's own result, or ServerTimeoutError if it hasn't settled within `ms`. */
export function withTimeout<T>(p: Promise<T>, ms = SERVER_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ServerTimeoutError()), ms);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}
