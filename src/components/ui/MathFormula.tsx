import React from 'react';

const GREEK: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  Delta: 'Δ',
  epsilon: 'ε',
  eta: 'η',
  theta: 'θ',
  Theta: 'Θ',
  lambda: 'λ',
  Lambda: 'Λ',
  mu: 'μ',
  nu: 'ν',
  pi: 'π',
  Pi: 'Π',
  rho: 'ρ',
  sigma: 'σ',
  Sigma: 'Σ',
  tau: 'τ',
  phi: 'φ',
  Phi: 'Φ',
  omega: 'ω',
  Omega: 'Ω',
};

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
};

const SUB_CLS = 'text-[0.72em] leading-none align-baseline relative top-[0.22em] font-normal not-italic';
const SUP_CLS = 'text-[0.72em] leading-none align-baseline relative -top-[0.42em] font-medium not-italic';

const greek = (s: string): string => GREEK[s] ?? s;

/** Display-only unit label. Never use the result as a unit identifier. */
export function formatUnitLabel(unit: string): string {
  if (unit === 'deg') return '°';
  return unit
    .replace(/degC/g, '°C')
    .replace(/degF/g, '°F')
    .replace(/kOhm/g, 'kΩ')
    .replace(/\bOhm\b/g, 'Ω')
    .replace(/\bum\b/g, 'μm')
    .replace(/\^(-?\d+)/g, (_m, n: string) => [...n].map((c) => SUPERSCRIPT[c] ?? c).join(''))
    .replace(/\*/g, '·');
}

function renderSym(name: string): React.ReactNode {
  let n = name;
  let prime = false;
  if (n.endsWith("'")) {
    prime = true;
    n = n.slice(0, -1);
  }
  const parts = n.split('_');
  const base = parts[0];
  const sub = parts.slice(1).join('_');
  let core: React.ReactNode;
  if ((base === 'Delta' || base === 'delta') && sub && sub !== 'dot' && sub.length <= 2) {
    core = (
      <>
        {greek(base)}
        <span className="italic">{sub}</span>
      </>
    );
  } else {
    const b = greek(base);
    const italic = [...b].length === 1 && /[A-Za-zα-ωΑ-Ω]/.test(b);
    const baseNode = <span className={italic ? 'italic' : undefined}>{b}</span>;
    if (sub === 'dot') {
      core = (
        <span className="relative inline-block">
          {baseNode}
          <span
            aria-hidden="true"
            className="absolute -top-[0.42em] left-1/2 -translate-x-1/2 text-[0.75em] leading-none"
          >
            ·
          </span>
        </span>
      );
    } else if (sub) {
      core = (
        <>
          {baseNode}
          <sub className={SUB_CLS}>{greek(sub)}</sub>
        </>
      );
    } else {
      core = baseNode;
    }
  }
  return (
    <span className="whitespace-nowrap">
      {core}
      {prime ? '′' : ''}
    </span>
  );
}

export function MathSymbol({ symbol, className }: { symbol: string; className?: string }) {
  return <span className={className}>{renderSym(symbol)}</span>;
}

export function SciValue({ value }: { value: number | string }) {
  const m = /^([+-]?\d+(?:\.\d+)?)[eE]([+-]?\d+)$/.exec(String(value));
  if (!m) return <>{value}</>;
  const exp = m[2].replace(/^\+/, '').replace(/^-/, '−');
  return (
    <>
      {m[1]} × 10<sup className={SUP_CLS}>{exp}</sup>
    </>
  );
}

/* ------------------------------ Parser ------------------------------ */

type Tok = { k: 'num' | 'id' | 'op' | 'lp' | 'rp' | 'bar' | 'comma' | 'other'; v: string };

type N =
  | { t: 'num'; v: string }
  | { t: 'sym'; v: string }
  | { t: 'bin'; op: string; l: N; r: N }
  | { t: 'neg'; op: string; x: N }
  | { t: 'pow'; b: N; e: N }
  | { t: 'grp'; o: string; c: string; x: N }
  | { t: 'fn'; name: string; x: N }
  | { t: 'abs'; x: N }
  | { t: 'seq'; xs: N[] }
  | { t: 'raw'; v: string }
  | { t: 'empty' };

