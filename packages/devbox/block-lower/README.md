# Read-only block lower

This process serves the files the disk chain's deltas hold as blocks (D55,
D63). A save sends a large file changed in place as the 16 KiB blocks that
changed since the last save. At a recovery, every layer is a lazy squashfs
mount; each delta's `tree/` is an overlay lower and this mount sits above them
all. It serves a file whose newest version is a block record, reading each
block from the newest layer that holds it, down to the file's last whole copy
in a layer's `tree/` or the base. A file a newer layer replaced or removed is
not served here, so the overlay reads that layer instead.

```sh
devbox-block-lower --base <dir> --layer <oldest> ... --layer <newest> --mount <dir> --stats <file>
```

Each `--layer` is a delta's mount: `tree/`, and `.devbox-delta/manifest.json`
(`v: 4`, one record per file: path, size, mode, owner, mtime and its index),
the index files and `chunks/<first two hex digits>/<sha256>`. Every layer and the base must be squashfuse
mounts. Startup reads only the manifests and probes the newer layers' trees
for the records' paths.

Build: `cargo build --release --locked`. Test: `cargo test --locked`.
The tools stage uses the pinned Rust Alpine builder to produce a static musl
binary for the official trixie base. It also builds the deterministic offline
tools tarball pinned in `upstream.json` (D66), in a container on this machine's
Docker. The same tree gives the same bytes (2026-12-23):

```sh
bun scripts/devbox-tools.ts build
```

The golden installs that tarball into a real `cloudflare/debian-trixie`
container and snapshots it. The tarball pins the CLI's own Bun (a test holds the
two equal); the host's test runtime does not change a container's tools.

## Format and reads

`over.index` names `.devbox-delta/<sha256>`, a file in the same delta image.
`over.root` authenticates its root page; `over.count` is the number of overrides.
Each 128-byte page occupies the rank of its block offset in ascending order:

| Bytes | Field |
| --- | --- |
| 0 to 7 | Block byte offset, unsigned little-endian |
| 8 | 1 = chunk, 2 = hole |
| 9 to 15 | Zero |
| 16 to 47 | Chunk SHA-256, or zero for a hole |
| 48 to 79 | Left child SHA-256, or zero for an empty subtree |
| 80 to 111 | Right child SHA-256, or zero for an empty subtree |
| 112 to 127 | Zero |

A subtree of ranks `[lo,hi)` has its root at `floor((lo+hi)/2)`. Its children
occupy `[lo,mid)` and `[mid+1,hi)`. Each lookup halves that interval and reads
at most `ceil(log2(k+1))` pages. Count zero uses SHA-256 of the empty string for
both digests and an empty index file. The whole-file digest names the artifact;
the root hash authenticates demand reads without scanning that artifact.

The producer validates every offset. The reader validates the authenticated
search path: source tags, padding, child shape, aligned strictly increasing
offset bounds, page digests, chunk lengths and chunk digests. It detects
off-path corruption when that path is demanded, not by scanning at attach.
Corruption returns EIO, including errors in an index for an otherwise absent
override. An authenticated missing override reads the same range of the layer
below, zero-extended past that version's EOF; a record with no earlier version
beneath it is EIO, never zeros. A hole is all zero. The declared file size clips every response.
All source paths resolve beneath anchored directory descriptors with no symlink
following. Namespace conflicts, hostile names and unsupported metadata fail
before the mount; an absent source chunk never becomes base fallback.

Namespace tables are byte-radix trees: each branching table has at most 256
entries, and path lengths are platform-bounded. Startup does not sort an
unbounded set of names or depend on hash-table collision behaviour. It visits
only the manifests' records and constructs their ancestor directories, whose
attributes come from the newest layer holding each one.

## Concurrency and overlay semantics

`fuser::mount2` runs one request loop. A request finishes before the next request
changes the metrics or resolves data; there is no callback bitmap or write
interception. The kernel may cache immutable read pages. Reads never enumerate
chunks and hold at most one 16 KiB chunk plus the requested output buffer.
The stats file outside the mounted tree counts actual source payload bytes and
index pages; its initial payload count is zero.

This filesystem is a read-only lower beneath fuse-overlayfs with a plain upper.
Opening a restored file for writing makes fuse-overlayfs copy up that complete
file before returning the writable descriptor. That copy is file-local and is
off the storage attach path. It can happen during subsequent service startup:
neither service startup nor total hook latency has a size-independent bound.

No mmap mode is refused. Read-only mappings use the kernel's cached FUSE IO;
writable mappings belong to the copied-up plain inode. The kernel's
[FUSE IO modes](https://docs.kernel.org/filesystems/fuse/fuse-io.html) describe
cached IO, mmap, and writeback. A mapped inode can survive descriptor close;
[MS_SYNC](https://man7.org/linux/man-pages/man2/msync.2.html) is a completed
barrier, not a promise made by a later callback. This lower does not solve
checkpointing unsynced upper mappings. The relevant overlay path is
[fuse-overlayfs 1.7.1 `ovl_do_open` → `get_node_up` → `copyup`](https://github.com/containers/fuse-overlayfs/blob/v1.7.1/main.c#L2951).

Cloudflare documents derived images in its
[Sandbox Dockerfile reference](https://developers.cloudflare.com/sandbox/configuration/dockerfile/)
and [Containers image management](https://developers.cloudflare.com/containers/guides/image-management/)
(both read 2026-09-13, last updated 2026-08-28). Keep the upstream entrypoint
and SDK/image version matched. The derived image also adds `devbox-squashfuse`,
the low-level driver built from digest-pinned upstream squashfuse 0.1.103.
On 2026-09-13 the real-tools test found that the image's high-level driver
reported inode 7 and inode 5 for two names of one hardlink (both nlink 2).
`use_ino` made its directories disappear. The low-level driver preserves the
hardlink identity and passes the same assertion without copying whole files.
Mounts set both `fsname=<archive>` and `subtype=squashfuse`: the default source
name `squashfuse` is not an archive identity.
