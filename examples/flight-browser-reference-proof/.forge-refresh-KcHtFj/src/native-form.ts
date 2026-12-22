"use server";

let mutations = 0;

export async function increment(previous: number, data: FormData) {
  if (!Number.isSafeInteger(previous) || data.get("intent") !== "increment") {
    throw new Error("Invalid increment");
  }
  return ++mutations;
}
