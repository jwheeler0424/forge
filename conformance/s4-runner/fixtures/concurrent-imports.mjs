const [first, second] = await Promise.all([import("./singleton.mjs"), import("./singleton.mjs")]);
export function observe() {
  return {
    sameNamespace: first === second,
    sameSingleton: first.singleton === second.singleton,
    evaluations: first.evaluations,
  };
}
