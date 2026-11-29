---
title: Introduction
slug: /
sidebar_position: 1
---

![Feuer — cost-aware tiered cache](https://raw.githubusercontent.com/PSeitz/feuer/main/full_logo.svg?v=cfeda6a)

Feuer caches immutable objects in memory and on disk. On a cache miss, it calls your function to fetch or compute the object.

## Cache what is expensive to fetch

Eviction considers how often an object is requested, its size, and the cost of fetching it again. Memory and disk can use separate retention scorers and admission filters.

The disk tier uses Linux `io_uring` and direct I/O, pacing background writes under read pressure so cache fills leave read latency intact. Memory-only operation works on every supported platform.

`CacheBuilder::open()` is synchronous. Disk opening blocks until metadata recovery completes and requires an entered Tokio runtime for background workers. Memory-only opening needs no runtime.

## How lookups work

1. **Memory hit:** return the cached bytes.
2. **Disk hit:** read and checksum-verify the object, then promote it to memory.
3. **Miss:** call your callback, cache the result in memory, and queue a disk write when disk caching is enabled.

Concurrent requests for the same key and callback error type share in-flight disk reads and source fetches. When disk reads back up, `get_or_fetch_with_disk_fallthrough` lets callers fetch directly from the source instead of waiting on disk.

## Start here

- [Quick start](quick-start.md): create a cache, supply a fetch callback, and enable disk storage.
- [Disk I/O](ssd-design.md): read priority, write pacing, source fall-through, and 1-MiB chunk writes.
- [Memory and concurrency](memory-and-concurrency.md): aligned buffer reuse, sharded memory storage, and shared concurrent work.
- [Eviction and admission](eviction.md): cost-aware scoring, admission filters, access history, and tuning.
- [Architecture explorer](pathname:///architecture.html) · [I/O queue explorer](pathname:///queues.html): interactive walkthroughs of the internals.
- [API reference](https://docs.rs/feuer) · [crates.io](https://crates.io/crates/feuer) · [Source code](https://github.com/PSeitz/feuer).
