use std::{
    pin::pin,
    task::{Context, Poll, Waker},
};
use tempfile::tempdir;
use tokio::runtime::Handle;

use super::*;
use crate::test_metrics::{registry, value};

/// Memory-only operations with immediately ready callbacks complete without an executor.
fn ready<T>(future: impl Future<Output = T>) -> T {
    match pin!(future).poll(&mut Context::from_waker(Waker::noop())) {
        Poll::Ready(value) => value,
        Poll::Pending => panic!("memory-only operation unexpectedly yielded"),
    }
}

#[test]
fn builder_validates_settings_at_open_before_creating_files() {
    let directory = tempdir().unwrap();
    let unused_directory = directory.path().join("unused");
    for (builder, expected) in [
        (
            Cache::builder().file_name("../objects"),
            CacheConfigError::InvalidFileName,
        ),
        (
            Cache::builder().access_count_half_life(0),
            CacheConfigError::InvalidAccessCountHalfLife,
        ),
        (
            Cache::builder().reclaim_sample_size(0),
            CacheConfigError::InvalidReclaimSampleSize,
        ),
    ] {
        let error = builder
            .directory(&unused_directory)
            .disk_capacity(4 << 20)
            .open()
            .unwrap_err();
        assert!(matches!(error, CacheOpenError::Config(actual) if actual == expected));
        assert!(!unused_directory.exists());
    }
}

#[test]
fn memory_only_builder_and_lookups_need_no_runtime() {
    assert!(Handle::try_current().is_err());
    for scorer_overrides in 0..3 {
        let directory = tempdir().unwrap();
        let unused_directory = directory.path().join("unused");
        let (registry, backend) = registry();
        let scorer = Arc::new(FetchCostScorer::default());
        let builder = Cache::builder()
            .memory_capacity(1 << 20)
            .directory(&unused_directory)
            .with_metrics(&backend);
        let builder = match scorer_overrides {
            0 => builder,
            1 => builder.with_memory_retention_scorer(scorer),
            _ => builder
                .with_memory_retention_scorer(scorer.clone())
                .with_disk_retention_scorer(scorer),
        };
        let cache = builder.open().unwrap();
        assert_eq!(
            ready(cache.get_or_fetch("failed", || async { Err::<Bytes, _>("source failed") })),
            Err(GetOrFetchError::Callback("source failed"))
        );
        let bytes =
            ready(cache.get_or_fetch("object", || async { Ok::<_, &str>(Bytes::from_static(b"payload")) })).unwrap();
        assert_eq!(ready(cache.clone().get("object")), Some(bytes));
        assert_eq!(ready(cache.get("missing")), None);
        for outcome in ["callback", "callback_error", "memory_hit", "miss"] {
            assert_eq!(value(&registry, "feuer_lookup_total", &[("outcome", outcome)]), 1.0);
        }
        assert_eq!(cache.inner.memory.access_histories().request_count(), 4);
        assert!(!unused_directory.exists());
    }
}

#[test]
fn zero_history_entry_limit_preserves_caching() {
    let cache = Cache::builder()
        .memory_capacity(1 << 20)
        .history_entry_limit(0)
        .open()
        .unwrap();
    assert_eq!(cache.config().history_entry_limit(), 0);
    let payload = Bytes::from_static(b"payload");
    assert_eq!(
        ready(cache.get_or_fetch("object", || async { Ok::<_, &str>(Bytes::from_static(b"payload")) })).unwrap(),
        payload
    );
    assert_eq!(ready(cache.get("object")), Some(payload));
    let histories = cache.inner.memory.access_histories();
    assert_eq!(histories.request_count(), 0);
    assert_eq!(histories.decayed_request_count(&cache.hash_key("object")), 0.0);
}

#[test]
fn memory_only_history_cleanup_preserves_cached_payloads_without_a_runtime() {
    assert!(Handle::try_current().is_err());
    let cache = Cache::builder()
        .memory_capacity(1 << 20)
        .history_entry_limit(1)
        .open()
        .unwrap();
    let histories = cache.inner.memory.access_histories();
    for key in ["old", "new"] {
        ready(cache.get_or_fetch(key, || async { Ok::<_, &str>(Bytes::from_static(b"payload")) })).unwrap();
    }
    let old = cache.hash_key("old");
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    while histories.decayed_request_count(&old) != 0.0 {
        assert!(std::time::Instant::now() < deadline, "history cleanup did not finish");
        std::thread::sleep(std::time::Duration::from_millis(1));
    }
    assert_eq!(histories.decayed_request_count(&cache.hash_key("new")), 1.0);
    assert_eq!(cache.inner.memory.get(&old), Some(Bytes::from_static(b"payload")));
}

