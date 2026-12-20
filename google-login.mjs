export function googlePopupErrorMessage(reason) {
  if (reason?.code === 'auth/popup-blocked') {
    return 'Este navegador ha bloqueado la ventana de Google. Abre esta página en Safari o Chrome y vuelve a intentarlo.';
  }
  if (reason?.code === 'auth/popup-closed-by-user') {
    return 'Se ha cerrado la ventana de Google. Puedes volver a intentarlo.';
  }
  return 'No se ha podido iniciar sesión con Google.';
}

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
