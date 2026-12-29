import { getDb } from "./pg";

// 一个精简的 Supabase/PostgREST 兼容查询构造器，直接编译为 SQL 在 PGlite 上执行。
// 同时按表做行级归属校验，模拟原版依赖 RLS 的用户隔离。

export type Ctx = { userId: string | null; admin: boolean };

const OWNERSHIP: Record<string, string> = {
  jobs: "user_id",
  credit_ledger: "user_id",
  event_log: "user_id",
  profiles: "id",
};

const q = (id: string) => `"${String(id).replace(/"/g, '""')}"`;

type Filter = { sql: string; val?: unknown };
type Order = { col: string; asc: boolean };

export type Result<T = any> = {
  data: T | null;
  error: { message: string; code?: string; details?: string; hint?: string } | null;
  count?: number | null;
};

class Builder<T = any> implements PromiseLike<Result<T>> {
  private table: string;
  private ctx: Ctx;
  private op: "select" | "insert" | "update" | "delete" = "select";
  private cols = "*";
  private payload: any = null;
  private isUpsert = false;
  private filters: Filter[] = [];
  private orders: Order[] = [];
  private limitN?: number;
  private offsetN?: number;
  private singleMode: "none" | "single" | "maybe" = "none";
  private wantCount = false;
  private head = false;

  constructor(table: string, ctx: Ctx) {
    this.table = table;
    this.ctx = ctx;
  }

  select(cols = "*", opts?: { count?: "exact" | "planned" | "estimated"; head?: boolean }) {
    if (this.op === "select") this.cols = cols;
    if (opts?.count) this.wantCount = true;
    if (opts?.head) this.head = true;
    return this;
  }

  insert(rows: any | any[]) {
    this.op = "insert";
    this.payload = rows;
    return this;
  }

  upsert(rows: any | any[], opts?: { onConflict?: string }) {
    this.op = "insert";
    this.isUpsert = true;
    this.payload = rows;
    if (opts?.onConflict) this.upsertOn = opts.onConflict;
    return this;
  }
  private upsertOn?: string;

  update(patch: any) {
    this.op = "update";
    this.payload = patch;
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} = ?`, val });
    return this;
  }
  neq(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} <> ?`, val });
    return this;
  }
  gt(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} > ?`, val });
    return this;
  }
  gte(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} >= ?`, val });
    return this;
  }
  lt(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} < ?`, val });
    return this;
  }
  lte(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} <= ?`, val });
    return this;
  }
  like(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} like ?`, val });
    return this;
  }
  not(col: string, operator: "like" | "is", val: unknown) {
    if (operator === "is") {
      if (val === null) this.filters.push({ sql: `${q(col)} is not null` });
      else throw new Error("Unsupported negated filter");
      return this;
    }
    this.filters.push({ sql: `${q(col)} not like ?`, val });
    return this;
  }
  ilike(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} ilike ?`, val });
    return this;
  }
  is(col: string, val: unknown) {
    if (val === null) this.filters.push({ sql: `${q(col)} is null` });
    else if (val === true) this.filters.push({ sql: `${q(col)} is true` });
    else if (val === false) this.filters.push({ sql: `${q(col)} is false` });
    else this.filters.push({ sql: `${q(col)} is not null` });
    return this;
  }
  in(col: string, vals: unknown[]) {
    this.filters.push({ sql: `${q(col)} = any(?)`, val: vals });
    return this;
  }
  contains(col: string, val: unknown) {
    this.filters.push({ sql: `${q(col)} @> ?::jsonb`, val: JSON.stringify(val) });
    return this;
  }
  match(obj: Record<string, unknown>) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  range(from: number, to: number) {
    this.offsetN = from;
    this.limitN = to - from + 1;
    return this;
  }
  single() {
    this.singleMode = "single";
    return this;
  }
  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }

  // 用户隔离：非管理员按归属列强制过滤
  private ownershipFilter(): Filter | null {
    const col = OWNERSHIP[this.table];
    if (!col || this.ctx.admin || !this.ctx.userId) return null;
    return { sql: `${q(col)} = ?`, val: this.ctx.userId };
  }

  private buildWhere(params: unknown[]) {
    const filters = [...this.filters];
    const own = this.ownershipFilter();
    if (own) filters.push(own);
    if (this.table === "jobs" && !this.ctx.admin) filters.push({ sql: "hidden_at is null" });
    if (!filters.length) return "";
    const parts = filters.map((f) => {
      if (f.val === undefined) return f.sql;
      params.push(f.val);
      return f.sql.replace("?", `$${params.length}`);
    });
    return " where " + parts.join(" and ");
  }

  private async run(): Promise<Result<T>> {
    const db = await getDb();
    const params: unknown[] = [];
    try {
      if (this.op === "select") {
        const where = this.buildWhere(params);
        const order = this.orders.length
          ? " order by " + this.orders.map((o) => `${q(o.col)} ${o.asc ? "asc" : "desc"}`).join(", ")
          : "";
        let limit = "";
        if (this.limitN !== undefined) {
          params.push(this.limitN);
          limit += ` limit $${params.length}`;
        }
        if (this.offsetN !== undefined) {
          params.push(this.offsetN);
          limit += ` offset $${params.length}`;
        }
        const cols = this.head ? "count(*)::int as __count" : this.cols;
        const sql = `select ${cols} from public.${q(this.table)}${where}${order}${limit}`;
        const res = await db.query<any>(sql, params as any[]);
        if (this.head) {
          const c = Number(res.rows[0]?.__count ?? 0);
          return { data: null, error: null, count: c };
        }
        let data: any = res.rows;
        if (this.singleMode !== "none") {
          if (res.rows.length === 0 && this.singleMode === "single") {
            return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
          }
          data = res.rows[0] ?? null;
        }
        const out: Result<T> = { data, error: null };
        if (this.wantCount) {
          const cnt = await db.query<any>(`select count(*)::int as c from public.${q(this.table)}${where}`, params as any[]);
          out.count = Number(cnt.rows[0]?.c ?? 0);
        }
        return out;
      }

      if (this.op === "insert") {
        const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
        if (!rows.length) return { data: null, error: null };
        const enriched = rows.map((r) => ({ ...r }));
        const ownCol = OWNERSHIP[this.table];
        if (ownCol && this.ctx.userId && !this.ctx.admin) {
          for (const r of enriched) if (r[ownCol] == null) r[ownCol] = this.ctx.userId;
        }
        const keys = Array.from(new Set(enriched.flatMap((r) => Object.keys(r))));
        const valuesSql: string[] = [];
        for (const r of enriched) {
          const rowVals = keys.map((k) => {
            const v = r[k];
            if (v === undefined) return "default";
            params.push(v);
            return `$${params.length}`;
          });
          valuesSql.push(`(${rowVals.join(", ")})`);
        }
        const conflict = this.isUpsert
          ? ` on conflict (${(this.upsertOn ?? "id").split(",").map((s) => q(s.trim())).join(", ")}) do update set ${keys
              .filter((k) => k !== (this.upsertOn ?? "id"))
              .map((k) => `${q(k)} = excluded.${q(k)}`)
              .join(", ")}`
          : "";
        const sql = `insert into public.${q(this.table)} (${keys.map(q).join(", ")}) values ${valuesSql.join(", ")}${conflict} returning *`;
        const res = await db.query<any>(sql, params as any[]);
        let data: any = res.rows;
        if (this.singleMode !== "none") data = res.rows[0] ?? null;
        else if (!Array.isArray(this.payload)) data = res.rows[0] ?? null;
        return { data, error: null };
      }

      if (this.op === "update") {
        const keys = Object.keys(this.payload ?? {});
        const setSql = keys
          .map((k) => {
            params.push(this.payload[k]);
            return `${q(k)} = $${params.length}`;
          })
          .join(", ");
        const where = this.buildWhere(params);
        const sql = `update public.${q(this.table)} set ${setSql}${where} returning *`;
        const res = await db.query<any>(sql, params as any[]);
        let data: any = res.rows;
        if (this.singleMode !== "none") data = res.rows[0] ?? null;
        return { data, error: null };
      }

      // delete
      const where = this.buildWhere(params);
      const sql = `delete from public.${q(this.table)}${where} returning *`;
      const res = await db.query<any>(sql, params as any[]);
      return { data: res.rows as any, error: null };
    } catch (e: any) {
      return { data: null, error: { message: String(e?.message ?? e), code: e?.code } };
    }
  }

  then<R1 = Result<T>, R2 = never>(
    onfulfilled?: ((value: Result<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: any) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return this.run().then(onfulfilled as any, onrejected as any);
  }
}

