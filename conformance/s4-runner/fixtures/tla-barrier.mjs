export const started = [];
export const completed = [];
let release;
const barrier = new Promise((resolve) => {
  release = resolve;
});
export async function arrive(name) {
  started.push(name);
  process.send({ type: "signal", name: `${name}-started` });
  if (started.length === 2) release();
  await barrier;
  completed.push(name);
}
