import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../scripts/features/shared/responsive-nav.js", import.meta.url), "utf8")
  .replace("export const initResponsiveNav", "const initResponsiveNav");

const createNav = ({ navSelector = ".services-nav", reduced = false } = {}) => {
  const element = () => {
    const classes = new Set();
    const attributes = new Map();
    const listeners = new Map();
    return {
      classList: {
        contains: name => classes.has(name),
        add: name => classes.add(name),
        toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      },
      setAttribute: (name, value) => attributes.set(name, value),
      getAttribute: name => attributes.get(name),
      addEventListener(type, callback) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(callback);
      },
      emit(type, event = {}) { listeners.get(type)?.forEach(callback => callback(event)); },
      style: { setProperty() {} },
      offsetHeight: 68,
      appendChild() {},
      before() {},
      focus() {},
      contains: () => false,
    };
  };
  const nav = element();
  const toggle = element();
  const links = element();
  const compact = Object.assign(element(), { matches: true });
  const reducedMotion = Object.assign(element(), { matches: reduced });
  const window = element();
  const created = [];
  let top = 0;
  let frame;
  nav.querySelector = () => toggle;
  toggle.setAttribute("aria-controls", "menu");
  toggle.setAttribute("aria-expanded", "false");
  window.matchMedia = query => query.includes("max-width") ? compact : reducedMotion;
  window.requestAnimationFrame = callback => { frame = callback; return 1; };
  const document = Object.assign(element(), {
    querySelector: selector => selector === navSelector ? nav : { getBoundingClientRect: () => ({ top }) },
    getElementById: () => links,
    createElement() { const node = element(); created.push(node); return node; },
    documentElement: element(),
    body: element(),
  });
  vm.runInNewContext(`${source}\ninitResponsiveNav({ navSelector: ${JSON.stringify(navSelector)}, transitionSelector: ".section" });`, {
    window, document, ResizeObserver: class { observe() {} },
  });
  return {
    nav, toggle, circle: created[0], reducedMotion, compact,
    click: () => toggle.emit("click"),
    scrollToLandmark(nextTop) { top = nextTop; window.emit("scroll"); this.flush(); },
    flush() { const callback = frame; frame = undefined; callback?.(); },
  };
};

for (const navSelector of [".home-nav", ".services-nav"]) {
  test(`${navSelector} retains the sticky bar until the mobile circle finishes`, () => {
    const menu = createNav({ navSelector });
    assert.equal(menu.nav.classList.contains("is-sticky"), true);
    menu.click();
    // Opening the menu must survive layout changes caused by scroll locking.
    menu.scrollToLandmark(500);
    assert.equal(menu.nav.classList.contains("is-sticky"), true);
    assert.equal(menu.nav.classList.contains("is-menu-revealed"), false);
    menu.circle.emit("transitionend", { target: menu.circle, propertyName: "opacity" });
    menu.circle.emit("transitionend", { target: {}, propertyName: "transform" });
    assert.equal(menu.nav.classList.contains("is-menu-revealed"), false);
    menu.circle.emit("transitionend", { target: menu.circle, propertyName: "transform" });
    assert.equal(menu.nav.classList.contains("is-menu-revealed"), true);
    menu.click();
    menu.flush();
    assert.equal(menu.nav.classList.contains("is-menu-revealed"), false);
    assert.equal(menu.nav.classList.contains("is-sticky"), false);
  });
}

test("closing early ignores the closing transition and resets the next opening", () => {
  const menu = createNav();
  menu.click();
  menu.click();
  menu.circle.emit("transitionend", { target: menu.circle, propertyName: "transform" });
  assert.equal(menu.nav.classList.contains("is-menu-revealed"), false);
  menu.click();
  assert.equal(menu.nav.classList.contains("is-menu-revealed"), false);
  assert.equal(menu.toggle.getAttribute("aria-expanded"), "true");
});

test("reduced motion completes the reveal without waiting for a transition", () => {
  const menu = createNav({ reduced: true });
  menu.click();
  assert.equal(menu.nav.classList.contains("is-menu-revealed"), true);
  menu.click();
  assert.equal(menu.nav.classList.contains("is-menu-revealed"), false);
});

test("enabling reduced motion during expansion completes the reveal", () => {
  const menu = createNav();
  menu.click();
  menu.reducedMotion.matches = true;
  menu.reducedMotion.emit("change");
  assert.equal(menu.nav.classList.contains("is-menu-revealed"), true);
});

test("leaving the mobile breakpoint clears the reveal and resumes scroll tracking", () => {
  const menu = createNav();
  menu.click();
  menu.circle.emit("transitionend", { target: menu.circle, propertyName: "transform" });
  menu.compact.matches = false;
  menu.compact.emit("change");
  menu.scrollToLandmark(500);
  assert.equal(menu.nav.classList.contains("is-menu-open"), false);
  assert.equal(menu.nav.classList.contains("is-menu-revealed"), false);
  assert.equal(menu.nav.classList.contains("is-sticky"), false);
});
