import { createGoogleLogin, googlePopupErrorMessage } from '../google-login.mjs?v=20261220d';

// Igual que en Casa: el popup es el camino normal; el redirect requiere página completa.
export function createViajesGoogle({ auth, service, provider, busy, status, hasSession, parentOk, standalone }) {
  const topLevel = window === window.parent;
  let redirecting = false;
  const login = createGoogleLogin({
    busy,
    start: () => { standalone.hidden = true; status('Google · entrando…'); },
    timeout: () => {
      redirecting = false;
      if (!hasSession()) status('Google no ha terminado. Revisa la ventana o vuelve a intentarlo.');
    },
    error: reason => {
      redirecting = false;
      if (!hasSession()) status(googlePopupErrorMessage(reason));
    }
  });

  function reset() {
    redirecting = false;
    login.reset();
  }
  window.addEventListener('pageshow', event => {
    if (!event.persisted || !redirecting) return;
    reset();
    if (!hasSession()) status('No se ha completado la entrada con Google. Puedes volver a intentarlo.');
  });

  return {
    reset,
    async restore() {
      if (!topLevel) return;
      try { await auth.getRedirectResult(service); }
      catch (reason) { if (!hasSession()) status(googlePopupErrorMessage(reason)); }
    },
    open: () => login.run(async isCurrent => {
      try { await auth.signInWithPopup(service, provider); }
      catch (reason) {
        if (!isCurrent() || parentOk()) return;
        if (reason?.code !== 'auth/popup-blocked' && reason?.code !== 'auth/operation-not-supported-in-this-environment') throw reason;
        if (!topLevel) {
          standalone.search = location.search;
          standalone.hash = location.hash;
          standalone.hidden = false;
          status('Abre esta página fuera del panel para continuar con Google.');
          return;
        }
        redirecting = true;
        status('Google · abriendo…');
        await auth.signInWithRedirect(service, provider);
      }
    })
  };
}
