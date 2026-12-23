/**
 * While the app opens, Firebase renews the saved sign-in and looks the account up, and waits up to 30 seconds for each
 * before it says who is signed in. On a signal that carries nothing, that kept organizers on "Loading…" at the courts.
 * This makes those two requests fail after `ms` in all; Firebase takes that as "no network" and keeps the person signed
 * in, as it does offline, and checks again later. Returns a function that puts the ordinary fetch back.
 */
export function quickSignInCheck(scope: { fetch: typeof fetch }, ms: number): () => void {
  const own = scope.fetch;
  let tooSlow: Promise<never> | null = null; // one limit for both, from the first
  scope.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const answer = own.call(scope as never, input, init);
    if (!/accounts:lookup|securetoken\.googleapis\.com/.test(url)) return answer;
    tooSlow ??= new Promise((_, reject) => setTimeout(() => reject(new TypeError("The sign-in check was too slow.")), ms));
    return Promise.race([answer, tooSlow]);
  };
  return () => { scope.fetch = own; };
}
