export interface DiffLine { type: ' ' | '+' | '-' | '@'; text: string }

/** Line diff (LCS) with a few lines of context. */
export function diffLines(a: string, b: string, context = 2): DiffLine[] {
  if (a === b) return [];
  const x = a ? a.split('\n') : [];
  const y = b ? b.split('\n') : [];
  let s = 0;
  while (s < x.length && s < y.length && x[s] === y[s]) s++;
  let e = 0;
  while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
  const mx = x.slice(s, x.length - e);
  const my = y.slice(s, y.length - e);
  const all: DiffLine[] = x.slice(0, s).map((text) => ({ type: ' ', text }));
  if (mx.length * my.length > 4_000_000) {
    all.push(...mx.map((text): DiffLine => ({ type: '-', text })), ...my.map((text): DiffLine => ({ type: '+', text })));
  } else {
    const t = Array.from({ length: mx.length + 1 }, () => new Uint32Array(my.length + 1));
    for (let i = mx.length - 1; i >= 0; i--) for (let j = my.length - 1; j >= 0; j--) t[i][j] = mx[i] === my[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < mx.length || j < my.length) {
      if (i < mx.length && j < my.length && mx[i] === my[j]) { all.push({ type: ' ', text: mx[i++] }); j++; }
      else if (i < mx.length && (j === my.length || t[i + 1][j] >= t[i][j + 1])) all.push({ type: '-', text: mx[i++] });
      else all.push({ type: '+', text: my[j++] });
    }
  }
  all.push(...x.slice(x.length - e).map((text): DiffLine => ({ type: ' ', text })));
  const keep = all.map((_, i) => all.slice(Math.max(0, i - context), i + context + 1).some((l) => l.type !== ' '));
  const out: DiffLine[] = [];
  all.forEach((line, i) => {
    if (keep[i]) out.push(line);
    else if (i === 0 || keep[i - 1]) out.push({ type: '@', text: '⋯' });
  });
  return out;
}
