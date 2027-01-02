import { expect, test } from "bun:test";

const api = () => import("./protocol");
const epoch = ["host", "session", "generation"] as const;
const bytes = (...values: number[]) => new Uint8Array(values);
const request = (index = 0) => [index, "request", "source", bytes(1, 2)] as const;
const cost = () => ({ payloadCopies: 0, payloadBytes: 0, frameCopies: 0, frameBytes: 0 });

for (const position of [0, 1, 2]) {
  test(`reject sparse epoch slot ${position} at admission and decode`, async () => {
    const { encodeFrame, captureBatch, decodeFrame } = await api();
    const sparse: unknown[] = [...epoch];
    delete sparse[position];
    const frame = encodeFrame(1, epoch, []);
    expect(() => encodeFrame(1, sparse, [])).toThrow();
    expect(() => captureBatch(sparse, [])).toThrow();
    expect(() => decodeFrame(frame, 1, sparse, 0)).toThrow();
  });

  test(`reject inherited epoch slot ${position}`, async () => {
    const { encodeFrame, captureBatch, decodeFrame } = await api();
    const inherited: unknown[] = [...epoch];
    delete inherited[position];
    Object.setPrototypeOf(inherited, [...epoch]);
    const frame = encodeFrame(1, epoch, []);
    expect(() => encodeFrame(1, inherited, [])).toThrow();
    expect(() => captureBatch(inherited, [])).toThrow();
    expect(() => decodeFrame(frame, 1, inherited, 0)).toThrow();
  });
}

for (const position of [0, 1, 2, "all"] as const) {
  test(`reject sparse entry vector ${position} before copying`, async () => {
    const { encodeFrame, captureBatch } = await api();
    const sparse: unknown[] =
      position === "all" ? new Array(1) : [request(0), request(1), request(2)];
    if (position !== "all") delete sparse[position];
    const counts = cost();
    expect(() => encodeFrame(1, epoch, sparse, counts)).toThrow();
    expect(() => captureBatch(epoch, sparse, counts)).toThrow();
    expect(counts).toEqual(cost());
  });
}

test("reject inherited entry vector slot", async () => {
  const { encodeFrame, captureBatch } = await api();
  const inherited: unknown[] = new Array(1);
  Object.setPrototypeOf(inherited, [request()]);
  expect(() => encodeFrame(1, epoch, inherited)).toThrow();
  expect(() => captureBatch(epoch, inherited)).toThrow();
});

for (const position of [0, 1, 2, 3]) {
  test(`reject sparse entry tuple slot ${position}`, async () => {
    const { encodeFrame, captureBatch } = await api();
    const sparse: unknown[] = [...request()];
    delete sparse[position];
    expect(() => encodeFrame(1, epoch, [sparse])).toThrow();
    expect(() => captureBatch(epoch, [sparse])).toThrow();
  });

  test(`reject inherited entry tuple slot ${position}`, async () => {
    const { encodeFrame, captureBatch } = await api();
    const inherited: unknown[] = [...request()];
    delete inherited[position];
    Object.setPrototypeOf(inherited, [...request()]);
    expect(() => encodeFrame(1, epoch, [inherited])).toThrow();
    expect(() => captureBatch(epoch, [inherited])).toThrow();
  });
}

test("decoder independently rejects serialized sparse envelopes, epochs and descriptors before copies", async () => {
  const { decodeFrame } = await api();
  const counts = cost();
  const metadata: unknown[][] = [];
  for (const position of [0, 1]) {
    const envelope: unknown[] = [epoch, []];
    delete envelope[position];
    metadata.push(envelope);
  }
  for (const position of [0, 1, 2]) {
    const sparse: unknown[] = [...epoch];
    delete sparse[position];
    metadata.push([sparse, []]);
  }
  metadata.push([epoch, new Array(1)]);
  for (const position of [0, 1, 2, 3]) {
    const descriptor: unknown[] = [0, "request", "source", 0];
    delete descriptor[position];
    metadata.push([epoch, [descriptor]]);
  }
  for (const value of metadata) {
    const entries = value[1];
    const expectedCount = Array.isArray(entries) ? entries.length : 0;
    expect(() => decodeFrame(raw(value, bytes()), 1, epoch, expectedCount, counts)).toThrow();
  }
  expect(counts).toEqual(cost());
});

test("dense Uint8Array and Buffer offset payloads remain unchanged", async () => {
  const { encodeFrame, decodeFrame } = await api();
  for (const backing of [bytes(99, 1, 2, 88), Buffer.from([99, 1, 2, 88])]) {
    const entries = [[0, "request", "source", backing.subarray(1, 3)]] as const;
    const counts = cost();
    const frame = encodeFrame(1, epoch, entries, counts);
    expect(decodeFrame(frame, 1, epoch, 1, counts)).toEqual([request()]);
    expect(backing).toEqual(
      backing instanceof Buffer ? Buffer.from([99, 1, 2, 88]) : bytes(99, 1, 2, 88),
    );
    expect(counts.payloadCopies).toBe(2);
    expect(counts.payloadBytes).toBe(4);
  }
});

