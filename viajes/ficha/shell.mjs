// Only static, versioned markup. The renderer uses textContent for JSON.
export function applyHeroTheme(hero, theme) {
  if (theme) hero.dataset.theme = theme;
  if (theme !== 'india') return;

  const art = hero.ownerDocument.createElement('template');
  art.innerHTML = `
    <svg class="hero-art" viewBox="0 0 160 108" aria-hidden="true" focusable="false">
      <circle cx="80" cy="42" r="26" fill="#edb16e"/>
      <path d="M8 100V74Q8 58 30 48Q52 58 52 74V100M108 100V74Q108 58 130 48Q152 58 152 74V100" fill="#602e42" stroke="#edb16e" stroke-width="2"/>
      <path d="M48 100V61Q48 40 80 25Q112 40 112 61V100Z" fill="#602e42" stroke="#edb16e" stroke-width="2"/>
      <path d="M65 100V69Q65 58 80 49Q95 58 95 69V100M8 100H152M22 106H138" fill="none" stroke="#f7d8ac" stroke-width="2"/>
    </svg>`;
  hero.append(art.content.firstElementChild);
}

export function mountShell() {
  const shell = document.createElement('template');
  shell.innerHTML = `
  <div class="shell">
    <nav class="toolbar" aria-label="Viajes">
      <a href="/viajes/">← Viajes</a>
      <button id="sign-out" type="button" hidden>Salir</button>
    </nav>
    <main>
      <section id="gate" class="gate" aria-labelledby="gate-title">
        <p class="eyebrow">Zona privada</p>
        <h1 id="gate-title">Casa · Viajes</h1>
        <p id="status" role="status">Comprobando la sesión…</p>
        <button id="sign-in" type="button" disabled>Continuar con Google</button>
        <a id="google-standalone" target="_top" hidden>Abrir la guía fuera del panel</a>
        <button id="retry" type="button" hidden>Reintentar</button>
      </section>
      <div id="app" hidden></div>
    </main>
    <footer>Creado por Álvaro GT y sus minions</footer>
  </div>
  <template id="trip-view">
    <header class="hero">
      <div class="hero-copy">
        <p class="eyebrow destination" hidden></p>
        <h1></h1>
        <p class="subtitle" hidden></p>
        <p class="group" hidden></p>
        <ul class="chips" aria-label="Resumen del viaje"></ul>
      </div>
    </header>
    <div class="trip-content">
      <section class="days" hidden aria-labelledby="days-title">
        <div class="days-heading">
          <h2 id="days-title">Día a día</h2>
          <button class="day-auto" type="button" aria-controls="day-card">Hoy automático</button>
        </div>
        <p class="time-note"></p>
        <div class="day-picker" role="group" aria-label="Elegir día"></div>
      </section>
      <p class="day-notice" hidden>Hoy queda fuera de las fechas del viaje.</p>
      <section id="day-card" class="card today-card" hidden aria-labelledby="today-title">
        <h2 id="today-title">Hoy</h2>
        <p class="today-date" aria-live="polite"></p>
        <div class="day-content"></div>
      </section>
      <div class="cards"></div>
    </div>
  </template>
`;
  document.querySelector('#ficha-root').replaceWith(shell.content);
}
