---
title: Quick start
sidebar_position: 2
---

## Add dependencies

Add `feuer` to `Cargo.toml`:

```toml
[dependencies]
feuer = "0.1"
bytes = "1"
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
```

The `disk` feature is enabled by default. Set `default-features = false` on `feuer` to exclude `feuer-storage` entirely, including on Linux.

## Create a memory cache

This example works on every supported platform:

```rust
use std::convert::Infallible;

use bytes::Bytes;
use feuer::Cache;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let cache = Cache::builder()
        .memory_capacity(64 * 1024 * 1024)
        .open()?;

    let bytes = cache
        .get_or_fetch("object-v1", || async {
            // Replace this with your download or computation.
            Ok::<_, Infallible>(Bytes::from_static(b"hello world"))
        })
        .await?;

    assert_eq!(bytes.as_ref(), b"hello world");
    Ok(())
}
```

Use `get` to check memory and disk without fetching from the source. Use `insert` to store immutable bytes synchronously without a lookup or Tokio runtime. Cloning a `Cache` shares its contents and in-flight work across tasks.

## Add disk caching on Linux

Set a disk capacity and backing directory when building the cache:

```rust
let cache = Cache::builder()
    .memory_capacity(64 * 1024 * 1024)
    .disk_capacity(1024 * 1024 * 1024)
    .directory("feuer_cache")
    .open()?;
```

Opening is synchronous and blocks until metadata recovery completes. Each cache needs its own backing file (set via `.file_name(...)` when sharing a directory), which is exclusively locked while open.

To fall back to the source when disk reads are congested, use `get_or_fetch_with_disk_fallthrough`.

### Share I/O queues across caches

Multiple caches on the same SSD can share one `IoQueues` instance so read permits, fall-through thresholds, and write pacing apply across the whole drive:

```rust
use feuer::{Cache, IoQueues, IoQueuesConfig};

let io_queues = IoQueues::with_config(IoQueuesConfig {
    fallthrough_waiters: 64,
})?;

let splits = Cache::builder()
    .directory("feuer_cache")
    .file_name("splits")
    .memory_capacity(64 << 20)
    .disk_capacity(2 << 30)
    .with_io_queues(io_queues.clone())
    .open()?;

let predicates = Cache::builder()
    .directory("feuer_cache")
    .file_name("predicates")
    .memory_capacity(32 << 20)
    .disk_capacity(1 << 30)
    .with_io_queues(io_queues)
    .open()?;
```

See the full [shared I/O queues example](https://github.com/PSeitz/feuer/blob/main/feuer/examples/shared_io_objects.rs).

## Platform support and requirements

Feuer requires Rust **1.91.0** or later (edition 2024).

| Capability | Linux | macOS | Windows |
| --- | :---: | :---: | :---: |
| Memory cache | Yes | Yes | Yes |
| Disk cache (`io_uring` + `O_DIRECT`) | Yes | — | — |

Disk caching requires Linux, an entered Tokio runtime for background workers, `io_uring`, and a filesystem supporting `O_DIRECT` and `STATX_DIOALIGN`. Container security policies and host settings must permit `io_uring`.

## Object identity and recovery

Lookups accept any borrowed `Hash` key, including strings, tuples, and structs. Feuer hashes keys with SipHash-1-3-128 using a random per-cache secret key persisted in the disk file, and stores only hashes without full-key comparison.

- Use a new key whenever an object's bytes change. Feuer has no invalidation API.
- Bump `.payload_version(n)` (or `FEUER_PAYLOAD_VERSION`) when changing your payload encoding or key `Hash` encoding.
- Treat cached data as disposable. Disk writes and recovery are best-effort, so your source must remain able to supply objects after eviction or a restart.

See [key hashing](https://github.com/PSeitz/feuer/blob/main/key-hashing.md), the [on-disk format](https://github.com/PSeitz/feuer/blob/main/format.md), [Disk I/O](ssd-design.md), [Eviction and admission](eviction.md), [Observability](observability.md), and the [API reference](https://docs.rs/feuer).
