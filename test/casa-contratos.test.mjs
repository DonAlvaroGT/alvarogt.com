import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  readPlantasAlertaFromFrame, readTablonQueueFromFrame,
  readTripSoonFromGoFrame, readTripTitleFromGoFrame,
} from '../casa/app.js';

const casa = 'casa/app.js', go = 'go/index.html', tablon = 'tablon/index.html';
const board = 'tablon/_private/board.js', plantas = 'plantas/app.js';
const viajes = 'viajes/index.html', access = 'viajes/access.mjs';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const uncommentHtml = text => text.replace(/<!--[\s\S]*?-->/g, '');
const markup = text => uncommentHtml(text).replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
const blocks = (text, tag) => [...text.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}\\s*>`, 'gi'))]
  .map(([, body]) => body).join('\n');

// Conserva los literales (atributos, selectores, URLs y plantillas); descarta comentarios.
const uncommentJs = text => text.replace(
  /\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|`(?:\\[\s\S]|[^`\\])*`/g,
  part => part.startsWith('/') ? part.replace(/[^\r\n]/g, ' ') : part,
);
const js = file => uncommentJs(file.endsWith('.html') ? blocks(uncommentHtml(read(file)), 'script') : read(file));
const rx = (parts, ...values) => new RegExp(String.raw(parts, ...values));
const literal = name => `['"]${name}['"]`;

function find(source, pattern, connection, file, expected) {
  const match = pattern.exec(source);
  assert.ok(match, `${connection} — ${file}: falta ${expected}`);
  return match;
}

function frame(content) {
  return {
    contentDocument: { body: {}, ...content },
    contentWindow: { location: { href: 'https://example.test/iframe/' } },
  };
}

function attrs(values) {
  return frame({ documentElement: { getAttribute: name => values[name] ?? null } });
}

function observes(source, receiver, target, names, connection, file) {
  const filters = [...source.matchAll(new RegExp(
    String.raw`${receiver}\.observe\(\s*${target}\s*,\s*\{([^{}]*)\}\s*\)`, 'g',
  ))].flatMap(([, options]) => {
    if (!/\battributes\s*:\s*true\b/.test(options)) return [];
    const filter = /\battributeFilter\s*:\s*\[([^\]]*)\]/.exec(options);
    return filter ? [[...filter[1].matchAll(/['"]([^'"]+)['"]/g)].map(([, name]) => name)] : [];
  });
  assert.ok(filters.some(filter => names.every(name => filter.includes(name))),
    `${connection} — ${file}: falta observar ${names.join(', ')} en attributeFilter de documentElement`);
}

function writesFlag(file, name, connection) {
  find(js(file), rx`\bdocument\.documentElement\.setAttribute\(\s*${literal(name)}\s*,\s*[^,;?()]+\?\s*['"]1['"]\s*:\s*['"]0['"]\s*\)`,
    connection, file, `documentElement.setAttribute(${name}, condición ? '1' : '0')`);
}

