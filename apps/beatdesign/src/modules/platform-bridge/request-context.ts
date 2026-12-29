// 请求级身份上下文：把 Platform 会话用户带到 BeatDesign 的每一次服务端查询。
// 仅服务端使用（由 src/server.ts 包装），客户端组件不得导入本文件。

import { AsyncLocalStorage } from 'node:async_hooks';

type RequestIdentity = {
  userId: string | null;
  // 原始 Cookie：生成适配器调用 Platform 时复用同一会话。
  cookie: string | null;
  // 系统身份：脚本、MCP、一次性迁移使用，绕过归属过滤。
  system: boolean;
};

type GenerationScope = {
  expectedCredits?: number;
  projectId: string;
  sourceCardId: string | null;
  modelId: string;
  generationId: string | null;
};

const storage = new AsyncLocalStorage<RequestIdentity>();
const generationStorage = new AsyncLocalStorage<GenerationScope>();

export function currentUserId(): string | null {
  return storage.getStore()?.userId ?? null;
}

export function currentCookie(): string | null {
  return storage.getStore()?.cookie ?? null;
}

export function isSystemContext(): boolean {
  return storage.getStore()?.system === true;
}

/**
 * 没有请求上下文（数据库脚本、集成测试、MCP 进程）时按系统调用处理：
 * 不做归属过滤。真实 Web 请求一定由 src/server.ts 建立上下文。
 */
export function isUnscopedContext(): boolean {
  return storage.getStore() === undefined || isSystemContext();
}

export function runWithIdentity<T>(
  identity: { userId: string | null; cookie: string | null },
  fn: () => T,
): T {
  return storage.run({ ...identity, system: false }, fn);
}

export function runAsSystem<T>(fn: () => T): T {
  return storage.run({ userId: null, cookie: null, system: true }, fn);
}

export function hasIdentityContext(): boolean {
  return storage.getStore() !== undefined;
}

/** 记录本次生成的发起位置，供服务商适配器关联项目与画布节点。 */
export function runWithGenerationScope<T>(scope: GenerationScope, fn: () => T): T {
  return generationStorage.run(scope, fn);
}

export function currentGenerationScope(): GenerationScope | null {
  return generationStorage.getStore() ?? null;
}
