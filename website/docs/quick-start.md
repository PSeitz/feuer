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

Opening is synchronous and blocks until metadata recovery completes. Disk caching requires Linux, an entered Tokio runtime for background workers, `io_uring`, and a filesystem supporting `O_DIRECT` and `STATX_DIOALIGN`. Container security policies and host settings must permit `io_uring`. Each cache needs its own backing file, which is exclusively locked while open.

To fall back to the source when disk reads are congested, use `get_or_fetch_with_disk_fallthrough`. This lets network bandwidth absorb bursts instead of queuing behind a saturated SSD.

## Object identity and recovery

Lookups accept any borrowed `Hash` key, including strings, tuples, and structs. Feuer hashes keys with SipHash-1-3-128 using a random per-cache secret key persisted in the disk file, and stores only hashes without full-key comparison.

- Use a new key whenever an object's bytes change. Feuer has no invalidation API.
- Bump `.payload_version(n)` (or `FEUER_PAYLOAD_VERSION`) when changing your payload encoding or key `Hash` encoding.
- Treat cached data as disposable. Disk writes and recovery are best-effort, so your source must remain able to supply objects after eviction or a restart.

See [Disk I/O](ssd-design.md), [Eviction and admission](eviction.md), the [API reference](https://docs.rs/feuer), and the [project README](https://github.com/PSeitz/feuer#runtime-requirements).
