# zencache — TypeScript Caching Service (TTL + LRU)

A lightweight, in-memory caching service with TTL (time-to-live) expiration and LRU (least recently used) eviction.  
Built for the Zencastr take-home assignment — runs locally via Node.js and optionally in Docker.

---

## Features
- **O(1)** get/set/delete using `Map` + doubly linked list
- TTL expiration per key with background sweeper
- LRU eviction when max size is exceeded
- Simple HTTP JSON API for set, get, delete, list, and stats
- Configurable via environment variables
- Container-ready with provided Dockerfile

---

## Requirements
- Node.js **20+**
- npm **9+**
- (Optional) Docker

---

## Quick Start (Local)

```bash
# Install dependencies
npm install

# Build project
npm run build

# Start server
npm start

# Server listens on http://localhost:8080

---

# example requests:
# Health check
curl localhost:8080/health
# → {"ok":true}

# Set key
curl -X POST localhost:8080/cache \
  -H 'content-type: application/json' \
  -d '{"key":"foo","value":{"bar":1},"ttlMs":3000}'
# → {"ok":true}

# Get key
curl localhost:8080/cache/foo
# → {"key":"foo","value":{"bar":1}}

# View stats
curl localhost:8080/stats
# → {"size":1,"capacity":1000,"hits":1,"misses":0,"evictions":0,"defaultTtlMs":0,"sweepMs":1000}

---

# Environment Variables
Name	        Default	    Description
PORT	        8080	    Server port
MAX_SIZE	    1000	    Max number of keys before eviction
DEFAULT_TTL_MS	0	        Default TTL for keys in ms (0 = no TTL)
SWEEP_MS	    1000	    Background sweep interval in ms
LOG_LEVEL	    info	    Pino log level

---

# Optional: run with docker
docker build -t zencache .
docker run --rm -p 8080:8080 \
  -e MAX_SIZE=1000 \
  -e DEFAULT_TTL_MS=0 \
  -e SWEEP_MS=1000 \
  zencache

---

# API reference
POST /cache – Set an item
{
  "key": "user:123",
  "value": { "name": "Aiko" },
  "ttlMs": 5000
}
GET /cache/:key – Get an item

DELETE /cache/:key – Delete an item

GET /cache?prefix= – List keys

GET /stats – Cache stats

GET /health – Health check

---

# Notes
Data is stored in memory — restarting the server clears the cache.
Designed for speed and simplicity; easy to extend with persistence, namespaces, or LFU policy.