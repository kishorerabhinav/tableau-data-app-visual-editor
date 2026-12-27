/** The editor's own stylesheet. Only the rule being edited is rewritten; everything else is left byte-for-byte. */
export const HEADER = '/* Managed by Data App Visual Editor. Rules here override the app\'s own styles. */\n';

export const STYLE_PROPS = ['color', 'font-size', 'font-weight', 'text-align', 'background-color', 'width', 'height', 'padding', 'margin', 'gap', 'border-width', 'border-style', 'border-color', 'border-radius', 'flex-direction', 'align-items', 'justify-content', 'grid-template-columns', '--chart-color'] as const;
export type StyleProp = (typeof STYLE_PROPS)[number];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function isSafeValue(v: string): boolean {
  return v.length < 120 && !/[;{}<>\\\n!]|url\s*\(|@|\/\*/i.test(v);
}
export function isSafeSelector(s: string): boolean {
  return s.length > 0 && s.length < 300 && !/[{}<;\n]|\/\*/.test(s);
}

const ruleRe = (selector: string) => new RegExp(`(^|\\n)${escapeRe(selector)} \\{\\n((?:  [\\w-]+: [^;\\n]* !important;\\n)*)\\}\\n`);

export function readRule(css: string, selector: string): Record<string, string> {
  const body = ruleRe(selector).exec(css)?.[2] ?? '';
  return Object.fromEntries([...body.matchAll(/ {2}([\w-]+): (.*) !important;/g)].map((m) => [m[1], m[2]]));
}

/** An empty value removes the declaration. */
export function setDeclaration(css: string, selector: string, prop: StyleProp, value: string): string {
  if (!STYLE_PROPS.includes(prop) || !isSafeSelector(selector) || !isSafeValue(value)) throw new Error(`Rejected unsafe style: ${prop}: ${value}`);
  const rule = readRule(css, selector);
  if (value) rule[prop] = value;
  else delete rule[prop];
  const body = Object.entries(rule).map(([p, v]) => `  ${p}: ${v} !important;\n`).join('');
  const block = body ? `${selector} {\n${body}}\n` : '';
  const re = ruleRe(selector);
  if (re.test(css)) return css.replace(re, (_all, lead: string) => lead + block);
  if (!block) return css;
  const base = css || HEADER;
  return base + (base.endsWith('\n') ? '' : '\n') + block;
}
