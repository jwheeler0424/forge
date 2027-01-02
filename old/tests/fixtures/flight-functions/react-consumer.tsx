import type {} from "@designersimage/forge/flight-functions";
import { statefulFlightAction } from "forge-start:flight-functions";
import { useActionState } from "react";

type State = { count: number };

async function update(scope: string, previous: State, data: FormData): Promise<State> {
  return { count: previous.count + scope.length + Number(data.get("increment")) };
}

async function reset(previous: State): Promise<State> {
  return { count: previous.count + 1 };
}

const [state, dispatch] = useActionState(statefulFlightAction(update).bind(null, "counter"), {
  count: 0,
});
const form = <form action={dispatch} />;
const count: number = state.count;
dispatch(new FormData());
declare function updateOverloaded(previous: State, data: FormData): Promise<State>;
declare function updateOverloaded(previous: number, data: FormData): Promise<number>;
type ProjectedOverload = ReturnType<typeof statefulFlightAction<typeof updateOverloaded>>;
declare const projectedArguments: Parameters<ProjectedOverload>;
declare const projectedResult: ReturnType<ProjectedOverload>;
const projectedNumber: number = projectedArguments[0];
const projectedPromise: Promise<number> = projectedResult;
const [directNumberState] = useActionState(updateOverloaded, 0);
const directNumberCount: number = directNumberState;
const [numberState, numberDispatch] = useActionState(statefulFlightAction(updateOverloaded), 0);
const numberForm = <form action={numberDispatch} />;
const numberCount: number = numberState;
void form;
void count;
void projectedNumber;
void projectedPromise;
void directNumberCount;
void numberForm;
void numberCount;

// @ts-expect-error React dispatch expects the action's FormData payload.
dispatch("invalid");
// @ts-expect-error Hydrated zero-payload object state is not supported by this wrapper.
statefulFlightAction(reset);
