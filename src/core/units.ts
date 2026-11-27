/**
 * Unità di misura e controlli dimensionali (F5), senza IA. Un'unità diventa un vettore di
 * dimensioni (m, kg, s, A, K, mol, cd, €) più un fattore verso il SI; una formula si controlla
 * sostituendo ai simboli le unità del glossario.
 */
export type Dim = number[];
const N = 8;
export const DIM_NAMES = ["m", "kg", "s", "A", "K", "mol", "cd", "€"];
const zero = (): Dim => new Array(N).fill(0);
const d = (...pairs: Array<[number, number]>): Dim => { const v = zero(); for (const [i, e] of pairs) v[i] = e; return v; };
const [M, KG, S, A, K, MOL, CD, EUR] = [0, 1, 2, 3, 4, 5, 6, 7];

export interface Unit { dim: Dim; factor: number }

const W = d([KG, 1], [M, 2], [S, -3]);
const J = d([KG, 1], [M, 2], [S, -2]);
const V = d([KG, 1], [M, 2], [S, -3], [A, -1]);
const BASE: Record<string, Unit & { prefix?: boolean }> = {
  m: { dim: d([M, 1]), factor: 1, prefix: true },
  g: { dim: d([KG, 1]), factor: 1e-3, prefix: true },
  t: { dim: d([KG, 1]), factor: 1e3 },
  s: { dim: d([S, 1]), factor: 1, prefix: true },
  min: { dim: d([S, 1]), factor: 60 },
  h: { dim: d([S, 1]), factor: 3600 },
  d: { dim: d([S, 1]), factor: 86400 },
  a: { dim: d([S, 1]), factor: 31_536_000 },
  A: { dim: d([A, 1]), factor: 1, prefix: true },
  K: { dim: d([K, 1]), factor: 1, prefix: true },
  "°C": { dim: d([K, 1]), factor: 1 },
  mol: { dim: d([MOL, 1]), factor: 1, prefix: true },
  cd: { dim: d([CD, 1]), factor: 1 },
  N: { dim: d([KG, 1], [M, 1], [S, -2]), factor: 1, prefix: true },
  J: { dim: J, factor: 1, prefix: true },
  eV: { dim: J, factor: 1.602176634e-19, prefix: true },
  cal: { dim: J, factor: 4.184, prefix: true },
  W: { dim: W, factor: 1, prefix: true },
  Wp: { dim: W, factor: 1, prefix: true },
  VA: { dim: W, factor: 1, prefix: true },
  var: { dim: W, factor: 1, prefix: true },
  Wh: { dim: J, factor: 3600, prefix: true },
  Pa: { dim: d([KG, 1], [M, -1], [S, -2]), factor: 1, prefix: true },
  bar: { dim: d([KG, 1], [M, -1], [S, -2]), factor: 1e5, prefix: true },
  Hz: { dim: d([S, -1]), factor: 1, prefix: true },
  C: { dim: d([A, 1], [S, 1]), factor: 1, prefix: true },
  Ah: { dim: d([A, 1], [S, 1]), factor: 3600, prefix: true },
  V: { dim: V, factor: 1, prefix: true },
  Ω: { dim: d([KG, 1], [M, 2], [S, -3], [A, -2]), factor: 1, prefix: true },
  ohm: { dim: d([KG, 1], [M, 2], [S, -3], [A, -2]), factor: 1 },
  S: { dim: d([KG, -1], [M, -2], [S, 3], [A, 2]), factor: 1, prefix: true },
  F: { dim: d([KG, -1], [M, -2], [S, 4], [A, 2]), factor: 1, prefix: true },
  H: { dim: d([KG, 1], [M, 2], [S, -2], [A, -2]), factor: 1, prefix: true },
  T: { dim: d([KG, 1], [S, -2], [A, -1]), factor: 1, prefix: true },
  Wb: { dim: d([KG, 1], [M, 2], [S, -2], [A, -1]), factor: 1, prefix: true },
  L: { dim: d([M, 3]), factor: 1e-3, prefix: true },
  l: { dim: d([M, 3]), factor: 1e-3, prefix: true },
  ha: { dim: d([M, 2]), factor: 1e4 },
  lm: { dim: d([CD, 1]), factor: 1 },
  lx: { dim: d([CD, 1], [M, -2]), factor: 1 },
  rad: { dim: zero(), factor: 1 },
  sr: { dim: zero(), factor: 1 },
  "%": { dim: zero(), factor: 0.01 },
  "‰": { dim: zero(), factor: 0.001 },
  ppm: { dim: zero(), factor: 1e-6 },
  "°": { dim: zero(), factor: Math.PI / 180 },
  "€": { dim: d([EUR, 1]), factor: 1 },
  EUR: { dim: d([EUR, 1]), factor: 1 },
  "1": { dim: zero(), factor: 1 },
};
const PREFIX: Record<string, number> = { Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, da: 10, d: 0.1, c: 1e-2, m: 1e-3, µ: 1e-6, μ: 1e-6, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };

const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-" };

function atom(name: string): Unit | null {
  const b = BASE[name];
  if (b) return { dim: b.dim, factor: b.factor };
  for (const p of ["da", ...Object.keys(PREFIX).filter((x) => x !== "da")]) {
    if (name.startsWith(p) && name.length > p.length) {
      const u = BASE[name.slice(p.length)];
      if (u?.prefix) return { dim: u.dim, factor: u.factor * PREFIX[p] };
    }
  }
  return null;
}

const mul = (a: Unit, b: Unit, sign = 1): Unit => ({ dim: a.dim.map((x, i) => x + sign * b.dim[i]), factor: sign > 0 ? a.factor * b.factor : a.factor / b.factor });
const pow = (a: Unit, e: number): Unit => ({ dim: a.dim.map((x) => x * e), factor: a.factor ** e });
export const ONE: Unit = { dim: zero(), factor: 1 };

/** "kWh", "W/(m²·K)", "m s^-2", "€/kWh", "kg·m⁻³"… → unità, oppure null se non riconosciuta. */
export function parseUnit(raw: string): Unit | null {
  let s = raw.trim().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => "^" + [...m].map((c) => SUP[c]).join(""));
  s = s.replace(/\s*([/·*×.()^])\s*/g, "$1").replace(/\s+/g, "·");
  if (!s) return null;
  let i = 0;
  const expr = (): Unit | null => {
    let acc = term();
    if (!acc) return null;
    while (i < s.length && "/·*×.".includes(s[i])) {
      const op = s[i++];
      const t = term();
      if (!t) return null;
      acc = mul(acc, t, op === "/" ? -1 : 1);
    }
    return acc;
  };
  const term = (): Unit | null => {
    let u: Unit | null;
    if (s[i] === "(") { i++; u = expr(); if (s[i] !== ")") return null; i++; }
    else {
      // nomi seguiti da cifre senza ^ valgono come esponente: "m2", "s-1"
      const m = /^(°C|°|%|‰|€|1|[A-Za-zµμΩ]+)/.exec(s.slice(i));
      if (!m) return null;
      i += m[1].length;
      u = atom(m[1]);
    }
    if (!u) return null;
    const e = /^\^?(-?\d+(?:\.\d+)?)/.exec(s.slice(i));
    if (e && (s[i] === "^" || /^-?\d/.test(s.slice(i)))) { i += e[0].length; u = pow(u, Number(e[1])); }
    return u;
  };
  const u = expr();
  return u && i === s.length ? u : null;
}

export const sameDim = (a: Dim, b: Dim) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
export const isDimensionless = (a: Dim) => a.every((x) => Math.abs(x) < 1e-9);

/** Dimensione leggibile: "kg·m²·s⁻³" (o "adimensionale"). */
export function fmtDim(a: Dim): string {
  const sup = (n: number) => (n === 1 ? "" : String(n).replace(/-/g, "⁻").replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)]));
  const order = [KG, M, S, A, K, MOL, CD, EUR];
  const parts = order.filter((k) => Math.abs(a[k]) > 1e-9).map((k) => DIM_NAMES[k] + sup(Math.round(a[k] * 100) / 100));
  return parts.length ? parts.join("·") : "adimensionale";
}

/* ---------------- formule ---------------- */

export interface FormulaCheck {
  ok: boolean;
  /** Dimensioni dei due membri (null se non calcolabili). */
  lhs: string | null;
  rhs: string | null;
  issues: string[];
  /** Simboli usati nella formula. */
  symbols: string[];
}

const FUNCS = new Set(["exp", "ln", "log", "log10", "sin", "cos", "tan", "sqrt", "abs", "min", "max"]);

/**
 * Controlla «E = P · t» con le unità dei simboli (dal glossario). Somme e differenze devono avere la
 * stessa dimensione, gli argomenti di exp/ln/sin… essere adimensionali, i due membri coincidere.
 */
