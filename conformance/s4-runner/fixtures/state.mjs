let count = 0;
export function observe() {
  count += 1;
  return { count };
}
