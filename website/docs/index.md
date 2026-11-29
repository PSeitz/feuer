---
title: Introduction
slug: /
sidebar_position: 1
---

![Feuer — cost-aware tiered cache](https://raw.githubusercontent.com/PSeitz/feuer/main/full_logo.svg?v=cfeda6a)

Feuer caches immutable objects in memory and on disk. On a cache miss, it calls your function to fetch or compute the object.

## Why Feuer

Feuer was built for object-storage search and analytics workloads such as [Quickwit](https://github.com/quickwit-oss/quickwit), where general-purpose hybrid caches like Foyer did not fit the workload:

- **Cost-aware retention:** Eviction weighs decayed demand, object size, and re-fetch cost (fixed per-request cost plus per-byte cost) independently for memory and disk. Small objects that save expensive S3 GET requests can outrank large sequential reads.
- **Read-prioritized NVMe I/O:** Separate read and write `io_uring` rings pace background writes under read pressure so cache fills protect read latency, instead of sharing one ring budget per shard. See the [I/O queue explorer](pathname:///queues.html) for a side-by-side comparison with Foyer.
- **Disk-to-source fall-through:** When the local SSD read queue saturates, Feuer lets the application route overflow reads to the network so disk and network run at full capacity together.
- **Immutable byte objects only:** No invalidation, tombstones, or key-value serialization layer. Keys hash to 128-bit digests and payloads stay in `Bytes` or pooled page-aligned buffers.

`CacheBuilder::open()` is synchronous. Disk opening blocks until metadata recovery completes and requires an entered Tokio runtime on Linux for background workers. Memory-only opening works on every supported platform and needs no runtime.

## How lookups work

1. **Memory hit:** return the cached bytes.
2. **Disk hit:** read and checksum-verify the object, then promote it to memory.
3. **Miss:** call your callback, cache the result in memory, and queue a disk write when disk caching is enabled.

Concurrent requests for the same key and callback error type share in-flight disk reads and source fetches. When disk reads back up, `get_or_fetch_with_disk_fallthrough` lets callers fetch directly from the source instead of waiting on disk.

## Start here

- [Quick start](quick-start.md): create a cache, share I/O queues, and check platform requirements.
- [Disk I/O](ssd-design.md): read priority, write pacing, source fall-through, and 1-MiB chunk writes.
- [Memory and concurrency](memory-and-concurrency.md): aligned buffer reuse, sharded memory storage, and shared concurrent work.
- [Eviction and admission](eviction.md): cost-aware scoring, admission filters, access history, and tuning.
- [Observability](observability.md): `mixtrics` metrics, recovery logs, and access-trace capture for replay.
- [Architecture explorer](pathname:///architecture.html) · [I/O queue explorer](pathname:///queues.html): interactive walkthroughs of the internals.
- [API reference](https://docs.rs/feuer) · [crates.io](https://crates.io/crates/feuer) · [Source code](https://github.com/PSeitz/feuer).
