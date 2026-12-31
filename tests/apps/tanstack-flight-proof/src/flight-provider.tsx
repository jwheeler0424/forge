import { renderServerComponent } from "@tanstack/react-start/rsc";
import Caption, { Counter } from "../counter";
import SecondCounter from "./counter";

async function FlightPage() {
  return (
    <main>
      <h1>Start Flight</h1>
      <Counter initial={await Promise.resolve(7)} />
      <Caption />
      <SecondCounter />
    </main>
  );
}

export const renderFlight = () => renderServerComponent(<FlightPage />);