test('Casa ↔ Tablón: cola pendiente', () => {
  const connection = 'Cola Casa ↔ Tablón';
  const calls = [];
  const queueFrame = frame({ querySelector(selector) {
    calls.push(selector);
    if (selector === '#board-root') return { hidden: false };
    if (selector === '#queue-list') return { querySelector(item) {
      calls.push(item);
      return item === '.queue-item' ? {} : null;
    } };
    return null;
  } });
  assert.equal(readTablonQueueFromFrame(queueFrame), true, `${connection} — ${casa}: no encuentra #queue-list .queue-item`);
  for (const selector of ['#board-root', '#queue-list', '.queue-item']) {
    assert.ok(calls.includes(selector), `${connection} — ${casa}: falta querySelector(${selector})`);
  }
  find(markup(read(tablon)), /<[a-zA-Z][\w-]*\b[^<>]*\sid\s*=\s*(['"])board-root\1(?=\s|\/?>)/,
    connection, tablon, 'un elemento con id="board-root"');
  const source = js(board);
  const [, html] = find(source, /^\s*const\s+BOARD_HTML\s*=\s*("(?:\\.|[^"\\])*")\s*;/m, connection, board, 'BOARD_HTML');
  find(markup(JSON.parse(html)), /<[a-zA-Z][\w-]*\b[^<>]*\sid\s*=\s*(['"])queue-list\1(?=\s|\/?>)/,
    connection, board, 'id="queue-list" en BOARD_HTML');
  // BOARD_HTML trae el contenedor; las filas se añaden al renderizar la cola, no el historial.
  const [, row] = find(source, /\bupdateHtml\(\s*document\.querySelector\(\s*['"]#queue-list['"]\s*\)\s*,\s*queues\.map\(\s*\w+\s*=>\s*`(<[a-z][^<>]*>)/i,
    connection, board, 'el marcado que se inserta en #queue-list');
  const classes = /\sclass\s*=\s*(['"])(.*?)\1/.exec(row)?.[2].split(/\s+/) ?? [];
  assert.ok(classes.includes('queue-item'), `${connection} — ${board}: falta class="queue-item" en las filas de #queue-list`);
});

test('Casa ↔ Go: viaje cercano', () => {
  const connection = 'Viaje cercano Casa ↔ Go';
  for (const flag of ['1', '0']) {
    assert.equal(readTripSoonFromGoFrame(attrs({ 'data-trip-soon': flag })), flag === '1',
      `${connection} — ${casa}: getAttribute(data-trip-soon) con valor ${flag}`);
  }
  assert.equal(readTripTitleFromGoFrame(attrs({ 'data-trip-title': 'Viaje de prueba' })), 'Viaje de prueba',
    `${connection} — ${casa}: getAttribute(data-trip-title)`);
  observes(js(casa), 'observer', 'doc\\.documentElement', ['data-trip-soon', 'data-trip-title'], connection, casa);
  writesFlag(go, 'data-trip-soon', connection);
  find(js(go), /\bdocument\.documentElement\.setAttribute\(\s*['"]data-trip-title['"]\s*,\s*\w+\s*\)/,
    connection, go, 'documentElement.setAttribute(data-trip-title, título)');
});

test('Casa ↔ Plantas: aviso de riego', () => {
  const connection = 'Riego Casa ↔ Plantas';
  for (const flag of ['1', '0']) {
    assert.equal(readPlantasAlertaFromFrame(attrs({ 'data-plantas-alerta': flag })), flag === '1',
      `${connection} — ${casa}: getAttribute(data-plantas-alerta) con valor ${flag}`);
  }
  observes(js(casa), 'observer', 'doc\\.documentElement', ['data-plantas-alerta'], connection, casa);
  writesFlag(plantas, 'data-plantas-alerta', connection);
});

test('Casa ↔ Viajes: vista hoy del iframe', () => {
  const connection = 'Vista hoy Casa ↔ Viajes';
  const source = js(casa);
  find(source, /if\s*\(\s*view\s*===\s*['"]viajes['"]\s*\)\s*applyViajesHoy\(\s*frame\s*\)/,
    connection, casa, 'applyViajesHoy(frame) para la vista viajes');
  const [apply] = find(source, /\bfunction\s+applyViajesHoy\(frame\)\s*\{[\s\S]*?^\}/m,
    connection, casa, 'la función applyViajesHoy del iframe');
  find(apply, /\bconst\s+html\s*=.*\bframe\.contentDocument\.documentElement\s*;/,
    connection, casa, 'documentElement del iframe Viajes');
  find(apply, /\bhtml\.setAttribute\(\s*['"]data-viajes-vista['"]\s*,\s*['"]hoy['"]\s*\)/,
    connection, casa, 'setAttribute(data-viajes-vista, hoy)');
  observes(js(viajes), String.raw`new\s+MutationObserver\([^\n]*?\)`, 'document\\.documentElement', ['data-viajes-vista'], connection, viajes);
  const css = blocks(uncommentHtml(read(viajes)), 'style').replace(/\/\*[\s\S]*?\*\//g, '');
  find(css, /(?:^|})\s*html\[\s*data-viajes-vista\s*=\s*(?:"hoy"|'hoy'|hoy)\s*\][^{}]*\{\s*[^{};]+:\s*[^{};]+/,
    connection, viajes, 'una regla CSS activa html[data-viajes-vista=hoy]');
});

for (const [command, receiver] of [['open-queue', board], ['regar-alerta', plantas]]) {
  test(`Casa → ${receiver}: mensaje ${command}`, () => {
    const connection = `Mensaje ${command} Casa → ${receiver}`;
    find(js(casa), rx`\bframe\.contentWindow(?:\?\.|\.)postMessage\(\s*\{\s*casa\s*:\s*${literal(command)}\s*\}\s*,\s*location\.origin\s*\)`,
      connection, casa, `postMessage({ casa: '${command}' }, location.origin)`);
    const [, , event, handler] = find(js(receiver), /^([ \t]*)[^\n]*?\bwindow\.addEventListener\(\s*['"]message['"]\s*,\s*\(?\s*(\w+)\s*\)?\s*=>\s*\{([\s\S]*?)^\1\}\s*\)/m,
      connection, receiver, 'el receptor addEventListener(message, …)');
    find(handler, rx`\b${event}\.data\?\.casa\s*(?:!==|===)\s*${literal(command)}`,
      connection, receiver, `la comprobación event.data?.casa para '${command}'`);
  });
}

test('Casa → Go, Tablón, Plantas y Viajes: sesión del padre', () => {
  const connection = 'Sesión compartida __casaAuth';
  const [, definition] = find(js(casa), /\bwindow\.__casaAuth\s*=\s*(\{[\s\S]*?^\s*\})\s*;/m,
    connection, casa, 'la asignación de window.__casaAuth');
  // Solo se construye el objeto del contrato; no se ejecuta setupGoogle ni se importa Firebase.
  const context = { casaOk: () => false };
  const api = runInNewContext(`(${definition})`, context, { filename: casa, timeout: 100 });
  const required = ['email', 'idToken', 'ok'];
  for (const method of [...required, 'boardFirestore']) {
    assert.ok(Object.hasOwn(api, method) && typeof api[method] === 'function',
      `${connection} — ${casa}: falta el método ${method} en window.__casaAuth`);
  }
  for (const file of [go, tablon, plantas, access]) {
    let source = js(file);
    let object = String.raw`window\.parent\.__casaAuth`;
    if (file === access) {
      [source] = find(source, /\bfunction\s+parentCasa\([^)]*\)\s*\{[\s\S]*?^\}/m, connection, file, 'parentCasa');
      find(source, /\bconst\s+parent\s*=\s*window\.parent\s*;/, connection, file, 'el padre del iframe');
      const [, alias] = find(source, /\bconst\s+(\w+)\s*=\s*parent\.__casaAuth\s*;/, connection, file, 'la lectura de parent.__casaAuth');
      object = String.raw`\b${alias}`;
    }
    const used = [...source.matchAll(new RegExp(String.raw`${object}(?:\?\.|\.)(\w+)\s*(?:\?\.)?\(`, 'g'))].map(([, method]) => method);
    for (const method of new Set(used)) {
      assert.ok(Object.hasOwn(api, method) && typeof api[method] === 'function',
        `${connection} — ${file} llama a ${method}, pero no existe en ${casa}`);
    }
    for (const method of file === tablon ? [...required, 'boardFirestore'] : required) {
      assert.ok(used.includes(method), `${connection} — ${file}: falta llamar a ${method} en __casaAuth del padre`);
    }
  }
});
