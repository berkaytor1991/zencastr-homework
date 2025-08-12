export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

interface NodeRef {
  key: string;
  prev?: NodeRef;
  next?: NodeRef;
}

interface Entry {
  value: JsonValue;
  expiresAt?: number; // epoch ms
  node: NodeRef; // for LRU list
}

export interface CacheOptions {
  maxSize?: number; // number of keys (not bytes)
  defaultTtlMs?: number; // 0 or undefined = no TTL
  sweepIntervalMs?: number; // how often to sweep expired
}

export interface CacheStats {
  size: number;
  capacity: number;
  hits: number;
  misses: number;
  evictions: number;
  defaultTtlMs: number;
  sweepMs: number;
}

/**
 * LRU + TTL in-memory cache with O(1) set/get/del.
 */
export class ZenCache {
  private map = new Map<string, Entry>();
  private head?: NodeRef; // MRU
  private tail?: NodeRef; // LRU
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private timer?: NodeJS.Timeout;

  constructor(private opts: Required<CacheOptions>) {
    if (opts.sweepIntervalMs > 0) {
      this.timer = setInterval(() => {
        try { this.sweepExpired(); } catch {}
      }, opts.sweepIntervalMs).unref?.();
    }
  }

  static create(opts: CacheOptions = {}) {
    const full: Required<CacheOptions> = {
      maxSize: opts.maxSize ?? 1000,
      defaultTtlMs: opts.defaultTtlMs ?? 0,
      sweepIntervalMs: opts.sweepIntervalMs ?? 1000,
    };
    return new ZenCache(full);
  }

  /** Stop background sweeper */
  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  private now() { return Date.now(); }

  private isExpired(e: Entry): boolean {
    return e.expiresAt !== undefined && e.expiresAt <= this.now();
  }

  private attachFront(n: NodeRef) {
    n.prev = undefined;
    n.next = this.head;
    if (this.head) this.head.prev = n;
    this.head = n;
    if (!this.tail) this.tail = n;
  }

  private detach(n: NodeRef) {
    if (n.prev) n.prev.next = n.next; else this.head = n.next;
    if (n.next) n.next.prev = n.prev; else this.tail = n.prev;
    n.prev = n.next = undefined;
  }

  private moveToFront(n: NodeRef) {
    if (this.head === n) return;
    this.detach(n);
    this.attachFront(n);
  }

  private evictLRU() {
    const lru = this.tail;
    if (!lru) return;
    this.delete(lru.key);
    this.evictions++;
  }

  private ensureCapacity() {
    while (this.map.size > this.opts.maxSize) this.evictLRU();
  }

  private sweepExpired() {
    const now = this.now();
    for (const [k, e] of this.map) {
      if (e.expiresAt !== undefined && e.expiresAt <= now) {
        this.delete(k);
      }
    }
  }

  set(key: string, value: JsonValue, ttlMs?: number) {
    const ttl = ttlMs ?? this.opts.defaultTtlMs;
    const expiresAt = ttl && ttl > 0 ? this.now() + ttl : undefined;

    if (this.map.has(key)) {
      const e = this.map.get(key)!;
      e.value = value;
      e.expiresAt = expiresAt;
      this.moveToFront(e.node);
    } else {
      const node: NodeRef = { key };
      this.attachFront(node);
      this.map.set(key, { value, expiresAt, node });
      this.ensureCapacity();
    }
  }

  get(key: string): JsonValue | undefined {
    const e = this.map.get(key);
    if (!e) { this.misses++; return undefined; }

    if (this.isExpired(e)) {
      this.delete(key); // lazy expire
      this.misses++;
      return undefined;
    }

    this.hits++;
    this.moveToFront(e.node);
    return e.value;
  }

  has(key: string): boolean {
    const e = this.map.get(key);
    if (!e) return false;
    if (this.isExpired(e)) { this.delete(key); return false; }
    return true;
  }

  delete(key: string): boolean {
    const e = this.map.get(key);
    if (!e) return false;
    this.detach(e.node);
    return this.map.delete(key);
  }

  keys(prefix?: string): string[] {
    const res: string[] = [];
    for (const k of this.map.keys()) {
      if (prefix && !k.startsWith(prefix)) continue;
      const e = this.map.get(k)!;
      if (!this.isExpired(e)) res.push(k); else this.delete(k);
    }
    return res;
  }

  size() { return this.map.size; }

  stats(): CacheStats {
    return {
      size: this.size(),
      capacity: this.opts.maxSize,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      defaultTtlMs: this.opts.defaultTtlMs,
      sweepMs: this.opts.sweepIntervalMs,
    };
  }
}