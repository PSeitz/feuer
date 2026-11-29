---
title: Observability
sidebar_position: 6
---

Feuer exposes metrics through [`mixtrics`](https://crates.io/crates/mixtrics),
recovery logs through [`tracing`](https://crates.io/crates/tracing), and
lightweight access-trace capture for offline cache replay.

## Metrics

Pass a `mixtrics::metrics::BoxedRegistry` to `.with_metrics(...)` when opening a
cache. The application owns the registry and installs its exporter (such as
Prometheus or OpenTelemetry):

```rust
use mixtrics::{
    metrics::BoxedRegistry,
    registry::prometheus::PrometheusMetricsRegistry,
};

let prometheus_registry = prometheus::Registry::new();
let metrics_registry: BoxedRegistry =
    Box::new(PrometheusMetricsRegistry::new(prometheus_registry.clone()));

let cache = feuer::Cache::builder()
    .memory_capacity(64 << 20)
    .with_metrics(&metrics_registry)
    .open()?;
```

All labels have fixed, low-cardinality values. Object keys, paths, and cache
names are never used as labels. Multiple caches registered with the same
registry aggregate their counters and gauges. Use separate registries when
caches must be tracked independently.

### Core metric families

| Metric | Type | What it tracks |
| --- | --- | --- |
| `feuer_lookup_total` | Counter | Completed lookups by `outcome` (`memory_hit`, `disk_hit`, `callback`, `callback_error`, `miss`) |
| `feuer_lookup_duration_seconds` | Histogram | Latency of successful `disk_hit` and `callback` lookups bucketed by payload `size_range` |
| `feuer_lookup_bytes_total` | Counter | Returned payload bytes by `source` (`memory`, `disk`, `callback`) |
| `feuer_admission_filter_total` | Counter | Predicate decisions by `tier` (`memory`, `disk`) and `outcome` (`accepted`, `rejected`) |
| `feuer_disk_lookup_total` | Counter | Disk lookup outcomes (`hit`, `absent`, `io_error`, `checksum_failed`, `fallthrough`) |
| `feuer_disk_chunks` | Gauge | 1-MiB chunks by `state` (`free`, `allocated`) |
| `feuer_disk_payload_bytes` | Gauge | Indexed payload bytes on disk, excluding padding and metadata |
| `feuer_disk_batch_bytes_total` | Counter | Written `payload` vs. `chunk` bytes for measuring packing efficiency |

For the complete metric reference — including memory eviction, buffer pools,
disk write queues, and read queue waits — see
[`metrics.md`](https://github.com/PSeitz/feuer/blob/main/metrics.md).

## Recovery logs

Enable `feuer::storage=info` in your `tracing` subscriber to log disk metadata
recovery summaries when a cache opens.

## Access traces and offline replay

You can record production cache traffic and replay it offline to evaluate
capacities, eviction scorers, and admission filters without guessing.

Register an async delivery callback with `.with_trace(...)` before sharing the
cache:

```rust
let cache = feuer::Cache::builder()
    .memory_capacity(64 << 20)
    .open()?
    .with_trace(|package: bytes::Bytes| async move {
        // Persist the uncompressed FETR v1 package.
        persist_package(package).await
    });
```

- Each lookup emits a request-start event and an outcome event (41 bytes each)
  containing the 128-bit key hash and payload length without payload bytes.
- A background task batches events into 8-MiB `FETR v1` packages and delivers
  them serially. Events are dropped if the 65,536-event queue fills, so slow
  storage never delays lookups.
- Key hashes can still identify objects, so treat trace files as sensitive.
- Dropping all cache handles triggers delivery of the remaining events without
  waiting. Wait for your delivery callback to finish before shutting down the
  runtime.

See [`trace_to_disk.rs`](https://github.com/PSeitz/feuer/blob/main/feuer/examples/trace_to_disk.rs)
for a complete persistence example,
[`access-trace.md`](https://github.com/PSeitz/feuer/blob/main/access-trace.md)
for the binary `FETR v1` specification, and
[`feuer-replay`](https://github.com/PSeitz/feuer/blob/main/feuer-replay/README.md)
for replaying recorded traces.
