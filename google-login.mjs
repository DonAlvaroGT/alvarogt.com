// Acota el estado de la interfaz; Firebase puede completar la sesión más tarde.
export function createGoogleLogin({ busy, start, timeout, error, timeoutMs = 60_000 }) {
  let attempt;
  function reset() {
    if (!attempt) return;
    clearTimeout(attempt.timer);
    attempt = null;
    busy(false);
  }
  async function run(open) {
    if (attempt) return;
    const active = {};
    attempt = active;
    const isCurrent = () => attempt === active;
    busy(true);
    start();
    active.timer = setTimeout(() => {
      reset();
      timeout();
    }, timeoutMs);
    try {
      await open(isCurrent);
    } catch (reason) {
      if (isCurrent()) error(reason);
    } finally {
      if (isCurrent()) reset();
    }
  }
  return { run, reset };
}
