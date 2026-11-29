---
title: Memory and concurrency
sidebar_position: 4
---

Feuer's memory tier and request-coalescing layer avoid redundant allocations,
copies, and duplicate I/O across concurrent callers.

## Reuse aligned buffers

Direct I/O requires 4-KiB page-aligned buffers. Feuer reuses aligned
allocations across fixed size buckets (4 KiB up to 64 MiB, plus larger
allocations) through the memory cache's `BufferPool`, avoiding repeated
allocation and page faults on the read path.

Cached objects and idle buffers share the memory cache's byte budget. When new
entries need space, idle buffers are freed alongside eviction.

Callers can also request a pooled `AlignedBuffer` via `cache.allocate_buffer()`,
fill it directly from a download or computation, and hand it to Feuer without
copying the payload.

## Sharded memory storage

The memory cache splits capacity across independently locked shards selected by
object key hash. The default shard count is `max(1, memory_capacity / 8 GiB)`
and can be overridden with `.memory_shard_count(n)` or
`FEUER_MEMORY_SHARD_COUNT`.

Lookups return a `Bytes` handle backed by the cached allocation without copying
payload bytes or holding a shard lock after the lookup returns. Each shard
evicts locally against its share of the budget before admitting new entries.

## Share concurrent work

When multiple callers request the same object concurrently, Feuer shares the
in-flight disk read or source fetch across them.

```text
Caller A ─┐
Caller B ─┼─ same object ── one disk read or source fetch
Caller C ─┘                         │
                              shared result
```

For `get_or_fetch`, callers share work when the key and callback error type
match. Any waiter can drive the shared future. Cancelling one caller preserves
it for the remaining waiters, and dropping the last waiter cancels it. Callbacks
must be interchangeable because one caller's callback may supply the result for
all concurrent waiters.