function raw(metadata: unknown, payload = bytes(1, 2), kind = 1): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(metadata));
  const frame = new Uint8Array(16 + text.length + payload.length);
  frame.set(new TextEncoder().encode("S1PX"));
  const header = new DataView(frame.buffer);
  header.setUint8(4, 1);
  header.setUint8(5, kind);
  header.setUint32(8, text.length, true);
  header.setUint32(12, payload.length, true);
  frame.set(text, 16);
  frame.set(payload, 16 + text.length);
  return frame;
}

test("admission captures offset views and metadata before mutation", async () => {
  const { captureBatch, decodeFrame } = await api();
  const backing = bytes(99, 1, 2, 88);
  const mutableEpoch: string[] = [...epoch];
  const entry: [number, string, string, Uint8Array] = [
    0,
    "request",
    "source",
    backing.subarray(1, 3),
  ];
  const entries = [entry];
  const counts = cost();
  const capture = captureBatch(mutableEpoch, entries, counts);
  backing.fill(7);
  mutableEpoch[0] = "foreign";
  entry[2] = "changed";
  entries.length = 0;
  const first = capture.bytes();
  expect(decodeFrame(first, 1, epoch, 1)).toEqual([request()]);
  first.fill(0);
  expect(decodeFrame(capture.bytes(), 1, epoch, 1)).toEqual([request()]);
  expect(counts.payloadCopies).toBe(1);
  expect(counts.payloadBytes).toBe(2);
  expect(counts.frameCopies).toBe(2);
  expect(counts.frameBytes).toBe(first.length * 2);
});

test("Unicode metadata and arbitrary binary bytes round trip deterministically", async () => {
  const { encodeFrame, decodeFrame } = await api();
  const entries = [
    [0, "request", "src/\u96ea\ud83d\ude80?x=1&x=2", bytes(0, 255, 192, 128)],
  ] as const;
  const frame = encodeFrame(1, epoch, entries);
  expect(frame).toEqual(encodeFrame(1, epoch, entries));
  const padded = new Uint8Array(frame.length + 4);
  padded.set(frame, 2);
  const decoded = decodeFrame(padded.subarray(2, -2), 1, epoch, 1);
  padded.fill(0);
  expect(decoded).toEqual(entries);
});

test("Buffer-backed transport frames decode to owned payloads", async () => {
  const { encodeFrame, decodeFrame } = await api();
  const wire = Buffer.from(encodeFrame(1, epoch, [request()]));
  const decoded = decodeFrame(wire, 1, epoch, 1);
  wire.fill(0);
  expect(decoded).toEqual([request()]);
});

test("golden empty frame specifies exact little-endian header and tuple bytes", async () => {
  const { encodeFrame } = await api();
  const metadata = new TextEncoder().encode('[["o","s","g"],[]]');
  expect(metadata.length).toBe(18);
  expect(encodeFrame(1, ["o", "s", "g"], [])).toEqual(
    new Uint8Array([83, 49, 80, 88, 1, 1, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, ...metadata]),
  );
});

test("transport DOUBLE preserves mixed outcomes, not compiler semantics", async () => {
  const { captureBatch, encodeFrame, decodeFrame } = await api();
  const entries = [request(0), request(1), request(2)];
  const outcomes = [
    [0, "ok", null, bytes(9)],
    [1, "error", "E_EXPERIMENT: invalid input", bytes()],
    [2, "cancelled", null, bytes()],
  ] as const;
  const transportDouble = async (frame: Uint8Array) => {
    expect(decodeFrame(frame, 1, epoch, 3)).toEqual(entries);
    return encodeFrame(2, epoch, outcomes);
  };
  const response = await transportDouble(captureBatch(epoch, entries).bytes());
  const counts = cost();
  expect(decodeFrame(response, 2, epoch, 3, counts)).toEqual(outcomes);
  expect(counts.payloadCopies).toBe(3);
  expect(counts.payloadBytes).toBe(1);
});

test("empty batches have exactly zero outcomes", async () => {
  const { encodeFrame, decodeFrame } = await api();
  for (const kind of [1, 2] as const) {
    expect(decodeFrame(encodeFrame(kind, epoch, []), kind, epoch, 0)).toEqual([]);
  }
});

