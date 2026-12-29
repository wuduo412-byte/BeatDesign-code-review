import fs from "node:fs";
import path from "node:path";
import { createHmac, timingSafeEqual } from "node:crypto";
import { STORAGE_DIR, getDb } from "./pg";
import type { Ctx } from "./query";

// 本地存储桶：替代 Supabase Storage。文件落在 .localdata/storage/<bucket>/<path>，
// 对外通过带 HMAC 签名与过期的 /api/local-media 链接访问（模拟 signed URL）。

const SECRET = process.env.LOCAL_MEDIA_SECRET ?? "local-media-secret-v1";

function sign(bucket: string, objectPath: string, exp: number) {
  return createHmac("sha256", SECRET).update(`${bucket}:${objectPath}:${exp}`).digest("hex");
}

export function verifyMediaSignature(bucket: string, objectPath: string, exp: string, sig: string) {
  const e = Number(exp);
  if (!Number.isFinite(e) || e * 1000 < Date.now()) return false;
  const expected = sign(bucket, objectPath, e);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig ?? "");
  return a.length === b.length && timingSafeEqual(a, b);
}

const safeJoin = (bucket: string, objectPath: string) => {
  const base = path.resolve(STORAGE_DIR);
  const target = path.resolve(base, bucket, objectPath);
  if (!target.startsWith(base + path.sep)) throw new Error("invalid storage path");
  return target;
};

export class LocalStorageBucket {
  constructor(private bucket: string, private ctx: Ctx) {}

  async upload(
    objectPath: string,
    data: ArrayBuffer | Uint8Array | Buffer,
    opts?: { contentType?: string; upsert?: boolean },
  ) {
    try {
      if (!this.ctx.admin && this.ctx.userId && !objectPath.startsWith(`${this.ctx.userId}/`)) {
        return { data: null, error: { message: "new row violates row-level security policy" } };
      }
      const file = safeJoin(this.bucket, objectPath);
      if (fs.existsSync(file) && !opts?.upsert) {
        return { data: null, error: { message: "The resource already exists" } };
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      fs.writeFileSync(file, buf);
      const db = await getDb();
      await db.query(
        `insert into storage.objects (bucket_id, name, owner, metadata) values ($1,$2,$3,$4::jsonb)`,
        [this.bucket, objectPath, this.ctx.userId, JSON.stringify({ size: buf.length, mimetype: opts?.contentType })],
      );
      return { data: { path: objectPath }, error: null };
    } catch (e: any) {
      return { data: null, error: { message: String(e?.message ?? e) } };
    }
  }

  async createSignedUrl(objectPath: string, expiresIn: number) {
    try {
      const exp = Math.floor(Date.now() / 1000) + expiresIn;
      const sig = sign(this.bucket, objectPath, exp);
      const url = `/api/local-media?bucket=${encodeURIComponent(this.bucket)}&path=${encodeURIComponent(
        objectPath,
      )}&exp=${exp}&sig=${sig}`;
      return { data: { signedUrl: url }, error: null };
    } catch (e: any) {
      return { data: null, error: { message: String(e?.message ?? e) } };
    }
  }

  async createSignedUrls(paths: string[], expiresIn: number) {
    const data = [];
    for (const p of paths) {
      const r = await this.createSignedUrl(p, expiresIn);
      data.push({ path: p, signedUrl: r.data?.signedUrl ?? null, error: r.error });
    }
    return { data, error: null };
  }

  async remove(paths: string[]) {
    const db = await getDb();
    for (const p of paths) {
      try {
        const file = safeJoin(this.bucket, p);
        if (fs.existsSync(file)) fs.unlinkSync(file);
      } catch {}
    }
    await db.query(`delete from storage.objects where bucket_id = $1 and name = any($2)`, [this.bucket, paths]);
    return { data: [], error: null };
  }

  // 兼容 Supabase Storage 的 list(path, {limit, search})：
  // 目录项返回 id=null，文件项返回 storage.objects 里的 id，供调用方区分文件与文件夹。
  async list(prefix = "", opts?: { limit?: number; search?: string }) {
    try {
      if (!this.ctx.admin && this.ctx.userId && prefix && !prefix.startsWith(`${this.ctx.userId}/`)) {
        return { data: null, error: { message: "new row violates row-level security policy" } };
      }
      const dir = safeJoin(this.bucket, prefix);
      if (!fs.existsSync(dir)) return { data: [], error: null };
      const db = await getDb();
      const entries: { id: string | null; name: string; metadata: unknown }[] = [];
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        if (opts?.search && !item.name.includes(opts.search)) continue;
        if (item.isDirectory()) {
          entries.push({ id: null, name: item.name, metadata: null });
          continue;
        }
        const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
        const { rows } = await db.query<{ id: string; metadata: unknown }>(
          `select id, metadata from storage.objects where bucket_id = $1 and name = $2 limit 1`,
          [this.bucket, objectPath],
        );
        entries.push({ id: rows[0]?.id ?? null, name: item.name, metadata: rows[0]?.metadata ?? null });
      }
      return { data: opts?.limit ? entries.slice(0, opts.limit) : entries, error: null };
    } catch (e: any) {
      return { data: null, error: { message: String(e?.message ?? e) } };
    }
  }

  async download(objectPath: string) {
    try {
      const file = safeJoin(this.bucket, objectPath);
      const buf = fs.readFileSync(file);
      return { data: new Blob([buf]), error: null };
    } catch (e: any) {
      return { data: null, error: { message: String(e?.message ?? e) } };
    }
  }

  getPublicUrl(objectPath: string) {
    return { data: { publicUrl: `/api/local-media?bucket=${encodeURIComponent(this.bucket)}&path=${encodeURIComponent(objectPath)}` } };
  }
}

export function createLocalStorage(ctx: Ctx) {
  return { from: (bucket: string) => new LocalStorageBucket(bucket, ctx) };
}
