---
title: Eviction and admission
sidebar_position: 5
---

Feuer evicts objects to minimize expected future retrieval cost within each
tier's capacity. Both memory and disk sample eligible entries and evict the
lowest-scoring candidate.

## Retention scoring

Each tier scores objects using decayed past request counts and payload length.
Both tiers see total request demand regardless of what the other tier currently
holds, so disk keeps objects that are valuable as a fallback even while memory
serves them.

Costs can represent latency, bandwidth, CPU time, or monetary cost in one
consistent unit.

### Fetch cost (default)

`FetchCostScorer` models the cost of fetching an object again and treats cache
reads as free:

```text
fetch_cost = cost_per_request + payload_len × cost_per_byte
score = decayed_request_count × fetch_cost / max(payload_len, 1)
```

Defaults are `cost_per_request = 0` and `cost_per_byte = 1`, where payload size
cancels out for nonempty objects and scoring reduces to decayed request
frequency. Setting a positive `cost_per_request` favors smaller objects at equal
demand because each request avoids a fixed round-trip or API charge:

```rust
use std::sync::Arc;
use feuer::{Cache, FetchCostScorer};

let scorer = Arc::new(FetchCostScorer {
    cost_per_request: 256_000.0,
    cost_per_byte: 1.0,
});

let cache = Cache::builder()
    .memory_capacity(64 << 20)
    .disk_capacity(1 << 30)
    .with_memory_retention_scorer(scorer.clone())
    .with_disk_retention_scorer(scorer)
    .open()?;
```

Memory and disk can use different scorers. Set the eviction candidate sample
size for both tiers with `.reclaim_sample_size(n)` (default `64`).

### Cache read savings

`CacheReadSavingsScorer` subtracts the cost of reading from the cache tier from
the fallback fetch cost:

```text
fallback_cost = fallback_cost_per_request + payload_len × fallback_cost_per_byte
cache_read_cost = cache_read_cost_per_request + payload_len × cache_read_cost_per_byte
score = decayed_request_count × (fallback_cost − cache_read_cost) / max(payload_len, 1)
```

Negative savings produce negative scores, prioritizing eviction when reading
from that cache tier costs more than fetching from the fallback.

### Custom scorers

Implement `RetentionScorer` when size-based formulas are insufficient, such as
per-object computation costs. A scorer receives the object's `ObjectKeyHash`,
payload length, and shared `ObjectAccessHistories`. Key external metadata with
`cache.hash_key(&key)` so identities match the cache's secret SipHash key.

Scoring runs concurrently under shard locks, so scorers must stay fast and
avoid I/O or cache re-entry.

## Admission filters

Caller-supplied predicates can independently accept or reject insertions into
memory and disk. Both default to accepting all objects.

```rust
let cache = feuer::Cache::builder()
    .memory_capacity(64 << 20)
    .disk_capacity(1 << 30)
    .with_memory_admission_filter(|_key, payload_len, _history| payload_len <= 1024 * 1024)
    .with_disk_admission_filter(|key, _payload_len, history| {
        history.decayed_request_count(key) > 1.5
    })
    .open()?;
```

- Each predicate receives the key hash, payload length, and request history.
- Memory rejection still allows disk admission.
- Memory filtering also applies to disk-hit promotions.
- Fetched bytes always return to the caller, and request history is still recorded.
- Filters run synchronously outside cache shard locks.

## Access history

Each started lookup records the key once in `feuer-historian` before checking
memory or disk. History is sharded across 64 independently locked maps with a
single atomic request clock providing exponential decay.

- **Half-life:** `262,144` requests by default (`.access_count_half_life(n)`).
- **Entry limit:** `10,000,000` entries per cache by default (`.history_entry_limit(n)`).
  A background thread checks the limit every second and trims the least recently
  requested keys to 90% of the limit. Setting the limit to `0` disables request
  history and its cleanup worker.
- History survives cache eviction until trimmed and is not persisted across restarts.

## Tuning and environment variables

`CacheBuilder::open()` reads these environment variables as defaults. Explicit
builder methods override them per cache. Values accept integers and size
suffixes such as `8KiB` or `1.5 GiB`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `FEUER_PAYLOAD_VERSION` | `0` | Application payload format version. Changing it clears previous disk entries on open. |
| `FEUER_MEMORY_SHARD_COUNT` | `max(1, memory_capacity / 8 GiB)` | Memory cache shard count. |
| `FEUER_RECLAIM_SAMPLE_SIZE` | `64` | Eviction candidates sampled per reclaim. |
| `FEUER_ACCESS_COUNT_HALF_LIFE` | `262144` | Requests across keys before demand weight halves. |
| `FEUER_HISTORY_ENTRY_LIMIT` | `10000000` | History entry cleanup threshold. `0` disables history. |
