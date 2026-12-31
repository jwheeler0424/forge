import Counter from "../components/counter";
import { getServerMessage } from "./server-actions";

export default async function Page() {
  const message = await getServerMessage();
  return (
    <main>
      <h1>Next.js RSC + Forge</h1>
      <p>{message}</p>
      <Counter />
    </main>
  );
}