const FUNCS = new Set(['sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'exp', 'abs']);
const REL = new Set(['=', '<', '>', '<=', '>=', '!=']);

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    const ws = /^\s+/.exec(rest);
    if (ws) {
      i += ws[0].length;
      continue;
    }
    const num = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
    if (num) {
      out.push({ k: 'num', v: num[0] });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*'?/.exec(rest);
    if (id) {
      out.push({ k: 'id', v: id[0] });
      i += id[0].length;
      continue;
    }
    const op2 = /^(\+\/-|<=|>=|!=)/.exec(rest);
    if (op2) {
      out.push({ k: 'op', v: op2[0] });
      i += op2[0].length;
      continue;
    }
    const ch = rest[0];
    if ('=<>+-*/^'.includes(ch)) out.push({ k: 'op', v: ch });
    else if (ch === '(' || ch === '[') out.push({ k: 'lp', v: ch });
    else if (ch === ')' || ch === ']') out.push({ k: 'rp', v: ch });
    else if (ch === '|') out.push({ k: 'bar', v: ch });
    else if (ch === ',') out.push({ k: 'comma', v: ch });
    else out.push({ k: 'other', v: ch });
    i += 1;
  }
  return out;
}

function parse(src: string): N {
  const toks = tokenize(src);
  let pos = 0;
  let absDepth = 0;
  const peek = (): Tok | undefined => toks[pos];
  const isOp = (...ops: string[]) => {
    const t = peek();
    return !!t && t.k === 'op' && ops.includes(t.v);
  };

  const parsePrimary = (): N => {
    const t = peek();
    if (!t) return { t: 'empty' };
    if (t.k === 'num') {
      pos += 1;
      return { t: 'num', v: t.v };
    }
    if (t.k === 'id') {
      pos += 1;
      const nx = peek();
      if (FUNCS.has(t.v) && nx && nx.k === 'lp') {
        return { t: 'fn', name: t.v, x: parsePrimary() };
      }
      return { t: 'sym', v: t.v };
    }
    if (t.k === 'lp') {
      pos += 1;
      const xs: N[] = [];
      for (;;) {
        xs.push(parseRel());
        const p = peek();
        if (!p || p.k === 'rp') break;
        if (p.k === 'comma') xs.push({ t: 'raw', v: ', ' });
        else xs.push({ t: 'raw', v: p.v });
        pos += 1;
      }
      let close = t.v === '(' ? ')' : ']';
      const p = peek();
      if (p && p.k === 'rp') {
        close = p.v;
        pos += 1;
      }
      return { t: 'grp', o: t.v, c: close, x: xs.length === 1 ? xs[0] : { t: 'seq', xs } };
    }
    if (t.k === 'bar') {
      pos += 1;
      absDepth += 1;
      const x = parseAdd();
      absDepth -= 1;
      if (peek()?.k === 'bar') pos += 1;
      return { t: 'abs', x };
    }
    return { t: 'empty' };
  };

  const parsePowOperand = (): N => {
    if (isOp('+', '-')) {
      const op = peek()!.v;
      pos += 1;
      return { t: 'neg', op, x: parsePowOperand() };
    }
    return parsePow();
  };

  function parsePow(): N {
    const b = parsePrimary();
    if (isOp('^')) {
      pos += 1;
      return { t: 'pow', b, e: parsePowOperand() };
    }
    return b;
  }

  const parseUnary = (): N => {
    if (isOp('+', '-')) {
      const op = peek()!.v;
      pos += 1;
      return { t: 'neg', op, x: parseUnary() };
    }
    return parsePow();
  };

  const startsPrimary = () => {
    const t = peek();
    if (!t) return false;
    if (t.k === 'num' || t.k === 'id' || t.k === 'lp') return true;
    return t.k === 'bar' && absDepth === 0;
  };

  function parseMul(): N {
    let l = parseUnary();
    for (;;) {
      if (isOp('*', '/')) {
        const op = peek()!.v;
        pos += 1;
        l = { t: 'bin', op, l, r: parseUnary() };
      } else if (startsPrimary()) {
        l = { t: 'bin', op: 'imp', l, r: parseUnary() };
      } else break;
    }
    return l;
  }

  function parseAdd(): N {
    let l = parseMul();
    while (isOp('+', '-', '+/-')) {
      const op = peek()!.v;
      pos += 1;
      l = { t: 'bin', op, l, r: parseMul() };
    }
    return l;
  }

  function parseRel(): N {
    let l = parseAdd();
    while (peek() && peek()!.k === 'op' && REL.has(peek()!.v)) {
      const op = peek()!.v;
      pos += 1;
      l = { t: 'bin', op, l, r: parseAdd() };
    }
    return l;
  }

  const xs: N[] = [];
  while (pos < toks.length) {
    const before = pos;
    xs.push(parseRel());
    if (pos < toks.length && pos === before) {
      xs.push({ t: 'raw', v: toks[pos].v });
      pos += 1;
    } else if (pos < toks.length) {
      const t = toks[pos];
      if (t.k === 'rp' || t.k === 'comma' || t.k === 'other' || t.k === 'bar') {
        xs.push({ t: 'raw', v: t.v === ',' ? ', ' : t.v });
        pos += 1;
      }
    }
  }
  return xs.length === 1 ? xs[0] : { t: 'seq', xs };
}

/* ------------------------------ Renderer ------------------------------ */

interface Ctx {
  display: boolean;
  inline: boolean;
}

const unwrap = (n: N): N => (n.t === 'grp' ? n.x : n);
const isDiv = (n: N) => n.t === 'bin' && n.op === '/';

const REL_GLYPH: Record<string, string> = { '=': '=', '<': '<', '>': '>', '<=': '≤', '>=': '≥', '!=': '≠' };

function Frac({ num, den, c }: { num: N; den: N; c: Ctx }) {
  return (
    <span className="inline-flex flex-col items-center align-middle mx-1 leading-[1.15] text-[0.92em]">
      <span className="px-1 pb-[1px] border-b border-current w-full text-center">{R(unwrap(num), c)}</span>
      <span className="px-1 pt-[1px] text-center">{R(unwrap(den), c)}</span>
    </span>
  );
}

function R(n: N, c: Ctx): React.ReactNode {
  switch (n.t) {
    case 'empty':
      return null;
    case 'num':
      return n.v;
    case 'raw':
      return n.v === '^' ? null : n.v;
    case 'sym':
      return renderSym(n.v);
    case 'seq':
      return n.xs.map((x, i) => <React.Fragment key={i}>{R(x, c)}</React.Fragment>);
    case 'neg':
      return (
        <>
          {n.op === '-' ? '−' : '+'}
          {R(n.x, c)}
        </>
      );
    case 'abs':
      return <>|{R(n.x, c)}|</>;
    case 'grp':
      if (c.display && !c.inline && isDiv(n.x)) return R(n.x, c);
      return (
        <>
          {n.o}
          {R(n.x, c)}
          {n.c}
        </>
      );
    case 'fn':
      if (n.name === 'sqrt') {
        return (
          <>
            √
            <span className="inline-flex items-center border-t border-current pt-[1px] px-0.5 leading-tight">
              {R(unwrap(n.x), c)}
            </span>
          </>
        );
      }
      return (
        <>
          {n.name}
          {R(n.x, c)}
        </>
      );
    case 'pow': {
      const inl: Ctx = { display: c.display, inline: true };
      return (
        <>
          {R(n.b, inl)}
          {n.e.t === 'empty' ? null : <sup className={SUP_CLS}>{R(unwrap(n.e), inl)}</sup>}
        </>
      );
    }
    case 'bin': {
      if (REL_GLYPH[n.op]) {
        return (
          <>
            {R(n.l, c)}
            <span className="mx-1">{REL_GLYPH[n.op]}</span>
            {R(n.r, c)}
          </>
        );
      }
      if (n.op === '+' || n.op === '-' || n.op === '+/-') {
        const g = n.op === '-' ? '−' : n.op === '+/-' ? '±' : '+';
        return (
          <>
            {R(n.l, c)}
            <span className="mx-1">{g}</span>
            {R(n.r, c)}
          </>
        );
      }
      if (n.op === '*') {
        const g = n.l.t === 'num' && n.r.t === 'num' ? '×' : '·';
        return (
          <>
            {R(n.l, c)}
            <span className="mx-0.5">{g}</span>
            {R(n.r, c)}
          </>
        );
      }
      if (n.op === 'imp') {
        return (
          <>
            {R(n.l, c)}
            <span className="mx-[0.1em]" />
            {R(n.r, c)}
          </>
        );
      }
      // division
      if (c.display && !c.inline) {
        const l = n.l;
        if (l.t === 'bin' && (l.op === '*' || l.op === 'imp') && l.r.t === 'grp') {
          return (
            <>
              {R(l.l, c)}
              <span className="mx-0.5">·</span>
              <Frac num={l.r.x} den={n.r} c={c} />
            </>
          );
        }
        return <Frac num={n.l} den={n.r} c={c} />;
      }
      return (
        <>
          {R(n.l, c)}
          <span className="mx-0.5">/</span>
          {R(n.r, c)}
        </>
      );
    }
  }
}

export function MathFormula({
  expr,
  variant = 'display',
  className,
}: {
  expr: string;
  variant?: 'display' | 'inline';
  className?: string;
}) {
  const node = React.useMemo(() => {
    try {
      return parse(expr);
    } catch {
      return { t: 'raw', v: expr } as N;
    }
  }, [expr]);
  return (
    <span className={`${className ?? ''} inline-block max-w-full`.trim()}>
      {R(node, { display: variant === 'display', inline: variant === 'inline' })}
    </span>
  );
}

/* ------------------------------ Prose ------------------------------ */

const RICH_RE =
  /(sqrt\(([^()]*)\))|([A-Za-z0-9_.)\]]+)\^(-?\d+(?:\.\d+)?)|(\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+'?)|(<=|>=|\+\/-)|\b(lambda|rho|sigma|omega|alpha|beta|gamma|theta|eta|pi|mu|tau)\b/g;

export function RichMathText({ text, className }: { text: string; className?: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(RICH_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    if (m[1]) {
      out.push(
        <span key={key++}>
          √
          <span className="inline-block border-t border-current px-0.5">
            <RichMathText text={m[2]} />
          </span>
        </span>
      );
    } else if (m[3]) {
      out.push(
        <span key={key++}>
          {m[3].includes('_') ? renderSym(m[3]) : m[3]}
          <sup className={SUP_CLS}>{m[4]}</sup>
        </span>
      );
    } else if (m[5]) {
      out.push(<span key={key++}>{renderSym(m[5])}</span>);
    } else if (m[6]) {
      out.push(m[6] === '<=' ? '≤' : m[6] === '>=' ? '≥' : '±');
    } else if (m[7]) {
      out.push(greek(m[7]));
    }
    last = idx + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <span className={className}>{out.map((x, i) => (typeof x === 'string' ? <React.Fragment key={`t${i}`}>{x}</React.Fragment> : x))}</span>;
}
