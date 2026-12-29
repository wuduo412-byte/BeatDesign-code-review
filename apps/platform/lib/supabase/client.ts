// 浏览器端客户端：本地模式下不直连数据库，改为调用同源的 /api/local-* 接口。
// 保留与 @supabase/ssr 相同的调用形式（from/rpc/auth）。

type Filter = { op: string; col: string; val: unknown };

class BrowserBuilder implements PromiseLike<any> {
  private state: any = { op: "select", cols: "*", filters: [], orders: [] };

  constructor(private table: string) {}

  select(cols = "*", opts?: any) {
    this.state.op = "select";
    this.state.cols = cols;
    this.state.opts = opts;
    return this;
  }
  insert(rows: any) {
    this.state = { ...this.state, op: "insert", payload: rows };
    return this;
  }
  upsert(rows: any, opts?: any) {
    this.state = { ...this.state, op: "insert", payload: rows, opts };
    return this;
  }
  update(patch: any) {
    this.state = { ...this.state, op: "update", payload: patch };
    return this;
  }
  delete() {
    this.state = { ...this.state, op: "delete" };
    return this;
  }
  private f(op: string, col: string, val: unknown) {
    this.state.filters = [...this.state.filters, { op, col, val }];
    return this;
  }
  eq(c: string, v: unknown) { return this.f("eq", c, v); }
  neq(c: string, v: unknown) { return this.f("neq", c, v); }
  gt(c: string, v: unknown) { return this.f("gt", c, v); }
  gte(c: string, v: unknown) { return this.f("gte", c, v); }
  lt(c: string, v: unknown) { return this.f("lt", c, v); }
  lte(c: string, v: unknown) { return this.f("lte", c, v); }
  like(c: string, v: unknown) { return this.f("like", c, v); }
  ilike(c: string, v: unknown) { return this.f("ilike", c, v); }
  is(c: string, v: unknown) { return this.f("is", c, v); }
  in(c: string, v: unknown[]) { return this.f("in", c, v); }
  contains(c: string, v: unknown) { return this.f("contains", c, v); }
  match(o: Record<string, unknown>) {
    for (const [k, v] of Object.entries(o)) this.eq(k, v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.state.orders = [...this.state.orders, { col, asc: opts?.ascending !== false }];
    return this;
  }
  limit(n: number) {
    this.state.limit = n;
    return this;
  }
  range(from: number, to: number) {
    this.state.limit = to - from + 1;
    return this;
  }
  single() {
    this.state.single = "single";
    return this;
  }
  maybeSingle() {
    this.state.single = "maybe";
    return this;
  }

  then(onfulfilled?: any, onrejected?: any) {
    const body = { table: this.table, ...this.state };
    const p = fetch("/api/local-data", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
      .then((r) => r.json())
      .catch((e) => ({ data: null, error: { message: String(e) } }));
    return p.then(onfulfilled, onrejected);
  }
}

async function postAuth(body: any) {
  const r = await fetch("/api/local-auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}

export function createClient() {
  return {
    from: (table: string) => new BrowserBuilder(table),
    rpc: (name: string, args?: any) =>
      fetch("/api/local-data", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rpc: name, args }),
      }).then((r) => r.json()),
    auth: {
      getUser: () => fetch("/api/local-auth?me=1").then((r) => r.json()),
      signInWithOtp: async (_args?: any) => ({
        data: null,
        error: { message: "Magic link is disabled in local mode — use email + password." },
      }),
      signInWithOAuth: async (_args?: any) => ({
        data: null,
        error: { message: "OAuth providers are not enabled in local mode." },
      }),
      signInWithPassword: (c: any) => postAuth({ action: "login", ...c }),
      signUp: (c: any) => postAuth({ action: "register", ...c }),
      signOut: () => postAuth({ action: "logout" }),
    },
  };
}
