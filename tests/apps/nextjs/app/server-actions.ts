"use server";

export async function getServerMessage() {
  return "Server Component data";
}

export async function saveMessage(message: string) {
  return { saved: message };
}
