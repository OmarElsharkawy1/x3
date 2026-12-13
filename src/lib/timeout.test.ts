import { afterEach, describe, expect, it, vi } from "vitest";
import { ServerTimeoutError, withTimeout } from "./timeout";

describe("withTimeout", () => {
  afterEach(() => vi.useRealTimers());

  it("gives up on an answer that never comes", async () => {
    vi.useFakeTimers();
    const never = new Promise<string>(() => {});
    const result = withTimeout(never, 10_000);
    const settled = vi.fn();
    result.then(settled, settled);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).rejects.toBeInstanceOf(ServerTimeoutError);
  });

  it("passes through an answer or an error that comes in time", async () => {
    await expect(withTimeout(Promise.resolve("ok"), 10_000)).resolves.toBe("ok");
    await expect(withTimeout(Promise.reject(new Error("refused")), 10_000)).rejects.toThrow("refused");
  });
});
