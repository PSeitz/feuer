---
title: Disk I/O
sidebar_position: 3
---

The goal of Feuer's disk layer is to maximize utilization of resources.
If you pay for an SSD or network, you want to use it to the maximum. Anything else is wasted resources.

## Reads take precedence over writes

Writing to a disk cache only pays off by increasing future disk hits. When reads
are already maxing out the SSD, spending disk capacity on background writes to
raise the hit rate further is counterproductive: the drive cannot serve more
reads anyway, so extra writes only steal bandwidth and add latency to active
reads.

When reads leave headroom on the drive, writes should use that spare capacity to
keep the cache warm. Feuer shares `IoQueues` across caches with separate
`io_uring` rings and worker threads for reads and writes. When reads wait for
read-channel capacity, Feuer limits write
admission to 1 active write paced at 1 GiB/s. See the
[write-pacing benchmark appendix](#appendix-pacing-writes-under-read-pressure)
for the measurements behind those settings.

## Fall through to source when disk reads back up

Fall-through lets an application max out disk and network together instead of
queuing every request behind a saturated SSD. 

This way you can also utilize the different performance profiles of disk and network. 
Local NVMe SSDs are great for small random reads, while some network interfaces are much faster for large reads.

Since Feuer does not know the application's network bandwidth, it lets the application decide when to fall through to the source.
Also keep in mind that S3 GETs are not free, so you may want to limit fall-through to avoid unnecessary costs.

When waiting reads reach `IoQueuesConfig::fallthrough_waiters`,
Feuer notifies unchecked waiting callers that used
`get_or_fetch_with_disk_fallthrough` to run their fallthrough predicate.

For a real-world example, see
[Quickwit's storage cache](https://github.com/quickwit-oss/quickwit/blob/943b3177f975c63c98e9b5b88773f78d95913a83/quickwit/quickwit-storage/src/storage_cache/storage.rs#L98-L122),
which only falls through for large byte ranges (20 MB by default) and caps
concurrent fall-through downloads with a semaphore (32 by default).

See the [I/O queue explorer](pathname:///queues.html) for the full read,
fallthrough, and write-pacing pipeline.

## Batch small writes into 1-MiB chunks

Small writes waste NVMe bandwidth. In a sequential write-size test at QD1,
increasing request size from 4 KiB to 256 KiB raised throughput from 217 MB/s to
1,829 MB/s, where throughput plateaued through 1 MiB.

[Transfer-size results](https://github.com/PSeitz/feuer/blob/main/experiments/ssd/local-ssd-benchmark-20260919/RESULT.md)

Feuer decouples object size from disk-write size. Small objects are packed into
a shared buffer and flushed together as one 1-MiB payload write. Larger objects
reserve consecutive whole 1-MiB chunks so every entry's payload occupies one
contiguous disk byte range. Metadata lives in separate 1-MiB metadata chunks
organized into 4-KiB pages, leaving no metadata gaps inside payloads.

```text
Small objects share a chunk       A large object spans chunks
┌─────────────────────────┐      ┌───────────────────────────────┐
│ object A │ B │ object C │      │           object D            │
└─────────────────────────┘      └───────────────────────────────┘
          1 MiB                        consecutive chunks
```

Splitting 1-MiB writes into 64-KiB requests during mixed reads showed no
consistent read-throughput benefit in the tested workloads.

[Write-size comparison during reads](https://github.com/PSeitz/feuer/blob/main/experiments/ssd/local-ssd-write-chunks-20260926/RESULT.md)

## Reuse aligned read buffers

Direct I/O requires page-aligned buffers. Feuer reuses aligned allocations
through the memory cache's `BufferPool`, avoiding repeated allocation and page
faults on the read path.

Callers can also request a pooled `AlignedBuffer` via `cache.allocate_buffer()`,
fill it directly from a download or computation, and hand it to Feuer without
copying the payload.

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

## Appendix: Pacing writes under read pressure

Separate read and write concurrency limits alone are not enough to protect
reads. In a saturation benchmark on an EC2 `m8gd.8xlarge` local NVMe SSD (direct
I/O, Feuer's `DataFile`, 32 concurrent whole-read callers on an observed mixed
read-size distribution alongside continuous 1-MiB writers), cutting write
concurrency from eight down to one still consumed 90% of write throughput and
reduced read throughput by 35%:

- **Read-only:** 3,879 MB/s reads, 31.9 ms read p99.
- **1 unpaced writer:** 2,521 MB/s reads, 1,570 MB/s writes, 66.4 ms read p99.
- **8 unpaced writers:** 2,324 MB/s reads, 1,741 MB/s writes, 77.5 ms read p99.

Instead of relying on concurrency limits or halting writes unconditionally,
Feuer uses read-channel waits as a signal that reads are saturating the drive:

- When no reads wait for read-channel capacity, up to **8 writes** run unpaced.
- While reads wait for channel capacity — and for a **100 ms hold** after the
  last read wait clears — new writes wait for active writes to finish (**1
  active write**) and are paced to **1 GiB/s**.
- Active writes and retries finish normally, while queued writes remain in the
  write channel as backpressure.

The 100 ms hold keeps the policy effective across bursts. Without a hold,
read-channel waits clear briefly between bursts, leaving normal 8-write
admission active for 91–93% of the run and dropping read throughput by ~30% even
with a 128-MiB/s cap.

With the 100 ms hold enabled in the same `DataFile` benchmark (8 write callers):

| Write policy under read pressure | Read MB/s | Write MB/s | Read p95 ms | Read p99 ms |
|---|---:|---:|---:|---:|
| Read-only | 3,879 | 0 | 26.9 | 32.1 |
| Unrestricted (8 active writes) | 2,615 | 1,618 | 53.4 | 74.3 |
| 1 GiB/s cap + 100 ms hold | 3,879 | 928 | 27.1 | 37.0 |
| 4 GiB/s cap + 100 ms hold | 2,569 | 1,598 | 50.7 | 65.7 |

At 1 GiB/s, read throughput matched the read-only baseline and read p99 stayed
close to baseline (37.0 ms vs. 32.1 ms), while writes still sustained nearly
1 GB/s. Raising the cap to 4 GiB/s gave back the read protection.

These numbers measure sustained saturation on one NVMe drive class using a
logical read-size mix. Actual interference depends on request sizes, arrival
timing, and device behavior. You can test your own payload-size mix with the
[read/write storage benchmark](https://github.com/PSeitz/feuer/blob/main/feuer-storage/read-write-benchmark.md).
