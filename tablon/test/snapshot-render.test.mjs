import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { board } from './source.mjs';

test('snapshot bursts render once and leave unchanged board containers alone', async () => {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) {
      elements.set(selector, {
        dataset: {},
        writes: 0,
        set innerHTML(html) {
          this.html = html;
          this.writes++;
        },
        querySelector: element,
        addEventListener() {},
      });
    }
    return elements.get(selector);
  }
  const document = {
    hidden: false,
    visibilityState: 'visible',
    querySelector: element,
    querySelectorAll: () => [],
    getElementById: element,
    addEventListener() {},
  };
  const frames = new Map();
  let nextFrame = 0;
  const listeners = new Map();
  const timeouts = new Map();
  let nextTimeout = 1;
  const window = {
    addEventListener() {},
    frameElement: null,
    tablonFirebase: {
      api: {
        doc: (_, collection) => collection,
        getDoc: async () => {},
        collection: (_, collection) => collection,
        query: (collection) => collection,
        where() {},
        documentId() {},
        onSnapshot(collection, apply) {
          listeners.set(collection, apply);
          return () => listeners.delete(collection);
        },
      },
    },
  };
  const context = {
    document,
    window,
    location: { hostname: 'alvarogt.com' },
    localStorage: { getItem: () => null },
    requestAnimationFrame(callback) {
      const id = nextFrame++;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout(callback) {
      const id = nextTimeout++;
      timeouts.set(id, callback);
      return id;
    },
    clearTimeout: (id) => timeouts.delete(id),
  };
  const { mount, unmount } = vm.runInNewContext(
    board.replace(/^export /gm, '') + '\n({ mount, unmount });',
    context,
  );
  await mount({ user: { uid: 'adult' }, claims: {}, setStatus() {} });
  let renders = 0;
  const render = window.tablonRender;
  window.tablonRender = () => { renders++; render(); };

  function emit(collection, docs) {
    listeners.get(collection)({ docs: docs.map(([id, value]) => ({ id, data: () => value })) });
  }
  function flushFrame() {
    assert.equal(frames.size, 1);
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    callback();
  }

  const task = ['homework', { title: 'Deberes', assignee: 'Nacho', points: 10, status: 'active' }];
  const reward = ['park', { title: 'Parque', assignee: 'Nacho', cost: 5, status: 'active' }];
  const balance = ['Nacho', { points: 20 }];
  const pending = ['instance', {
    taskId: task[0], period: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()),
    status: 'child_done',
  }];
  emit('tasks', [task]);
  emit('taskInstances', [pending]);
  emit('rewards', [reward]);
  emit('balances', [['Nacho', { points: 10 }]]);
  emit('balances', [balance]);
  assert.equal(renders, 0);
  flushFrame();
  assert.equal(renders, 1);
  assert.equal(element('#nacho-points').textContent, 20);
  assert.match(element('#task-list').html, /pending-validate/);
  assert.match(element('#queue-list').html, /data-action="validate-task"/);

  const containers = [
    '#task-list', '#reward-list', '#queue-list', '#child-grid', '#prize-history',
    '#delete-task-select', '#delete-reward-select', '#task-form [name="editPicker"]',
    '#reward-form [name="editPicker"]',
  ];
  const writes = () => containers.map((selector) => element(selector).writes);
  const initialWrites = writes();
  emit('balances', [balance]);
  emit('rewards', [reward]);
  emit('taskInstances', [pending]);
  flushFrame();
  assert.deepEqual(writes(), initialWrites);

  emit('balances', [['Nacho', { points: 30 }]]);
  flushFrame();
  assert.deepEqual(writes(), initialWrites.map((count, i) => i === 3 ? count + 1 : count));

  emit('balances', [balance]);
  assert.equal(frames.size, 1);
  unmount();
  assert.equal(frames.size, 0);
  assert.equal(element('#nacho-points').textContent, 0);
});

test('iframe oculto o document.hidden pinta con setTimeout, no rAF', async () => {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) {
      elements.set(selector, {
        dataset: {},
        writes: 0,
        set innerHTML(html) {
          this.html = html;
          this.writes++;
        },
        querySelector: element,
        addEventListener() {},
      });
    }
    return elements.get(selector);
  }
  const document = {
    hidden: true,
    visibilityState: 'hidden',
    querySelector: element,
    querySelectorAll: () => [],
    getElementById: element,
    addEventListener() {},
  };
  const frames = new Map();
  const timeouts = new Map();
  let nextTimeout = 1;
  const listeners = new Map();
  const window = {
    addEventListener() {},
    frameElement: { classList: { contains: () => false } },
    tablonFirebase: {
      api: {
        doc: (_, collection) => collection,
        getDoc: async () => {},
        collection: (_, collection) => collection,
        query: (collection) => collection,
        where() {},
        documentId() {},
        onSnapshot(collection, apply) {
          listeners.set(collection, apply);
          return () => listeners.delete(collection);
        },
      },
    },
    requestAnimationFrame(callback) {
      const id = frames.size + 1;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout(callback) {
      const id = nextTimeout++;
      timeouts.set(id, callback);
      return id;
    },
    clearTimeout: (id) => timeouts.delete(id),
  };
  const context = {
    document,
    window,
    location: { hostname: 'alvarogt.com' },
    localStorage: { getItem: () => null },
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
  };
  const { mount, unmount } = vm.runInNewContext(
    board.replace(/^export /gm, '') + '\n({ mount, unmount });',
    context,
  );
  await mount({ user: { uid: 'adult' }, claims: {}, setStatus() {} });
  let renders = 0;
  const render = window.tablonRender;
  window.tablonRender = () => { renders++; render(); };
  listeners.get('balances')({ docs: [{ id: 'Nacho', data: () => ({ points: 20 }) }] });
  listeners.get('balances')({ docs: [{ id: 'Nacho', data: () => ({ points: 21 }) }] });
  assert.equal(frames.size, 0);
  assert.equal(timeouts.size, 1);
  assert.equal(renders, 0);
  timeouts.values().next().value();
  timeouts.clear();
  assert.equal(renders, 1);
  unmount();
});
