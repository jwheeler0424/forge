export type Kind = 1 | 2;
export type Epoch = readonly [owner: string, session: string, generation: string];
export type Entry = readonly [
  index: number,
  tag: "request" | "ok" | "error" | "cancelled",
  detail: string | null,
  bytes: Uint8Array,
];
type Descriptor = [number, Entry[1], string | null, number];
type Metadata = [Epoch, Descriptor[]];
export type CopyCost = {
  payloadCopies: number;
  payloadBytes: number;
  frameCopies: number;
  frameBytes: number;
};
export const limits = Object.freeze({
  items: 32,
  textBytes: 4096,
  metadataBytes: 16384,
  itemBytes: 262144,
  payloadBytes: 1048576,
});
const headerBytes = 16;
const magic = [83, 49, 80, 88];
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function requireValid(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`S1 candidate: ${message}`);
}

function tuple(value: unknown, size: number): asserts value is unknown[] {
  requireValid(Array.isArray(value) && value.length === size, "tuple shape");
  for (let index = 0; index < size; index++) {
    requireValid(Object.hasOwn(value, index), "tuple slot");
  }
}

function text(value: unknown): asserts value is string {
  requireValid(
    typeof value === "string" && value.length > 0 && value.length <= limits.textBytes,
    "text shape/limit",
  );
  const encoded = encoder.encode(value);
  requireValid(
    encoded.length <= limits.textBytes && decoder.decode(encoded) === value,
    "text UTF8/limit",
  );
}

function validateEpoch(value: unknown): asserts value is Epoch {
  tuple(value, 3);
  for (let index = 0; index < 3; index++) text(value[index]);
}

function count(value: unknown): asserts value is number {
  requireValid(
    Number.isInteger(value) && Number(value) >= 0 && Number(value) <= limits.items,
    "count limit",
  );
}

function ownedInput(value: unknown): asserts value is Uint8Array {
  requireValid(
    value instanceof Uint8Array && value.buffer instanceof ArrayBuffer,
    "non-shared Uint8Array required",
  );
}

function validateMetadata(
  value: unknown,
  kind: Kind,
  expectedCount: number,
): asserts value is Metadata {
  tuple(value, 2);
  validateEpoch(value[0]);
  const entries = value[1];
  requireValid(Array.isArray(entries), "entry vector");
  count(entries.length);
  requireValid(entries.length === expectedCount, "result count");
  let total = 0;
  for (let index = 0; index < entries.length; index++) {
    requireValid(Object.hasOwn(entries, index), "entry slot");
    const entry: unknown = entries[index];
    tuple(entry, 4);
    requireValid(Number.isInteger(entry[0]) && entry[0] === index, "positional index");
    requireValid(
      Number.isInteger(entry[3]) && Number(entry[3]) >= 0 && Number(entry[3]) <= limits.itemBytes,
      "item length/limit",
    );
    total += Number(entry[3]);
    if (kind === 1) {
      requireValid(entry[1] === "request", "request tag");
      text(entry[2]);
    } else {
      requireValid(
        entry[1] === "ok" || entry[1] === "error" || entry[1] === "cancelled",
        "outcome tag",
      );
      if (entry[1] === "error") {
        text(entry[2]);
        requireValid(entry[3] === 0, "error payload");
      } else {
        requireValid(entry[2] === null, "unexpected diagnostic");
        requireValid(entry[1] !== "cancelled" || entry[3] === 0, "cancelled payload");
      }
    }
  }
  requireValid(total <= limits.payloadBytes, "aggregate payload limit");
}

export function encodeFrame(
  kind: Kind,
  epoch: unknown,
  entries: unknown,
  cost?: CopyCost,
): Uint8Array {
  requireValid(kind === 1 || kind === 2, "kind");
  validateEpoch(epoch);
  requireValid(Array.isArray(entries), "entry vector");
  count(entries.length);
  const payloads: Uint8Array[] = [];
  const descriptors: unknown[][] = [];
  for (let index = 0; index < entries.length; index++) {
    requireValid(Object.hasOwn(entries, index), "entry slot");
    const entry: unknown = entries[index];
    tuple(entry, 4);
    ownedInput(entry[3]);
    payloads.push(entry[3]);
    descriptors.push([entry[0], entry[1], entry[2], entry[3].byteLength]);
  }
  const metadata = [epoch, descriptors];
  validateMetadata(metadata, kind, entries.length);
  const encoded = encoder.encode(JSON.stringify(metadata));
  requireValid(encoded.length <= limits.metadataBytes, "metadata limit");
  const payloadLength = payloads.reduce((total, payload) => total + payload.byteLength, 0);
  const frame = new Uint8Array(headerBytes + encoded.length + payloadLength);
  frame.set(magic);
  const header = new DataView(frame.buffer);
  header.setUint8(4, 1);
  header.setUint8(5, kind);
  header.setUint32(8, encoded.length, true);
  header.setUint32(12, payloadLength, true);
  frame.set(encoded, headerBytes);
  let offset = headerBytes + encoded.length;
  for (const payload of payloads) {
    frame.set(payload, offset);
    offset += payload.byteLength;
    if (cost) {
      cost.payloadCopies++;
      cost.payloadBytes += payload.byteLength;
    }
  }
  return frame;
}

export function decodeFrame(
  frame: Uint8Array,
  kind: Kind,
  epoch: unknown,
  expectedCount: number,
  cost?: CopyCost,
): readonly Entry[] {
  ownedInput(frame);
  requireValid(kind === 1 || kind === 2, "kind");
  validateEpoch(epoch);
  count(expectedCount);
  requireValid(
    frame.byteLength >= headerBytes &&
      frame.byteLength <= headerBytes + limits.metadataBytes + limits.payloadBytes,
    "frame size",
  );
  const header = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  requireValid(
    magic.every((byte, index) => frame[index] === byte),
    "magic",
  );
  requireValid(header.getUint8(4) === 1, "version");
  requireValid(header.getUint8(5) === kind && header.getUint16(6, true) === 0, "kind/reserved");
  const metadataLength = header.getUint32(8, true);
  const payloadLength = header.getUint32(12, true);
  requireValid(
    metadataLength > 0 &&
      metadataLength <= limits.metadataBytes &&
      payloadLength <= limits.payloadBytes,
    "frame length/limit",
  );
  requireValid(
    headerBytes + metadataLength + payloadLength === frame.byteLength,
    "exact frame length",
  );
  const metadata: unknown = JSON.parse(
    decoder.decode(frame.subarray(headerBytes, headerBytes + metadataLength)),
  );
  validateMetadata(metadata, kind, expectedCount);
  requireValid(
    metadata[0].every((part, index) => part === epoch[index]),
    "foreign/stale epoch",
  );
  requireValid(
    metadata[1].reduce((total, entry) => total + entry[3], 0) === payloadLength,
    "exact segment lengths",
  );
  let offset = headerBytes + metadataLength;
  return Object.freeze(
    metadata[1].map(([index, tag, detail, length]): Entry => {
      const payload = new Uint8Array(frame.subarray(offset, offset + length));
      offset += length;
      if (cost) {
        cost.payloadCopies++;
        cost.payloadBytes += length;
      }
      return Object.freeze([index, tag, detail, payload] as const);
    }),
  );
}

export function captureBatch(epoch: unknown, entries: unknown, cost?: CopyCost) {
  const captured = encodeFrame(1, epoch, entries, cost);
  return Object.freeze({
    bytes(): Uint8Array {
      const frame = captured.slice();
      if (cost) {
        cost.frameCopies++;
        cost.frameBytes += frame.byteLength;
      }
      return frame;
    },
  });
}
