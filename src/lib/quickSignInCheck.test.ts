import { afterEach, describe, expect, it, vi } from "vitest";
import { quickSignInCheck } from "./quickSignInCheck";

const LOOKUP = "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=k";
const TOKEN = "https://securetoken.googleapis.com/v1/token?key=k";
const never = () => new Promise<Response>(() => {});

describe("the sign-in check while the app opens", () => {
  afterEach(() => vi.useRealTimers());

  it("gives up after the limit, counted once for the token and the account together", async () => {
    vi.useFakeTimers();
    const scope = { fetch: vi.fn(never) as unknown as typeof fetch };
    quickSignInCheck(scope, 3000);
    const token = scope.fetch(TOKEN).catch((e) => String(e));
    await vi.advanceTimersByTimeAsync(2900);
    const lookup = scope.fetch(LOOKUP).catch((e) => String(e));
    await vi.advanceTimersByTimeAsync(100);
    expect(await token).toContain("too slow");
    expect(await lookup).toContain("too slow");
  });
  it("passes on an answer that comes in time, and never touches anything else", async () => {
    vi.useFakeTimers();
    const ok = {} as Response;
    const scope = { fetch: vi.fn(async () => ok) as unknown as typeof fetch };
    quickSignInCheck(scope, 3000);
    expect(await scope.fetch(LOOKUP)).toBe(ok);
    let done = false;
    scope.fetch = vi.fn(never) as unknown as typeof fetch;
    quickSignInCheck(scope, 3000);
    void scope.fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=k").finally(() => { done = true; });
    void scope.fetch("https://firestore.googleapis.com/x").finally(() => { done = true; });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).toBe(false);
  });
  it("puts the phone's own fetch back when told", () => {
    const own = (async () => ({})) as unknown as typeof fetch;
    const scope = { fetch: own };
    const stop = quickSignInCheck(scope, 3000);
    expect(scope.fetch).not.toBe(own);
    stop();
    expect(scope.fetch).toBe(own);
  });
});
