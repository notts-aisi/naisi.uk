/**
 * A PAGE DRAWN AND PRESSED WITH NO BROWSER: enough of React to draw a tree of
 * function components, keep their state between drawings, run their effects,
 * and hand a suite the drawn elements, so it can type into a box, tick a box
 * and press a button by calling the handlers the page itself attached.
 *
 * Every export of React is React's own except the hooks, which live here:
 * state, reducers, refs, callbacks, memos, effects (layout and insertion
 * effects run as effects), ids, context (`useContext` and `use` of a
 * context), external stores (the client's snapshot), transitions and
 * deferred values. A component's state is kept by its place in the tree, by
 * key where it has one, as React keeps it. Effects run after each drawing
 * when what they depend on changes, and their clean-ups run when they change
 * or the component leaves the tree. Nothing here is a DOM: what is drawn is
 * the elements, each host element with its props and its children.
 *
 * `stubSource(handle)` is the module a loader is given for "react";
 * `makeHandRenderer(handle)` draws with it. Load the components to be drawn
 * through that loader, so their hooks are these.
 */
import * as ReactModule from "react";

const REACT = ReactModule.default ?? ReactModule;
const OWN = [
  "useState",
  "useReducer",
  "useRef",
  "useCallback",
  "useMemo",
  "useEffect",
  "useLayoutEffect",
  "useInsertionEffect",
  "useId",
  "useContext",
  "useSyncExternalStore",
  "useTransition",
  "useDeferredValue",
  "useImperativeHandle",
  "useDebugValue",
  "use",
];

/** The module text a loader hands out for "react": React's own exports, these hooks in place of its. */
export function stubSource(handle) {
  const names = Object.keys(REACT).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default" && !OWN.includes(name));
  globalThis[`${handle}React`] = REACT;
  return [
    `const R = globalThis[${JSON.stringify(`${handle}React`)}];`,
    `const H = () => globalThis[${JSON.stringify(handle)}];`,
    "export default R;",
    `export const { ${names.join(", ")} } = R;`,
    ...OWN.map((name) => `export function ${name}(...args) { return H().${name}(...args); }`),
  ].join("\n");
}

const FRAGMENT = Symbol.for("react.fragment");
const CONTEXT = Symbol.for("react.context");
const CONSUMER = Symbol.for("react.consumer");
const MEMO = Symbol.for("react.memo");
const FORWARD_REF = Symbol.for("react.forward_ref");

const depsChanged = (was, now) => !was || !now || was.length !== now.length || now.some((dep, at) => !Object.is(dep, was[at]));

