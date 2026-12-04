/**
 * A small in-memory stand-in for the Supabase (PostgREST) query builder, used
 * only by the sandbox page. It understands the calls the app makes (select,
 * insert, upsert, update, delete, the usual filters, order, limit, range,
 * single, maybeSingle, counts) against plain arrays of rows, and keeps the
 * rows in the sandbox's own storage so a demo survives a reload until it is
 * reset. Anything it does not understand is accepted and ignored rather than
 * thrown, so a page shows an empty state instead of crashing.
 */
export type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
type Result = { data: unknown; error: { message: string; code?: string } | null; count: number | null; status: number };
type Pred = (r: Row) => boolean;

/** The made-up student every demo row belongs to. */
export const DEMO_USER_ID = "00000000-0000-4000-8000-0000000d3e01";

const STORE_KEY = "db-v3";

let tables: Tables = {};
let saveTimer: number | undefined;

export function loadTables(seed: () => Tables) {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      tables = JSON.parse(raw) as Tables;
      return;
    }
  } catch {
    /* fall through to a fresh seed */
  }
  tables = seed();
  save();
}

function save() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(tables));
    } catch {
      /* storage full or blocked: the demo just won't survive a reload */
    }
  }, 150);
}

// --- Realtime: changes made here are told to any open subscription ---------

type Listener = { table: string; event: string; cb: (payload: unknown) => void };
const listeners = new Set<Listener>();

export function listen(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function emit(table: string, eventType: "INSERT" | "UPDATE" | "DELETE", next: Row | null, old: Row | null) {
  for (const l of listeners) {
    if (l.table !== table && l.table !== "*") continue;
    if (l.event !== "*" && l.event !== eventType) continue;
    window.setTimeout(() => {
      try {
        l.cb({ schema: "public", table, eventType, new: next ?? {}, old: old ?? {}, commit_timestamp: new Date().toISOString() });
      } catch {
        /* a listener's own error is not the database's */
      }
    }, 0);
  }
}

// --- Values -------------------------------------------------------------------

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return String(a) === String(b);
}

function cmp(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const na = Number(a);
  const nb = Number(b);
  if (typeof a !== "boolean" && a !== "" && b !== "" && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a) < String(b) ? -1 : 1;
}

function likeToRegex(pattern: string, insensitive: boolean): RegExp {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
  return new RegExp(`^${esc}$`, insensitive ? "is" : "s");
}

