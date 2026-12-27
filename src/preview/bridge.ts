import type { FromFrame, Slot, ToFrame, TreeNode } from './protocol.ts';

/**
 * Runs inside the sandboxed preview: reports the rendered tree, draws selection
 * outlines and drop indicators. Stringified into the frame, so it must be self-contained.
 */
export function installBridge(styleProps: readonly string[], scrollY: number): void {
  const post = (m: FromFrame) => parent.postMessage(m, '*');
  let edit = true;
  let selected: string | null = null;
  let drag: { el: Element; srcId: string; x: number; y: number; active: boolean; slots: Slot[]; hit: Slot | null } | null = null;
  let suppressClick = false;

  const box = (color: string, fill: string) => {
    const d = document.createElement('div');
    d.setAttribute('data-ve-overlay', '');
    d.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;display:none;box-sizing:border-box;border:2px solid ${color};background:${fill}`;
    document.documentElement.appendChild(d);
    return d;
  };
  const outline = box('#2563eb', 'transparent');
  const hover = box('#93b4f8', 'transparent');
  const dropLine = box('#f43f5e', '#f43f5e');
  const place = (d: HTMLElement, r: { left: number; top: number; width: number; height: number } | null) => {
    d.style.display = r ? 'block' : 'none';
    if (r) Object.assign(d.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };

  const skip = (e: Element) => ['SCRIPT', 'STYLE', 'LINK', 'META', 'TEMPLATE'].includes(e.tagName) || e.hasAttribute('data-ve-overlay');
  const kids = (e: Element) => (e.tagName.toLowerCase() === 'svg' ? [] : [...e.children].filter((c) => !skip(c)));
  const keyOf = (e: Element): string => {
    const src = e.getAttribute('data-ve-src');
    if (src) return src;
    const up = e.parentElement;
    return up && e !== document.body ? `${keyOf(up)}/${[...up.children].indexOf(e)}` : 'body';
  };
  const byKey = (key: string): Element | null => {
    const [head, ...path] = key.split('/');
    let e: Element | null | undefined = head === 'body' ? document.body : document.querySelector(`[data-ve-src="${head}"]`);
    for (const i of path) e = e?.children[Number(i)];
    return e ?? null;
  };

  const classes = (e: Element) => [...e.classList].filter((c) => /^[A-Za-z_][\w-]*$/.test(c)).map((c) => `.${c}`).join('');
  const idSelector = (e: Element) => (/^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll(`#${e.id}`).length === 1 ? `#${e.id}` : null);
  const selectorFor = (e: Element): string => {
    const own = idSelector(e);
    if (own) return own;
    const tail = e.tagName.toLowerCase() + classes(e);
    const path: string[] = [];
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const id = idSelector(p);
      if (id) return classes(e) ? `${id} ${tail}` : [id, ...path, tail].join(' > ');
      path.unshift(p.tagName.toLowerCase());
    }
    return tail;
  };

  let count = 0;
  const describe = (e: Element): TreeNode => {
    const tag = e.tagName.toLowerCase();
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    const selector = selectorFor(e);
    const heading = e.querySelector(':scope > h1, :scope > h2, :scope > h3')?.textContent?.trim();
    return {
      key: keyOf(e), srcId: e.getAttribute('data-ve-src'), tag, domId: e.id, component: e.getAttribute('data-component') ?? undefined,
      label: (heading || own || (e.id ? `#${e.id}` : classes(e)) || tag).slice(0, 40),
      text: own.slice(0, 2000), selector, matches: document.querySelectorAll(selector).length,
      children: kids(e).filter(() => ++count < 1500).map(describe),
    };
  };

  const reveal = () => {
    const e = selected && edit ? byKey(selected) : null;
    place(outline, e ? e.getBoundingClientRect() : null);
  };
  const sendSelected = () => {
    const e = selected ? byKey(selected) : null;
    if (!e || !selected) return;
    const cs = getComputedStyle(e);
    post({ type: 'selected', key: selected, styles: Object.fromEntries(styleProps.map((p) => [p, cs.getPropertyValue(p).trim()])) });
  };
  let timer = 0;
  const sendTree = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => { count = 0; post({ type: 'tree', tree: describe(document.body) }); reveal(); sendSelected(); }, 30);
  };

  const pick = (t: EventTarget | null): Element | null => {
    if (!(t instanceof Element)) return null;
    const svg = t.closest('svg');
    const e = svg ?? t;
    return e === document.documentElement ? document.body : e;
  };

  const horizontal = (p: Element) => {
    const c = kids(p);
    if (c.length > 1) return Math.abs(c[0].getBoundingClientRect().top - c[1].getBoundingClientRect().top) < 4;
    const cs = getComputedStyle(p);
    return cs.display.includes('flex') && cs.flexDirection.startsWith('row');
  };
  const slotLine = (s: Slot) => {
    const p = byKey(s.parentId);
    if (!p) return null;
    const before = s.beforeId ? byKey(s.beforeId) : null;
    const ref = before ?? kids(p).filter((c) => c.hasAttribute('data-ve-src')).pop() ?? null;
    const r = (ref ?? p).getBoundingClientRect();
    if (horizontal(p)) return { left: (before || !ref ? r.left : r.right) - 2, top: r.top, width: 4, height: r.height };
    return { left: r.left, top: (before || !ref ? r.top : r.bottom) - 2, width: r.width, height: 4 };
  };
  const depth = (e: Element | null) => { let d = 0; for (; e; e = e.parentElement) d++; return d; };
  const nearest = (x: number, y: number) => {
    let best: { slot: Slot; line: NonNullable<ReturnType<typeof slotLine>>; depth: number; dist: number } | null = null;
    for (const slot of drag!.slots) {
      const p = byKey(slot.parentId);
      const line = slotLine(slot);
      if (!p || !line) continue;
      const r = p.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const dist = Math.hypot(Math.max(line.left - x, 0, x - line.left - line.width), Math.max(line.top - y, 0, y - line.top - line.height));
      const d = depth(p);
      if (!best || d > best.depth || (d === best.depth && dist < best.dist)) best = { slot, line, depth: d, dist };
    }
    return best;
  };

  addEventListener('pointerdown', (ev) => {
    if (!edit || ev.button !== 0) return;
    let e = pick(ev.target);
    while (e && !e.hasAttribute('data-ve-src')) e = e.parentElement;
    if (e && e !== document.body) drag = { el: e, srcId: e.getAttribute('data-ve-src')!, x: ev.clientX, y: ev.clientY, active: false, slots: [], hit: null };
  }, true);
  addEventListener('pointermove', (ev) => {
    if (!edit) return;
    if (drag && !drag.active && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 6) {
      drag.active = true;
      post({ type: 'dragstart', srcId: drag.srcId });
    }
    if (drag?.active) {
      place(hover, drag.el.getBoundingClientRect());
      const n = nearest(ev.clientX, ev.clientY);
      drag.hit = n?.slot ?? null;
      place(dropLine, n?.line ?? null);
      return;
    }
    const e = pick(ev.target);
    place(hover, e && e !== document.body ? e.getBoundingClientRect() : null);
  }, true);
  const endDrag = () => { drag = null; place(dropLine, null); place(hover, null); };
  addEventListener('pointerup', () => {
    if (drag?.active) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      if (drag.hit) post({ type: 'drop', srcId: drag.srcId, slot: drag.hit });
    }
    endDrag();
  }, true);
  addEventListener('pointercancel', endDrag, true);
  for (const type of ['click', 'mousedown', 'submit', 'dragstart'] as const) {
    addEventListener(type, (ev) => {
      if (!edit) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (type !== 'click' || suppressClick) return;
      const e = pick(ev.target);
      if (e) post({ type: 'select', key: keyOf(e) });
    }, true);
  }
  // In-page links would navigate the srcdoc frame away from the preview.
  addEventListener('click', (ev) => { if ((ev.target as Element).closest?.('a')) ev.preventDefault(); });
  addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ['z', 'y'].includes(ev.key.toLowerCase())) { ev.preventDefault(); post({ type: 'key', key: ev.key.toLowerCase(), shift: ev.shiftKey }); }
  });
  addEventListener('scroll', () => { reveal(); place(hover, null); post({ type: 'scroll', y: window.scrollY }); }, true);
  addEventListener('resize', reveal);

  addEventListener('message', (ev: MessageEvent<ToFrame>) => {
    if (ev.source !== parent) return;
    const m = ev.data;
    if (m.type === 'select') { selected = m.key; reveal(); sendSelected(); }
    else if (m.type === 'mode') { edit = m.edit; document.body.style.userSelect = edit ? 'none' : ''; place(hover, null); reveal(); }
    else if (m.type === 'slots' && drag && drag.srcId === m.srcId) drag.slots = m.slots;
  });

  new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Element).closest?.('[data-ve-overlay]') && r.target !== document.documentElement)) sendTree();
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'id', 'hidden'] });
  const start = () => { window.scrollTo(0, scrollY); sendTree(); };
  if (document.readyState === 'complete') start();
  else addEventListener('load', start);
}