export function makeHandRenderer(handle) {
  /** Each component's hooks, by its place in the tree. */
  const instances = new Map();
  let current = null;
  let seen = new Set();
  let dirty = false;
  const pendingEffects = [];
  const contexts = new Map();

  const slot = (make) => {
    const at = current.at++;
    if (!(at in current.slots)) current.slots[at] = make();
    return current.slots[at];
  };
  const readContext = (context) => {
    const stack = contexts.get(context);
    return stack && stack.length > 0 ? stack[stack.length - 1] : context._currentValue;
  };

  const hooks = {
    useState(init) {
      const state = slot(() => ({ value: typeof init === "function" ? init() : init }));
      if (!state.set) {
        state.set = (next) => {
          const value = typeof next === "function" ? next(state.value) : next;
          if (!Object.is(value, state.value)) {
            state.value = value;
            dirty = true;
          }
        };
      }
      return [state.value, state.set];
    },
    useReducer(reducer, initial, init) {
      const state = slot(() => ({ value: init ? init(initial) : initial }));
      if (!state.dispatch) {
        state.dispatch = (action) => {
          const value = reducer(state.value, action);
          if (!Object.is(value, state.value)) {
            state.value = value;
            dirty = true;
          }
        };
      }
      return [state.value, state.dispatch];
    },
    useRef(init) {
      return slot(() => ({ current: init }));
    },
    useCallback(fn, deps) {
      const memo = slot(() => ({ deps: null, value: null }));
      if (depsChanged(memo.deps, deps)) Object.assign(memo, { deps, value: fn });
      return memo.value;
    },
    useMemo(make, deps) {
      const memo = slot(() => ({ deps: null, value: null }));
      if (depsChanged(memo.deps, deps)) Object.assign(memo, { deps, value: make() });
      return memo.value;
    },
    useEffect(effect, deps) {
      const state = slot(() => ({ deps: null, cleanup: null }));
      if (deps === undefined || depsChanged(state.deps, deps)) {
        state.deps = deps;
        pendingEffects.push(() => {
          if (typeof state.cleanup === "function") state.cleanup();
          state.cleanup = effect() ?? null;
        });
      }
    },
    useLayoutEffect(effect, deps) {
      hooks.useEffect(effect, deps);
    },
    useInsertionEffect(effect, deps) {
      hooks.useEffect(effect, deps);
    },
    useId() {
      const key = current.key;
      return slot(() => `:hand-${key.replace(/[^a-zA-Z0-9]/g, "")}-${current.at}:`);
    },
    useContext(context) {
      current.at++;
      return readContext(context);
    },
    use(usable) {
      if (usable && usable.$$typeof === CONTEXT) return hooks.useContext(usable);
      throw new Error("the hand renderer reads a context with use(), and nothing else");
    },
    useSyncExternalStore(_subscribe, getSnapshot) {
      current.at++;
      return getSnapshot();
    },
    useTransition() {
      current.at++;
      return [false, (fn) => fn()];
    },
    useDeferredValue(value) {
      current.at++;
      return value;
    },
    useImperativeHandle() {
      current.at++;
    },
    useDebugValue() {},
  };
  globalThis[handle] = hooks;

  /** One element and everything under it, drawn: host elements with their props and drawn children. */
  function draw(node, key) {
    if (node === null || node === undefined || typeof node === "boolean") return [];
    if (typeof node === "string" || typeof node === "number") return [String(node)];
    if (Array.isArray(node)) return node.flatMap((child, index) => draw(child, `${key}.${child?.key ?? index}`));
    if (typeof node !== "object" || !("type" in node)) return [];
    const { type, props } = node;
    const here = `${key}/${node.key ?? ""}`;
    if (type === FRAGMENT) return draw(props.children, here);
    if (typeof type === "string") {
      return [{ type, props, children: draw(props.children, here) }];
    }
    if (type && type.$$typeof === CONTEXT) {
      const stack = contexts.get(type) ?? [];
      contexts.set(type, stack);
      stack.push(props.value);
      try {
        return draw(props.children, here);
      } finally {
        stack.pop();
      }
    }
    if (type && type.$$typeof === CONSUMER) return draw(props.children(readContext(type._context)), here);
    if (type && type.$$typeof === MEMO) return draw({ ...node, type: type.type }, key);
    if (type && type.$$typeof === FORWARD_REF) return drawComponent((p) => type.render(p, null), props, `${here}:${type.render.name}`);
    if (typeof type === "function") return drawComponent(type, props, `${here}:${type.name}`);
    throw new Error(`the hand renderer cannot draw ${String(type?.$$typeof ?? type)}`);
  }

  function drawComponent(fn, props, key) {
    const instance = instances.get(key) ?? { key, slots: [], at: 0 };
    instances.set(key, instance);
    seen.add(key);
    const was = current;
    current = instance;
    instance.at = 0;
    let out;
    try {
      out = fn(props);
    } finally {
      current = was;
    }
    return draw(out, key);
  }

  let root = null;
  let tree = [];

  function pass() {
    seen = new Set();
    dirty = false;
    tree = draw(root, "root");
    // A component that left the tree: its effects are cleaned up and its state forgotten.
    for (const [key, instance] of instances) {
      if (seen.has(key)) continue;
      for (const state of instance.slots) if (state && typeof state.cleanup === "function") state.cleanup();
      instances.delete(key);
    }
    for (const effect of pendingEffects.splice(0)) effect();
  }

  /** Draw again until nothing changes, letting what the page asked for answer in between. */
  async function settle() {
    for (let round = 0; round < 50; round += 1) {
      pass();
      for (let tick = 0; tick < 20; tick += 1) await new Promise((resolve) => setImmediate(resolve));
      if (!dirty) return;
    }
    throw new Error("the page kept changing: fifty drawings and it had not settled");
  }

  return {
    hooks,
    /** Draw `element` from nothing, and let it settle. */
    async mount(element) {
      root = element;
      instances.clear();
      await settle();
    },
    settle,
    /** Every host element drawn, depth first. */
    elements() {
      const out = [];
      const walk = (nodes) => {
        for (const node of nodes) {
          if (typeof node === "string") continue;
          out.push(node);
          walk(node.children);
        }
      };
      walk(tree);
      return out;
    },
    /** The words drawn, markup gone and space folded. */
    text() {
      const words = [];
      const walk = (nodes) => {
        for (const node of nodes) {
          if (typeof node === "string") words.push(node);
          else {
            if (node.type === "textarea" || node.type === "input") words.push(String(node.props.value ?? ""));
            walk(node.children);
          }
        }
      };
      walk(tree);
      return words.join(" ").replace(/\s+/g, " ").trim();
    },
  };
}
