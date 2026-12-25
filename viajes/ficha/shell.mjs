// Only static, versioned markup. The renderer uses textContent for JSON.
const heroArt = new Map([
  ['india', `
    <svg class="hero-art" viewBox="0 0 160 108" aria-hidden="true" focusable="false">
      <circle cx="80" cy="42" r="26" fill="#edb16e"/>
      <path d="M8 100V74Q8 58 30 48Q52 58 52 74V100M108 100V74Q108 58 130 48Q152 58 152 74V100" fill="#602e42" stroke="#edb16e" stroke-width="2"/>
      <path d="M48 100V61Q48 40 80 25Q112 40 112 61V100Z" fill="#602e42" stroke="#edb16e" stroke-width="2"/>
      <path d="M65 100V69Q65 58 80 49Q95 58 95 69V100M8 100H152M22 106H138" fill="none" stroke="#f7d8ac" stroke-width="2"/>
    </svg>`],
  ['lisboa', `
    <svg class="azulejo" viewBox="0 0 640 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="lisboa-hero-tile" width="64" height="64" patternUnits="userSpaceOnUse">
          <rect x="3" y="3" width="58" height="58" rx="8" fill="#245789"/>
          <path d="M32 6Q33 29 58 32Q33 34 32 58Q30 34 6 32Q30 30 32 6Z" fill="#4075a2"/>
          <circle cx="32" cy="32" r="5" fill="#76a0bf"/>
        </pattern>
        <linearGradient id="lisboa-hero-shade">
          <stop stop-color="#173f70" offset=".40"/>
          <stop stop-color="#173f70" stop-opacity=".50" offset="1"/>
        </linearGradient>
      </defs>
      <rect width="640" height="240" fill="url(#lisboa-hero-tile)"/>
      <rect width="640" height="240" fill="url(#lisboa-hero-shade)"/>
    </svg>
    <svg class="tram" viewBox="0 0 160 112" role="img" aria-label="Tranvía 28" focusable="false">
      <path d="M13 18h137M85 18l-7 12 9 9" fill="none" stroke="#d7e9f4" stroke-width="2" stroke-linecap="round"/>
      <rect x="13" y="39" width="133" height="54" rx="12" fill="#ffce43"/>
      <path d="M13 70h133v7H13z" fill="#fff5d5"/>
      <path d="M24 49h17v15H24zm23 0h17v15H47zm23 0h17v15H70zm23 0h17v15H93z" fill="#173f70"/>
      <rect x="116" y="47" width="23" height="18" rx="3" fill="#173f70"/>
      <text x="127.5" y="60" text-anchor="middle" fill="white" font-family="system-ui,sans-serif" font-size="11" font-weight="800">28</text>
      <circle cx="38" cy="94" r="8" fill="#102b50" stroke="#e9f2f7" stroke-width="2"/>
      <circle cx="120" cy="94" r="8" fill="#102b50" stroke="#e9f2f7" stroke-width="2"/>
    </svg>`]
]);

export function applyHeroTheme(hero, theme) {
  if (theme) hero.dataset.theme = theme;
  const markup = heroArt.get(theme);
  if (!markup) return;

  const art = hero.ownerDocument.createElement('template');
  art.innerHTML = markup;
  hero.append(...art.content.children);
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
        <p class="hero-clocks"><span class="clock-local"></span> <span class="clock-destination"></span></p>
      </div>
    </header>
    <div class="trip-content">
      <div class="today-link">
        <button class="today-link-share" type="button">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
            <path d="M12 15V3m-4 4 4-4 4 4M5 12v8h14v-8"/>
          </svg>
          Compartir hoy
        </button>
        <p class="share-status today-link-status" role="status"></p>
      </div>
      <nav class="guide-sections" aria-label="Secciones de la guía" hidden></nav>
      <section id="dias" class="days" hidden aria-labelledby="days-title">
        <div class="days-heading">
          <h2 id="days-title">Día a día</h2>
          <button class="day-auto" type="button" aria-controls="day-card">Hoy automático</button>
        </div>
        <p class="time-note"></p>
        <div class="day-picker" role="group" aria-label="Elegir día"></div>
      </section>
      <p class="day-notice" hidden>Hoy queda fuera de las fechas del viaje.</p>
      <section id="day-card" class="card today-card" hidden aria-labelledby="today-title">
        <header class="day-header">
          <div class="days-heading">
            <h2 id="today-title">Hoy</h2>
            <button class="day-share" type="button" hidden>Compartir resumen</button>
          </div>
          <div class="day-meta">
            <p class="today-date" aria-live="polite"></p>
            <p class="day-weather" role="status" hidden></p>
          </div>
          <div class="day-steps" role="group" aria-label="Cambiar de día" hidden>
            <button class="day-prev" type="button" aria-controls="day-card" disabled>Anterior</button>
            <button class="day-next" type="button" aria-controls="day-card" disabled>Siguiente</button>
          </div>
        </header>
        <div class="day-content"></div>
        <p class="share-status" role="status"></p>
      </section>
      <div class="cards"></div>
    </div>
  </template>
`;
  document.querySelector('#ficha-root').replaceWith(shell.content);
}
