/**
 * LRU + TTL in-memory cache with O(1) set/get/del.
 */
export class ZenCache {
    constructor(opts) {
        this.opts = opts;
        this.map = new Map();
        this.hits = 0;
        this.misses = 0;
        this.evictions = 0;
        if (opts.sweepIntervalMs > 0) {
            this.timer = setInterval(() => {
                try {
                    this.sweepExpired();
                }
                catch { }
            }, opts.sweepIntervalMs).unref?.();
        }
    }
    static create(opts = {}) {
        const full = {
            maxSize: opts.maxSize ?? 1000,
            defaultTtlMs: opts.defaultTtlMs ?? 0,
            sweepIntervalMs: opts.sweepIntervalMs ?? 1000,
        };
        return new ZenCache(full);
    }
    /** Stop background sweeper */
    stop() {
        if (this.timer)
            clearInterval(this.timer);
    }
    now() { return Date.now(); }
    isExpired(e) {
        return e.expiresAt !== undefined && e.expiresAt <= this.now();
    }
    attachFront(n) {
        n.prev = undefined;
        n.next = this.head;
        if (this.head)
            this.head.prev = n;
        this.head = n;
        if (!this.tail)
            this.tail = n;
    }
    detach(n) {
        if (n.prev)
            n.prev.next = n.next;
        else
            this.head = n.next;
        if (n.next)
            n.next.prev = n.prev;
        else
            this.tail = n.prev;
        n.prev = n.next = undefined;
    }
    moveToFront(n) {
        if (this.head === n)
            return;
        this.detach(n);
        this.attachFront(n);
    }
    evictLRU() {
        const lru = this.tail;
        if (!lru)
            return;
        this.delete(lru.key);
        this.evictions++;
    }
    ensureCapacity() {
        while (this.map.size > this.opts.maxSize)
            this.evictLRU();
    }
    sweepExpired() {
        const now = this.now();
        for (const [k, e] of this.map) {
            if (e.expiresAt !== undefined && e.expiresAt <= now) {
                this.delete(k);
            }
        }
    }
    set(key, value, ttlMs) {
        const ttl = ttlMs ?? this.opts.defaultTtlMs;
        const expiresAt = ttl && ttl > 0 ? this.now() + ttl : undefined;
        if (this.map.has(key)) {
            const e = this.map.get(key);
            e.value = value;
            e.expiresAt = expiresAt;
            this.moveToFront(e.node);
        }
        else {
            const node = { key };
            this.attachFront(node);
            this.map.set(key, { value, expiresAt, node });
            this.ensureCapacity();
        }
    }
    get(key) {
        const e = this.map.get(key);
        if (!e) {
            this.misses++;
            return undefined;
        }
        if (this.isExpired(e)) {
            this.delete(key); // lazy expire
            this.misses++;
            return undefined;
        }
        this.hits++;
        this.moveToFront(e.node);
        return e.value;
    }
    has(key) {
        const e = this.map.get(key);
        if (!e)
            return false;
        if (this.isExpired(e)) {
            this.delete(key);
            return false;
        }
        return true;
    }
    delete(key) {
        const e = this.map.get(key);
        if (!e)
            return false;
        this.detach(e.node);
        return this.map.delete(key);
    }
    keys(prefix) {
        const res = [];
        for (const k of this.map.keys()) {
            if (prefix && !k.startsWith(prefix))
                continue;
            const e = this.map.get(k);
            if (!this.isExpired(e))
                res.push(k);
            else
                this.delete(k);
        }
        return res;
    }
    size() { return this.map.size; }
    stats() {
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
