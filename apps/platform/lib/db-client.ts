// 数据库客户端的最小结构化契约。
//
// 业务函数（jobs / audit / ratelimit / 各 API 路由）同时被两种实现调用：
//   1. 真实 Supabase 客户端（@supabase/supabase-js）—— 生产或云端部署
//   2. 本地适配层（lib/local/client.ts，PGlite 承载）—— 开发与体验版
//
// 两者都从 Supabase 的字面 API 派生，因此只约束真正被用到的成员，
// 让两套实现可以共享同一批业务代码，而不用在下游到处做 as 断言。
//
// 注意：这里不追求完整类型安全（查询构造器本身返回 any），
// 目的是把"两个客户端都能传进来"这件事在类型层面说清楚。

export type DbClient = {
  from(table: string): any;
  rpc(name: string, args?: Record<string, unknown>): any;
  storage: {
    from(bucket: string): any;
  };
};