for (const changed of [
  ["other", "session", "generation"],
  ["host", "other", "generation"],
  ["host", "session", "old"],
]) {
  test(`reject foreign/stale epoch ${JSON.stringify(changed)}`, async () => {
    const { encodeFrame, decodeFrame } = await api();
    expect(() => decodeFrame(encodeFrame(1, changed, [request()]), 1, epoch, 1)).toThrow();
  });
}

for (const [name, mutate] of [
  [
    "magic",
    (frame: Uint8Array) => {
      frame[0] = 0;
    },
  ],
  [
    "version",
    (frame: Uint8Array) => {
      frame[4] = 2;
    },
  ],
  [
    "kind",
    (frame: Uint8Array) => {
      frame[5] = 3;
    },
  ],
  [
    "reserved",
    (frame: Uint8Array) => {
      frame[6] = 1;
    },
  ],
  [
    "metadata length",
    (frame: Uint8Array) => {
      new DataView(frame.buffer).setUint32(8, 0xffffffff, true);
    },
  ],
  [
    "payload length",
    (frame: Uint8Array) => {
      new DataView(frame.buffer).setUint32(12, 0xffffffff, true);
    },
  ],
  [
    "UTF8",
    (frame: Uint8Array) => {
      frame[16] = 255;
    },
  ],
  [
    "JSON",
    (frame: Uint8Array) => {
      frame[16] = 0;
    },
  ],
] as const) {
  test(`reject malformed header/metadata: ${name}`, async () => {
    const { encodeFrame, decodeFrame } = await api();
    const frame = encodeFrame(1, epoch, [request()]);
    mutate(frame);
    expect(() => decodeFrame(frame, 1, epoch, 1)).toThrow();
  });
}

for (const [name, metadata, payload] of [
  ["object instead of tuple", { epoch, entries: [] }, bytes()],
  ["extra envelope slot", [epoch, [], 0], bytes()],
  ["short epoch", [["host", "session"], []], bytes()],
  [
    "duplicate index",
    [
      epoch,
      [
        [0, "request", "a", 1],
        [0, "request", "b", 1],
      ],
    ],
    bytes(1, 2),
  ],
  ["negative index", [epoch, [[-1, "request", "a", 2]]], bytes(1, 2)],
  ["fractional index", [epoch, [[0.5, "request", "a", 2]]], bytes(1, 2)],
  [
    "wrong index order",
    [
      epoch,
      [
        [1, "request", "a", 1],
        [0, "request", "b", 1],
      ],
    ],
    bytes(1, 2),
  ],
  ["negative length", [epoch, [[0, "request", "a", -1]]], bytes(1, 2)],
  ["fractional length", [epoch, [[0, "request", "a", 1.5]]], bytes(1, 2)],
  ["wrong segment length", [epoch, [[0, "request", "a", 3]]], bytes(1, 2)],
  ["unclaimed bytes", [epoch, [[0, "request", "a", 1]]], bytes(1, 2)],
  ["extra entry slot", [epoch, [[0, "request", "a", 2, 0]]], bytes(1, 2)],
  ["unknown tag", [epoch, [[0, "unknown", "a", 2]]], bytes(1, 2)],
  ["wrong detail type", [epoch, [[0, "request", {}, 2]]], bytes(1, 2)],
] as const) {
  test(`reject malformed tuples: ${name}`, async () => {
    const { decodeFrame } = await api();
    const expectedCount =
      Array.isArray(metadata) && Array.isArray(metadata[1]) ? metadata[1].length : 1;
    expect(() => decodeFrame(raw(metadata, payload), 1, epoch, expectedCount)).toThrow();
    if (name.includes("index")) {
      expect(() => decodeFrame(raw(metadata, payload), 1, epoch, expectedCount)).toThrow(
        "positional index",
      );
    }
  });
}

test("reject truncated, trailing, wrong-kind and wrong-count frames", async () => {
  const { encodeFrame, decodeFrame } = await api();
  const frame = encodeFrame(1, epoch, [request()]);
  for (const invalid of [
    frame.subarray(0, 15),
    frame.subarray(0, -1),
    new Uint8Array([...frame, 0]),
  ]) {
    expect(() => decodeFrame(invalid, 1, epoch, 1)).toThrow();
  }
  expect(() => decodeFrame(frame, 2, epoch, 1)).toThrow();
  for (const count of [0, 2, -1, 0.5, 33])
    expect(() => decodeFrame(frame, 1, epoch, count)).toThrow();
});