#[test]
fn memory_only_builder_preserves_retention_scorer() {
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[derive(Default)]
    struct ScoredEntries(AtomicUsize);

    impl RetentionScorer for ScoredEntries {
        fn score(&self, _: &ObjectKeyHash, _: u64, _: &ObjectAccessHistories) -> f64 {
            self.0.fetch_add(1, Ordering::Relaxed);
            1.0
        }
    }

    let scorer = Arc::new(ScoredEntries::default());
    let cache = Cache::builder()
        .memory_capacity(1)
        .with_memory_retention_scorer(scorer.clone())
        .with_disk_retention_scorer(scorer.clone())
        .open()
        .unwrap();
    // More entries than memory shards force eviction to consult the supplied scorer.
    for index in 0..65 {
        ready(cache.get_or_fetch(&index.to_string(), || async { Ok::<_, &str>(Bytes::from_static(b"x")) })).unwrap();
    }
    assert!(scorer.0.load(Ordering::Relaxed) > 0);
}

#[test]
fn zero_memory_capacity_disables_memory_caching_without_runtime() {
    use std::sync::atomic::{AtomicUsize, Ordering};

    assert!(Handle::try_current().is_err());
    let admission_calls = Arc::new(AtomicUsize::new(0));
    let admission_calls_clone = admission_calls.clone();
    let cache = Cache::builder()
        .with_memory_admission_filter(move |_, _, _| {
            admission_calls_clone.fetch_add(1, Ordering::Relaxed);
            true
        })
        .open()
        .unwrap();
    assert_eq!(cache.config().memory_capacity(), 0);
    assert_eq!(cache.config().disk_capacity(), 0);

    cache.insert("inserted", Bytes::from_static(b"payload"));
    assert_eq!(ready(cache.get("inserted")), None);

    let fetch_calls = Arc::new(AtomicUsize::new(0));
    for _ in 0..2 {
        let fetch_calls = fetch_calls.clone();
        let cache_clone = cache.clone();
        let bytes = ready(cache.get_or_fetch("fetched", move || async move {
            fetch_calls.fetch_add(1, Ordering::Relaxed);
            let mut buffer = cache_clone.allocate_buffer(7).unwrap();
            buffer.as_mut().copy_from_slice(b"payload");
            Ok::<_, &str>(buffer)
        }))
        .unwrap();
        assert_eq!(bytes, Bytes::from_static(b"payload"));
        drop(bytes);
    }
    assert_eq!(fetch_calls.load(Ordering::Relaxed), 2);
    assert_eq!(admission_calls.load(Ordering::Relaxed), 0);
    assert_eq!(ready(cache.get("fetched")), None);
    assert_eq!(cache.inner.memory.used_bytes(), 0);
    assert_eq!(cache.inner.memory.buffer_pool().idle_bytes(), 0);
}

#[tokio::test]
async fn zero_memory_capacity_shares_concurrent_fetches() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::sync::Notify;

    let cache = Cache::builder().open().unwrap();
    let fetch_calls = Arc::new(AtomicUsize::new(0));
    let started = Arc::new(Notify::new());
    let release = Arc::new(Notify::new());

    let first_cache = cache.clone();
    let first_calls = fetch_calls.clone();
    let first_started = started.clone();
    let first_release = release.clone();
    let first = tokio::spawn(async move {
        first_cache
            .get_or_fetch("shared", move || async move {
                first_calls.fetch_add(1, Ordering::Relaxed);
                first_started.notify_one();
                first_release.notified().await;
                Ok::<_, &str>(Bytes::from_static(b"payload"))
            })
            .await
            .unwrap()
    });
    started.notified().await;

    let second_cache = cache.clone();
    let second_calls = fetch_calls.clone();
    let second = tokio::spawn(async move {
        second_cache
            .get_or_fetch("shared", move || async move {
                second_calls.fetch_add(1, Ordering::Relaxed);
                Ok::<_, &str>(Bytes::from_static(b"other"))
            })
            .await
            .unwrap()
    });
    tokio::task::yield_now().await;
    release.notify_waiters();

    let (first_bytes, second_bytes) = tokio::join!(first, second);
    assert_eq!(first_bytes.unwrap(), Bytes::from_static(b"payload"));
    assert_eq!(second_bytes.unwrap(), Bytes::from_static(b"payload"));
    assert_eq!(fetch_calls.load(Ordering::Relaxed), 1);
    assert_eq!(cache.get("shared").await, None);
    assert_eq!(cache.inner.memory.used_bytes(), 0);
}

#[cfg(not(all(target_os = "linux", feature = "disk")))]
#[test]
fn nonzero_disk_capacity_is_rejected_without_runtime_or_files() {
    let directory = tempdir().unwrap();
    let unused_directory = directory.path().join("unused");
    for capacity in [1, 4 << 20] {
        let error = Cache::builder()
            .directory(&unused_directory)
            .disk_capacity(capacity)
            .memory_capacity(1 << 20)
            .open()
            .unwrap_err();
        assert!(matches!(
            error,
            CacheOpenError::Disk(DiskCacheError::UnsupportedPlatform)
        ));
        assert_eq!(
            error.to_string(),
            "disk caching requires Linux and the disk feature; set disk capacity to zero for memory-only operation"
        );
    }
    assert!(!unused_directory.exists());
}
