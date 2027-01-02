# S1 Protocol Precursor Experiment

Scope: Phase 0 P00-01b/S1 exploration informing P01-02a, owned by the system
boundary. This is a disposable codec/ownership candidate, not a Phase 1 production
ABI, source registry, compiler, or qualified transport. The canonical ledger is
unchanged; its dependencies and qualification gates remain unmet.

## Candidate Wire Format

One complete frame; no streaming decoder. All multi-byte integers are unsigned
little-endian. The 16-byte header contains:

| Offset | Width | Value                             |
| ------ | ----- | --------------------------------- |
| 0      | 4     | ASCII `S1PX`                      |
| 4      | 1     | Candidate version `1`             |
| 5      | 1     | Kind `1` requests or `2` outcomes |
| 6      | 2     | Reserved, must be zero            |
| 8      | 4     | UTF-8 metadata byte length        |
| 12     | 4     | Binary payload byte length        |

Metadata immediately follows: JSON tuple `[[owner, session, generation], entries]`.
Every entry is `[index, tag, detail, byteLength]`; payload segments follow in that
same order with no padding. JSON uses only arrays, strings, integers and null.
Strict structured validation rejects object-shaped metadata, extra slots, unknown
tags, malformed Unicode and invalid integers. No object keys exist to duplicate.
Encoding uses `JSON.stringify`, decoding uses `JSON.parse` and fatal UTF-8 decoding;
accepted JSON whitespace/escape variants are not promised canonical identities.

Request tags are `request`, with nonempty opaque source-label detail. Labels are
not registered SourceIds and do not establish origin or byte identity. Outcomes
are `ok` with null detail and arbitrary bytes, `error` with nonempty diagnostic
text and no bytes, or `cancelled` with null detail and no bytes. This reduced
outcome carrier is not the full CONTRACTS Diagnostic/CompileProduct schema.
Indices must be exactly `0..count-1`; callers supply the expected kind, epoch and
request count. Omissions, duplicates, reordering and count mismatches fail, rather
than shifting neighboring results. All three epoch parts compare by exact string
equality; foreign owners/sessions and stale generations fail. These strings are
not authentication, globally unique identities, live-generation checks, or handles.

## Experimental Limits And Ownership

- At most 32 items, 262144 payload bytes per item, 1048576 combined payload bytes.
- Metadata at most 16384 UTF-8 bytes; each nonempty text field at most 4096 bytes.
- Maximum complete frame: 1064976 bytes. Reject truncation and trailing bytes.
- Empty request/outcome vectors are valid. Binary payload need not be UTF-8.
- Copy mutable non-shared Uint8Array views at synchronous admission using their
  exact byteOffset/byteLength. Retain only the private encoded frame. Each capture
  read returns a new owned frame; decoding returns independently owned payloads.
- SharedArrayBuffer-backed views are unsupported. Concurrent accessors/proxies,
  detachment during admission, transport queues and peak residency are not qualified.
- Optional counters record explicit payload copies/bytes on encode and decode,
  including zero-length copy operations, and full-frame copies/bytes on capture
  reads. They exclude metadata encoding, runtime allocations and transport copies;
  they are deterministic accounting, not a benchmark or zero-copy claim.

## Verification And Limits Of Evidence

Run only the local fixture, with no environment loading or project scripts:

```bash
bun test --no-env-file --config=./conformance/s1-protocol/bunfig.toml ./conformance/s1-protocol/protocol.test.ts
```

The asynchronous transport DOUBLE passes actual encoded request and response bytes
through this codec, but does not compile or parse source. It proves only codec
round trips, byte ownership, epoch checks and positional vectors. No Rust, napi,
worker process, compiler, reference scanner/codeparser substitute, pin, panic,
shutdown, performance, platform or S1 qualification evidence is claimed.

Remaining decisions before dependent production work: selected addon/worker and
cross-language vectors; full request/product/diagnostic schema and version
negotiation; owner-issued source/handle identity, lifetime and release rules;
cancellation and supersession coordination; bounded queues/backpressure and
residency accounting; fragmentation/recovery and transport-failure attribution;
reviewed numeric limits. No cryptography or hashes are evaluated here.