function col(r: Row, column: string): unknown {
  // JSON paths (a->b, a->>b) read the nested value.
  const parts = column.split(/->>?/);
  let v: unknown = r[parts[0].trim()];
  for (const p of parts.slice(1)) {
    if (v && typeof v === "object") v = (v as Row)[p.replace(/'/g, "").trim()];
    else return undefined;
  }
  return v;
}

function contains(have: unknown, want: unknown): boolean {
  if (Array.isArray(want)) return Array.isArray(have) && want.every((w) => have.some((h) => same(h, w)));
  if (want && typeof want === "object") {
    if (!have || typeof have !== "object") return false;
    return Object.entries(want as Row).every(([k, v]) => same((have as Row)[k], v));
  }
  return same(have, want);
}

function parseList(v: string): string[] {
  return v.replace(/^\(|\)$/g, "").split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
}

function opPred(column: string, op: string, value: unknown): Pred {
  switch (op) {
    case "eq":
      return (r) => same(col(r, column), value);
    case "neq":
      return (r) => !same(col(r, column), value);
    case "gt":
      return (r) => col(r, column) != null && cmp(col(r, column), value) > 0;
    case "gte":
      return (r) => col(r, column) != null && cmp(col(r, column), value) >= 0;
    case "lt":
      return (r) => col(r, column) != null && cmp(col(r, column), value) < 0;
    case "lte":
      return (r) => col(r, column) != null && cmp(col(r, column), value) <= 0;
    case "in": {
      const list = Array.isArray(value) ? value : parseList(String(value));
      return (r) => list.some((v) => same(col(r, column), v));
    }
    case "is":
      if (value === null || value === "null") return (r) => col(r, column) == null;
      return (r) => same(col(r, column), value);
    case "like":
      return (r) => likeToRegex(String(value), false).test(String(col(r, column) ?? ""));
    case "ilike":
      return (r) => likeToRegex(String(value), true).test(String(col(r, column) ?? ""));
    case "cs":
    case "contains":
      return (r) => contains(col(r, column), value);
    case "ov":
    case "overlaps": {
      const list = Array.isArray(value) ? value : parseList(String(value));
      return (r) => Array.isArray(col(r, column)) && (col(r, column) as unknown[]).some((h) => list.some((v) => same(h, v)));
    }
    default:
      return () => true;
  }
}

/** Splits a PostgREST or() string at its top-level commas. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function orPred(expr: string): Pred {
  const parts = splitTop(expr).map((p) => p.trim()).filter(Boolean);
  const preds = parts.map((p): Pred => {
    const nested = p.match(/^(and|or)\((.*)\)$/);
    if (nested) {
      const inner = splitTop(nested[2]).map((x) => orPred(x));
      return nested[1] === "and" ? (r) => inner.every((f) => f(r)) : (r) => inner.some((f) => f(r));
    }
    const m = p.match(/^([^.]+)\.(not\.)?([a-z]+)\.(.*)$/);
    if (!m) return () => true;
    const f = opPred(m[1], m[3], m[3] === "in" ? m[4] : m[4] === "null" ? null : m[4]);
    return m[2] ? (r) => !f(r) : f;
  });
  return (r) => preds.length === 0 || preds.some((f) => f(r));
}

/** Embedded resources in a select ("teams(name)", "owner:profiles(...)") get a null so reads do not throw. */
function embeddedKeys(columns: string): string[] {
  return splitTop(columns)
    .map((c) => c.trim())
    .filter((c) => c.includes("("))
    .map((c) => c.slice(0, c.indexOf("(")).split(":")[0].split("!")[0].trim())
    .filter(Boolean);
}

// --- The builder ----------------------------------------------------------------

type Op = "select" | "insert" | "upsert" | "update" | "delete";

export class Query implements PromiseLike<Result> {
  private op: Op = "select";
  private preds: Pred[] = [];
  private orders: { column: string; asc: boolean; nullsFirst: boolean }[] = [];
  private lim: number | null = null;
  private from: number | null = null;
  private to: number | null = null;
  private one: "single" | "maybe" | null = null;
  private payload: Row[] = [];
  private patch: Row = {};
  private onConflict = "id";
  private ignoreDuplicates = false;
  private returning = false;
  private countMode = false;
  private head = false;
  private embeds: string[] = [];

  constructor(private readonly table: string) {}

  select(columns = "*", opts?: { count?: string; head?: boolean }) {
    if (this.op !== "select") this.returning = true;
    this.embeds = embeddedKeys(columns);
    if (opts?.count) this.countMode = true;
    if (opts?.head) this.head = true;
    return this;
  }
  insert(values: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(values) ? values : [values];
    return this;
  }
  upsert(values: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = Array.isArray(values) ? values : [values];
    if (opts?.onConflict) this.onConflict = opts.onConflict;
    if (opts?.ignoreDuplicates) this.ignoreDuplicates = true;
    return this;
  }
  update(values: Row) {
    this.op = "update";
    this.patch = values ?? {};
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }

  eq(c: string, v: unknown) { return this.add(opPred(c, "eq", v)); }
  neq(c: string, v: unknown) { return this.add(opPred(c, "neq", v)); }
  gt(c: string, v: unknown) { return this.add(opPred(c, "gt", v)); }
  gte(c: string, v: unknown) { return this.add(opPred(c, "gte", v)); }
  lt(c: string, v: unknown) { return this.add(opPred(c, "lt", v)); }
  lte(c: string, v: unknown) { return this.add(opPred(c, "lte", v)); }
  in(c: string, v: unknown[]) { return this.add(opPred(c, "in", v)); }
  is(c: string, v: unknown) { return this.add(opPred(c, "is", v)); }
  like(c: string, v: string) { return this.add(opPred(c, "like", v)); }
  ilike(c: string, v: string) { return this.add(opPred(c, "ilike", v)); }
  contains(c: string, v: unknown) { return this.add(opPred(c, "cs", v)); }
  overlaps(c: string, v: unknown) { return this.add(opPred(c, "ov", v)); }
  match(q: Row) {
    for (const [k, v] of Object.entries(q)) this.add(opPred(k, "eq", v));
    return this;
  }
  filter(c: string, op: string, v: unknown) {
    const neg = op.startsWith("not.");
    const f = opPred(c, neg ? op.slice(4) : op, v);
    return this.add(neg ? (r) => !f(r) : f);
  }
  not(c: string, op: string, v: unknown) {
    const f = opPred(c, op, v === "null" ? null : v);
    return this.add((r) => !f(r));
  }
  or(expr: string, opts?: { foreignTable?: string; referencedTable?: string }) {
    if (opts?.foreignTable || opts?.referencedTable) return this;
    return this.add(orPred(expr));
  }
  textSearch() { return this; }
  order(column: string, opts?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string; referencedTable?: string }) {
    if (opts?.foreignTable || opts?.referencedTable) return this;
    this.orders.push({ column, asc: opts?.ascending !== false, nullsFirst: !!opts?.nullsFirst });
    return this;
  }
  limit(n: number, opts?: { foreignTable?: string; referencedTable?: string }) {
    if (!opts?.foreignTable && !opts?.referencedTable) this.lim = n;
    return this;
  }
  range(from: number, to: number) {
    this.from = from;
    this.to = to;
    return this;
  }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }
  // Accepted and ignored.
  abortSignal() { return this; }
  throwOnError() { return this; }
  returns() { return this; }
  overrideTypes() { return this; }
  csv() { return this; }
  explain() { return this; }

  private add(p: Pred) {
    this.preds.push(p);
    return this;
  }

  private rows(): Row[] {
    return (tables[this.table] ??= []);
  }

  private matching(): Row[] {
    return this.rows().filter((r) => this.preds.every((p) => p(r)));
  }

  private shape(rows: Row[]): Row[] {
    let out = rows.slice();
    for (const o of [...this.orders].reverse()) {
      out.sort((a, b) => {
        const av = col(a, o.column);
        const bv = col(b, o.column);
        if (av == null && bv == null) return 0;
        if (av == null) return o.nullsFirst ? -1 : 1;
        if (bv == null) return o.nullsFirst ? 1 : -1;
        return o.asc ? cmp(av, bv) : cmp(bv, av);
      });
    }
    if (this.from !== null && this.to !== null) out = out.slice(this.from, this.to + 1);
    if (this.lim !== null) out = out.slice(0, this.lim);
    return out.map((r) => {
      const copy: Row = JSON.parse(JSON.stringify(r));
      for (const k of this.embeds) if (!(k in copy)) copy[k] = null;
      return copy;
    });
  }

  private fill(r: Row): Row {
    const now = new Date().toISOString();
    return { id: uuid(), created_at: now, updated_at: now, user_id: DEMO_USER_ID, ...r };
  }

  private run(): Result {
    const ok = (data: unknown, count: number | null = null): Result => ({ data, error: null, count, status: 200 });
    const all = this.rows();
    let touched: Row[] = [];

    if (this.op === "select") {
      const found = this.matching();
      const count = this.countMode ? found.length : null;
      if (this.head) return ok(null, count);
      return this.finish(this.shape(found), count);
    }

    if (this.op === "insert") {
      touched = this.payload.map((p) => this.fill(p));
      all.push(...touched);
      for (const r of touched) emit(this.table, "INSERT", r, null);
    } else if (this.op === "upsert") {
      const keys = this.onConflict.split(",").map((k) => k.trim());
      for (const p of this.payload) {
        const hit = all.find((r) => keys.every((k) => p[k] !== undefined && same(r[k], p[k])));
        if (hit) {
          if (this.ignoreDuplicates) continue;
          const old = { ...hit };
          Object.assign(hit, p, { updated_at: new Date().toISOString() });
          touched.push(hit);
          emit(this.table, "UPDATE", hit, old);
        } else {
          const r = this.fill(p);
          all.push(r);
          touched.push(r);
          emit(this.table, "INSERT", r, null);
        }
      }
    } else if (this.op === "update") {
      touched = this.matching();
      for (const r of touched) {
        const old = { ...r };
        Object.assign(r, this.patch, { updated_at: this.patch.updated_at ?? new Date().toISOString() });
        emit(this.table, "UPDATE", r, old);
      }
    } else if (this.op === "delete") {
      touched = this.matching();
      tables[this.table] = all.filter((r) => !touched.includes(r));
      for (const r of touched) emit(this.table, "DELETE", null, r);
    }

    save();
    if (!this.returning) return ok(null, this.countMode ? touched.length : null);
    return this.finish(this.shape(touched), null);
  }

  private finish(rows: Row[], count: number | null): Result {
    if (this.one === "single") {
      if (rows.length !== 1) {
        return {
          data: null,
          error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" },
          count,
          status: 406,
        };
      }
      return { data: rows[0], error: null, count, status: 200 };
    }
    if (this.one === "maybe") return { data: rows[0] ?? null, error: null, count, status: 200 };
    return { data: rows, error: null, count, status: 200 };
  }

  then<A = Result, B = never>(onfulfilled?: ((v: Result) => A | PromiseLike<A>) | null, onrejected?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    let result: Result;
    try {
      result = this.run();
    } catch (e) {
      result = { data: null, error: { message: e instanceof Error ? e.message : String(e) }, count: null, status: 500 };
    }
    return Promise.resolve(result).then(onfulfilled, onrejected);
  }

  catch<B = never>(onrejected?: (e: unknown) => B | PromiseLike<B>) {
    return this.then(undefined, onrejected);
  }

  finally(onfinally?: () => void) {
    return Promise.resolve(this).finally(onfinally);
  }
}

/** A builder that also accepts any method it does not know (returning itself). */
export function query(table: string): Query {
  const q = new Query(table);
  const proxy: Query = new Proxy(q, {
    get(target, prop, receiver) {
      if (prop in target) {
        const v = Reflect.get(target, prop, target);
        if (typeof v !== "function") return v;
        return (...args: unknown[]) => {
          const out = (v as (...a: unknown[]) => unknown).apply(target, args);
          return out === target ? receiver : out;
        };
      }
      return () => receiver;
    },
  });
  return proxy;
}
