import {
  decodeAction,
  decodeFormState,
  registerServerActions,
} from "react-server-dom-parcel/server.node";

let count = 0;
export const mutations = () => count;
registerServerActions({ increment: [] });
Object.assign(globalThis, {
  parcelRequire(id: string) {
    if (id !== "increment") throw new Error("Unexpected scratch action");
    return {
      run(previous: number) {
        count += 1;
        return previous + 1;
      },
    };
  },
});

export async function decode(data: FormData) {
  const action = await decodeAction(data);
  if (!action) throw new Error("No submitted action");
  const state = await decodeFormState(await action(), data);
  if (!state) throw new Error("No decoded form state");
  return state;
}
