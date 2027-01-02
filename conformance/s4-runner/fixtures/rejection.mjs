await Promise.reject(new Error("fixture-rejection"));
export function observe() {
  return "unreachable";
}