test("reject invalid outcome states, omissions and reordering", async () => {
  const { decodeFrame } = await api();
  for (const entry of [
    [0, "ok", "error", 0],
    [0, "error", null, 0],
    [0, "error", "", 0],
    [0, "cancelled", null, 1],
    [0, "request", "a", 0],
  ]) {
    expect(() => decodeFrame(raw([epoch, [entry]], bytes(), 2), 2, epoch, 1)).toThrow();
  }
  expect(() =>
    decodeFrame(
      raw(
        [
          epoch,
          [
            [1, "ok", null, 0],
            [0, "cancelled", null, 0],
          ],
        ],
        bytes(),
        2,
      ),
      2,
      epoch,
      2,
    ),
  ).toThrow();
  expect(() => decodeFrame(raw([epoch, [[0, "ok", null, 0]]], bytes(), 2), 2, epoch, 2)).toThrow();
});

test("enforce candidate count, text, metadata, item and aggregate limits", async () => {
  const { encodeFrame, decodeFrame, limits } = await api();
  expect(() =>
    encodeFrame(
      1,
      epoch,
      Array.from({ length: limits.items + 1 }, (_, index) => request(index)),
    ),
  ).toThrow();
  expect(() =>
    decodeFrame(
      raw(
        [epoch, Array.from({ length: limits.items + 1 }, (_, index) => [index, "request", "a", 0])],
        bytes(),
      ),
      1,
      epoch,
      limits.items,
    ),
  ).toThrow();
  expect(() =>
    encodeFrame(1, epoch, [[0, "request", "a", new Uint8Array(limits.itemBytes + 1)]]),
  ).toThrow();
  expect(() =>
    encodeFrame(1, epoch, [[0, "request", "a".repeat(limits.textBytes + 1), bytes()]]),
  ).toThrow();
  expect(() =>
    encodeFrame(
      1,
      epoch,
      Array.from({ length: 5 }, (_, index) => [
        index,
        "request",
        "a",
        new Uint8Array(limits.itemBytes),
      ]),
    ),
  ).toThrow();
  expect(() =>
    encodeFrame(
      1,
      epoch,
      Array.from({ length: 5 }, (_, index) => [
        index,
        "request",
        "a".repeat(limits.textBytes),
        bytes(),
      ]),
    ),
  ).toThrow();
  const atLimit = Array.from(
    { length: 4 },
    (_, index) => [index, "request", "a", new Uint8Array(limits.itemBytes)] as const,
  );
  expect(decodeFrame(encodeFrame(1, epoch, atLimit), 1, epoch, 4)).toEqual(atLimit);
});

test("decoder independently enforces byte limits before payload copies", async () => {
  const { encodeFrame, decodeFrame, limits } = await api();
  const counts = cost();
  const hugeItem = new Uint8Array(limits.itemBytes + 1);
  expect(() =>
    decodeFrame(
      raw([epoch, [[0, "request", "a", hugeItem.length]]], hugeItem),
      1,
      epoch,
      1,
      counts,
    ),
  ).toThrow("item length/limit");
  const hugePayload = new Uint8Array(limits.payloadBytes + 1);
  expect(() =>
    decodeFrame(
      raw([epoch, [[0, "request", "a", hugePayload.length]]], hugePayload),
      1,
      epoch,
      1,
      counts,
    ),
  ).toThrow("frame length/limit");
  const hugeMetadata = [
    epoch,
    Array.from({ length: 5 }, (_, index) => [index, "request", "a".repeat(limits.textBytes), 0]),
  ];
  expect(() => decodeFrame(raw(hugeMetadata, bytes()), 1, epoch, 5, counts)).toThrow(
    "frame length/limit",
  );
  expect(() =>
    decodeFrame(
      raw([epoch, [[0, "request", "\u96ea".repeat(1366), 0]]], bytes()),
      1,
      epoch,
      1,
      counts,
    ),
  ).toThrow("text UTF8/limit");
  expect(counts.payloadCopies).toBe(0);
  const fullCount = Array.from(
    { length: limits.items },
    (_, index) => [index, "request", "a", bytes()] as const,
  );
  expect(decodeFrame(encodeFrame(1, epoch, fullCount), 1, epoch, limits.items)).toEqual(fullCount);
});

test("reject shared mutable buffers and malformed local inputs", async () => {
  const { encodeFrame, decodeFrame } = await api();
  expect(() =>
    encodeFrame(1, epoch, [[0, "request", "a", new Uint8Array(new SharedArrayBuffer(2))]]),
  ).toThrow();
  expect(() => encodeFrame(1, epoch, [[0, "request", "\ud800", bytes()]])).toThrow();
  expect(() =>
    decodeFrame(raw([epoch, [[0, "request", "\ud800", 0]]], bytes()), 1, epoch, 1),
  ).toThrow();
  expect(() => encodeFrame(1, ["", "session", "generation"], [request()])).toThrow();
  expect(() => encodeFrame(1, epoch, [[1, "request", "a", bytes()]])).toThrow();
  expect(() => encodeFrame(2, epoch, [[0, "error", null, bytes()]])).toThrow();
});
