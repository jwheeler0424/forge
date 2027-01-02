process.send({ type: "signal", name: "blocked-import-started" });
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
