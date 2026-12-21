export const TRAVEL_DOC = 'viajes';
export const CASA_TRAVEL_DOC = 'viajes_casa';

// Same Casa claim used by manageViajesCasa. Client gate, never a substitute
// for Firestore's exact casaReader rule. Errors or incomplete evidence deny.
export async function claimedCasaToken(user) {
  try {
    const { claims, token } = await user.getIdTokenResult();
    return claims.casa === true && claims.email_verified === true && claims.childRole !== 'supervised' &&
      typeof token === 'string' && token ? token : null;
  } catch { return null; }
}

export function parentCasa(window, location) {
  try {
    const parent = window.parent;
    if (parent === window || parent.location.origin !== location.origin || parent.location.pathname !== '/casa/') return null;
    const auth = parent.__casaAuth;
    const email = auth?.email?.();
    if (typeof email !== 'string' || !email || auth.ok?.() !== true || typeof auth.idToken !== 'function') return null;
    return { email, idToken: () => auth.idToken() };
  } catch { return null; }
}

export async function readTravelDoc({ doc, project, token, signal, request = globalThis.fetch }) {
  if ((doc !== TRAVEL_DOC && doc !== CASA_TRAVEL_DOC) || !token || typeof project !== 'string' || !/^[a-z][a-z0-9-]{4,29}$/u.test(project) || signal?.aborted) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/casa_json/${doc}`;
    const response = await request(url, { signal, cache: 'no-store', credentials: 'omit', headers: { Authorization: `Bearer ${token}` } });
    if (response.status !== 200 || signal?.aborted) return null;
    const body = (await response.json())?.fields?.body?.stringValue;
    return typeof body === 'string' && !signal?.aborted ? JSON.parse(body) : null;
  } catch { return null; }
}

export async function viajeCasaToken(window, location, service) {
  const parent = parentCasa(window, location);
  const user = service?.currentUser;
  try {
    if (parent) {
      const token = await parent.idToken();
      return parentCasa(window, location)?.email === parent.email ? token : null;
    }
    const token = await claimedCasaToken(user);
    return service?.currentUser === user ? token : null;
  } catch { return null; }
}