export function createQuerySurface(ctx: Ctx) {
  return {
    from: (table: string) => new Builder(table, ctx),
    rpc: (name: string, args: Record<string, unknown> = {}) => ({
      then: async <R1 = any>(onfulfilled?: ((v: Result<any>) => R1) | null) => {
        const db = await getDb();
        try {
          const meta = await db.query<{ args: string }>(
            `select pg_get_function_identity_arguments(p.oid) as args from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = $1 limit 1`,
            [name],
          );
          const argNames = (meta.rows[0]?.args ?? "")
            .split(",")
            .map((s) => s.trim().split(/\s+/)[0])
            .filter(Boolean);
          const params: unknown[] = [];
          const placeholders = argNames.map((a) => {
            params.push(args[a] ?? null);
            return `$${params.length}`;
          });
          const sql = `select public.${q(name)}(${placeholders.join(", ")}) as result`;
          const res = await db.query<any>(sql, params as any[]);
          const result = res.rows[0]?.result ?? null;
          const out: Result<any> = { data: result, error: null };
          return onfulfilled ? onfulfilled(out) : (out as any);
        } catch (e: any) {
          const out: Result<any> = { data: null, error: { message: String(e?.message ?? e), code: e?.code } };
          return onfulfilled ? onfulfilled(out) : (out as any);
        }
      },
    }),
  };
}

// 浏览器端经 /api/local-data 转发时使用
export async function runRemoteQuery(body: any, ctx: Ctx): Promise<Result<any>> {
  const surface = createQuerySurface(ctx);
  const b = surface.from(body.table) as Builder;
  if (body.op === "select") {
    b.select(body.cols ?? "*", body.opts);
    for (const f of body.filters ?? []) {
      switch (f.op) {
        case "eq": b.eq(f.col, f.val); break;
        case "neq": b.neq(f.col, f.val); break;
        case "gt": b.gt(f.col, f.val); break;
        case "gte": b.gte(f.col, f.val); break;
        case "lt": b.lt(f.col, f.val); break;
        case "lte": b.lte(f.col, f.val); break;
        case "like": b.like(f.col, f.val); break;
        case "ilike": b.ilike(f.col, f.val); break;
        case "is": b.is(f.col, f.val); break;
        case "in": b.in(f.col, f.val); break;
        case "contains": b.contains(f.col, f.val); break;
      }
    }
    for (const o of body.orders ?? []) b.order(o.col, { ascending: o.asc });
    if (body.limit) b.limit(body.limit);
    if (body.single === "single") b.single();
    if (body.single === "maybe") b.maybeSingle();
  }
  return await b;
}