export function checkFormula(expr: string, units: Record<string, string>): FormulaCheck {
  const issues: string[] = [];
  const symbols = new Set<string>();
  const sides = expr.split(/=|≈|≃/);
  if (sides.length > 2) issues.push("La formula ha più di un segno uguale: controllo solo il primo.");
  const tokens = (src: string) => src.match(/\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?|[A-Za-zα-ωΑ-Ω][A-Za-z0-9α-ωΑ-Ω_'′]*(?:_\{[^}]*\})?|[-+*/·×^(),]|\S/g) ?? [];
  const evalSide = (src: string): Dim | null => {
    const tk = tokens(src);
    let i = 0;
    let bad = false;
    const fail = (msg: string) => { if (!issues.includes(msg)) issues.push(msg); bad = true; };
    const sum = (): Dim | null => {
      let a = prod();
      while (tk[i] === "+" || tk[i] === "-") {
        i++;
        const b = prod();
        if (a && b && !sameDim(a, b)) fail(`Somma o differenza tra grandezze diverse: ${fmtDim(a)} e ${fmtDim(b)}.`);
        a = a ?? b;
      }
      return a;
    };
    const prod = (): Dim | null => {
      let a = power();
      for (;;) {
        const t = tk[i];
        if (t === "*" || t === "·" || t === "×" || t === "/") {
          i++;
          const b = power();
          if (a && b) a = a.map((x, k) => x + (t === "/" ? -b[k] : b[k]));
          else a = null;
        } else if (t !== undefined && t !== ")" && t !== "," && t !== "+" && t !== "-") {
          // prodotto implicito: «2 P t», «P(t)» non è supportato come funzione
          const b = power();
          a = a && b ? a.map((x, k) => x + b[k]) : null;
        } else return a;
      }
    };
    const power = (): Dim | null => {
      const base = unary();
      if (tk[i] === "^") {
        i++;
        let sign = 1;
        if (tk[i] === "-") { sign = -1; i++; }
        let e: number | null = null;
        if (tk[i] === "(") { i++; const v = tk[i]; i++; if (tk[i] === ")") i++; e = Number(String(v).replace(",", ".")); }
        else { e = Number(String(tk[i]).replace(",", ".")); i++; }
        if (!Number.isFinite(e)) { const sub = base; if (sub && !isDimensionless(sub)) fail("Esponente non numerico su una grandezza con dimensioni."); return sub && isDimensionless(sub) ? sub : null; }
        return base ? base.map((x) => x * sign * (e as number)) : null;
      }
      return base;
    };
    const unary = (): Dim | null => {
      if (tk[i] === "-" || tk[i] === "+") { i++; return unary(); }
      return primary();
    };
    const primary = (): Dim | null => {
      const t = tk[i++];
      if (t === undefined) { fail("Formula incompleta."); return null; }
      if (t === "(") { const v = sum(); if (tk[i] === ")") i++; else fail("Parentesi non chiusa."); return v; }
      if (/^\d/.test(t)) return zero();
      if (FUNCS.has(t) && tk[i] === "(") {
        i++;
        const v = sum();
        while (tk[i] === ",") { i++; sum(); }
        if (tk[i] === ")") i++;
        if (t === "sqrt") return v ? v.map((x) => x / 2) : null;
        if (t === "abs" || t === "min" || t === "max") return v;
        if (v && !isDimensionless(v)) fail(`L'argomento di ${t} deve essere adimensionale (ora è ${fmtDim(v)}).`);
        return zero();
      }
      if (/^[A-Za-zα-ωΑ-Ω]/.test(t)) {
        symbols.add(t);
        const u = units[t];
        if (u === undefined) { fail(`«${t}» non è nel glossario: aggiungilo con la sua unità.`); return null; }
        const p = parseUnit(u || "1");
        if (!p) { fail(`Unità di «${t}» non riconosciuta: «${u}».`); return null; }
        return p.dim;
      }
      fail(`Simbolo non riconosciuto: «${t}».`);
      return null;
    };
    const v = sum();
    if (i < tk.length) fail(`Formula non letta fino in fondo (da «${tk.slice(i).join(" ")}»).`);
    return bad ? null : v;
  };
  const l = evalSide(sides[0]);
  const r = sides.length > 1 ? evalSide(sides[1]) : null;
  if (sides.length < 2) issues.push("Manca il segno uguale: scrivi la formula come «grandezza = espressione».");
  const ok = !!(l && r && sameDim(l, r)) && issues.length === 0;
  if (l && r && !sameDim(l, r)) issues.unshift(`I due membri non hanno la stessa dimensione: ${fmtDim(l)} a sinistra, ${fmtDim(r)} a destra.`);
  return { ok, lhs: l ? fmtDim(l) : null, rhs: r ? fmtDim(r) : null, issues, symbols: [...symbols] };
}
