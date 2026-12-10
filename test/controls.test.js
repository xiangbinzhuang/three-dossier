import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountControlIcons, mountInterfaceToggle, mountPlayback } from '../src/app/controls.js';

class Element {
  constructor(document, tag) {
    this.ownerDocument = document;
    this.tag = tag;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  click() { this.listeners.click(); }
  get nextSibling() {
    const siblings = this.parentNode.children;
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  append(...nodes) { nodes.forEach((node) => this.appendChild(node)); }
  appendChild(node) { this.insertBefore(node, null); }
  prepend(node) { this.insertBefore(node, this.children[0] ?? null); }
  after(node) { this.parentNode.insertBefore(node, this.nextSibling); }
  insertBefore(node, reference) {
    if (node.parentNode) {
      const old = node.parentNode.children;
      old.splice(old.indexOf(node), 1);
    }
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    assert.notEqual(index, -1);
    this.children.splice(index, 0, node);
    node.parentNode = this;
  }
  closest(selector) {
    let node = this;
    while (node && `#${node.id}` !== selector) node = node.parentNode;
    return node ?? null;
  }
  querySelector() {
    return this.children.find((child) => child.tag === 'svg' && child.attributes.class === 'ic') ?? null;
  }
}

function documentFixture() {
  const document = {
    createElement: (tag) => new Element(document, tag),
    createElementNS: (_namespace, tag) => new Element(document, tag),
  };
  return document;
}

test('shared restart seeks without changing state across responsive moves', () => {
  const document = documentFixture();
  const desktop = document.createElement('div');
  const mobile = document.createElement('div');
  const transport = document.createElement('div');
  transport.id = 'transport';
  const play = document.createElement('button');
  const time = document.createElement('span');
  const after = document.createElement('div');
  transport.append(play, time);
  desktop.append(transport, after);
  const state = { time: 8, playing: false, angle: 130, comparing: true };
  const playback = mountPlayback({ play, mobileHost: mobile, seek: (time) => { state.time = time; } });
  const restart = transport.children[1];

  restart.click();
  assert.deepEqual(state, { time: 0, playing: false, angle: 130, comparing: true });
  state.time = 6;
  state.playing = true;
  playback.resize({ m: true });
  assert.equal(transport.parentNode, mobile);
  restart.click();
  assert.deepEqual(state, { time: 0, playing: true, angle: 130, comparing: true });
  playback.resize({ m: false });
  assert.deepEqual(desktop.children, [transport, after]);
  assert.deepEqual(transport.children, [play, restart, time]);
});

test('legacy templates without a mobile host keep their transport in place', () => {
  const document = documentFixture();
  const desktop = document.createElement('div');
  const transport = document.createElement('div');
  transport.id = 'transport';
  const play = document.createElement('button');
  transport.appendChild(play);
  desktop.appendChild(transport);
  const playback = mountPlayback({ play, mobileHost: null, seek: () => {} });
  playback.resize({ m: true });
  assert.equal(transport.parentNode, desktop);
});

test('legacy templates without a transport wrapper still receive restart', () => {
  const document = documentFixture();
  const host = document.createElement('div');
  const play = document.createElement('button');
  host.appendChild(play);
  let time = 3;
  const playback = mountPlayback({ play, mobileHost: null, seek: (value) => { time = value; } });
  host.children[1].click();
  playback.resize({ m: true });
  assert.equal(time, 0);
  assert.equal(play.parentNode, host);
});

test('shared icons do not duplicate existing icons and reject unknown names', () => {
  const document = documentFixture();
  const button = document.createElement('button');
  button.dataset = { icon: 'hero' };
  const root = { querySelectorAll: () => [button] };
  mountControlIcons(root);
  mountControlIcons(root);
  assert.equal(button.children.length, 1);
  assert.equal(button.children[0].attributes['aria-hidden'], 'true');
  button.dataset.icon = 'toString';
  assert.throws(() => mountControlIcons(root), /Unknown control icon/);
});

test('interface toggle hides and restores the UI without disturbing other state', () => {
  const document = documentFixture();
  document.body = document.createElement('body');
  const classes = new Set(['m']);
  document.body.classList = {
    contains: (name) => classes.has(name),
    toggle: (name, force) => force ? classes.add(name) : classes.delete(name),
  };
  const button = mountInterfaceToggle(document);

  assert.equal(button.attributes['aria-label'], '隐藏界面');
  assert.equal(button.children[1].textContent, 'HIDE UI');
  button.click();
  assert.ok(classes.has('ui-hidden'));
  assert.ok(classes.has('m'));
  assert.equal(button.attributes['aria-label'], '显示界面');
  assert.equal(button.children[1].textContent, 'SHOW UI');
  button.click();
  assert.deepEqual([...classes], ['m']);
  assert.equal(button.attributes['aria-label'], '隐藏界面');
});

test('built-in templates connect common controls to the shared module', () => {
  const templates = [
    '../src/app/index.html',
    '../src/products/mobius-band/index.html',
    '../src/products/klein/index.html',
    '../src/products/boy-surface/index.html',
    '../src/products/double-pendulum/index.html',
    '../src/products/refraction/index.html',
    '../src/products/newton-cradle/index.html',
    '../src/products/foucault-pendulum/index.html',
    '../src/products/gyroscope/index.html',
    '../src/products/torus-knot/index.html',
    '../src/products/chladni/index.html',
    '../src/products/electric-circuit/index.html',
    '../src/products/wave-interference/index.html',
  ];
  for (const template of templates) {
    const html = readFileSync(new URL(template, import.meta.url), 'utf8');
    assert.match(html, /<body\b[^>]*data-env="dark"/, template);
    const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)]
      .map(([, attributes, contents]) => ({ attributes, contents }));
    for (const attribute of [
      'data-view="hero"', 'data-view="front"', 'data-view="side"', 'data-view="top"',
      'data-mode="shaded"', 'data-mode="clay"', 'data-mode="xray"', 'id="btn-callouts"',
    ]) {
      const button = buttons.find(({ attributes }) => attributes.includes(attribute));
      assert.match(button?.attributes ?? '', /data-icon="[^"]+"/, `${template}: ${attribute}`);
    }
    for (const [environment, label, iconName] of [['paper', 'LIGHT', 'light'], ['dark', 'DARK', 'dark']]) {
      const button = buttons.find(({ attributes }) => attributes.includes(`data-env="${environment}"`));
      assert.match(button?.attributes ?? '', new RegExp(`data-icon="${iconName}"`), template);
      assert.match(button?.contents ?? '', new RegExp(`>${label}</span>`), template);
      assert.equal(/\bclass="[^"]*\bon\b/.test(button?.attributes ?? ''), environment === 'dark', template);
    }
    assert.match(html, /data-transport-host/, template);
    const document = documentFixture();
    const icons = buttons.flatMap(({ attributes }) => {
      const match = attributes.match(/data-icon="([^"]+)"/);
      if (!match) return [];
      const button = document.createElement('button');
      button.dataset = { icon: match[1] };
      return [button];
    });
    mountControlIcons({ querySelectorAll: () => icons });
    assert.ok(icons.every((button) => button.children.length === 1), template);
  }
});
