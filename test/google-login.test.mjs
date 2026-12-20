import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoogleLogin, googlePopupErrorMessage } from '../google-login.mjs';

function fixture(timeoutMs = 60_000) {
  const events = [];
  let timedOut;
  const expired = new Promise(resolve => { timedOut = resolve; });
  const login = createGoogleLogin({
    busy: active => events.push(active),
    start: () => events.push('entrando'),
    timeout: () => { events.push('agotado'); timedOut(); },
    error: reason => events.push(reason.message),
    timeoutMs
  });
  return { login, events, expired };
}

test('la espera sin respuesta desbloquea el botón y permite reintentar', async () => {
  const { login, events, expired } = fixture(5);
  let rejectOld;
  const old = login.run(() => new Promise((_, reject) => { rejectOld = reject; }));
  await login.run(() => assert.fail('no abre otro popup mientras espera'));
  await expired;
  const retry = login.run(async () => { throw new Error('ventana cerrada'); });
  rejectOld(new Error('respuesta tardía'));
  await Promise.all([old, retry]);
  assert.deepEqual(events, [true, 'entrando', false, 'agotado', true, 'entrando', 'ventana cerrada', false]);
});

test('al volver del redirect o recibir sesión, el intento anterior ya no modifica la interfaz', async () => {
  const { login, events } = fixture();
  let fail;
  let current;
  const old = login.run(isCurrent => {
    current = isCurrent;
    return new Promise((_, reject) => { fail = reject; });
  });
  assert.equal(current(), true);
  login.reset();
  assert.equal(current(), false);
  fail(new Error('tardío'));
  await old;
  assert.deepEqual(events, [true, 'entrando', false]);
});

test('si el navegador integrado bloquea la ventana, Google explica cómo salir sin intentar un redirect', async () => {
  const events = [];
  const login = createGoogleLogin({
    busy: active => events.push(active),
    start: () => events.push('entrando'),
    timeout: () => assert.fail('el bloqueo es inmediato'),
    error: reason => events.push(googlePopupErrorMessage(reason))
  });
  await login.run(async () => { throw { code: 'auth/popup-blocked' }; });
  assert.deepEqual(events, [true, 'entrando',
    'Este navegador ha bloqueado la ventana de Google. Abre esta página en Safari o Chrome y vuelve a intentarlo.', false]);
});

test('cerrar Google permite reintentar sin diagnosticar un bloqueo; otros errores no exponen detalles', () => {
  assert.equal(googlePopupErrorMessage({ code: 'auth/popup-closed-by-user' }),
    'Se ha cerrado la ventana de Google. Puedes volver a intentarlo.');
  assert.equal(googlePopupErrorMessage({ message: 'datos internos' }), 'No se ha podido iniciar sesión con Google.');
});
