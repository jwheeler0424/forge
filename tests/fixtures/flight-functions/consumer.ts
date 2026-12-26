import type {} from "@designersimage/forge/flight-functions";
// @ts-expect-error The package subpath has no runtime exports.
import { statefulFlightAction as PackageAction } from "@designersimage/forge/flight-functions";
import { registerFlightServerFunction, statefulFlightAction } from "forge-start:flight-functions";

declare function useActionState<State, Payload>(
  action: (state: Awaited<State>, payload: Payload) => State | Promise<State>,
  initialState: Awaited<State>,
): [state: Awaited<State>, dispatch: (payload: Payload) => void, pending: boolean];

type State = { count: number };

async function update(scope: string, previous: State, data: FormData): Promise<State> {
  return { count: previous.count + scope.length + Number(data.get("increment")) };
}

const action = statefulFlightAction(update);
const registered: typeof update = registerFlightServerFunction("update", update);
const bound = action.bind(null, "counter");
const [state, dispatch] = useActionState(bound, { count: 0 });
const count: number = state.count;
const result: Promise<State> = action("counter", state, new FormData());
const generic = statefulFlightAction(
  async <Value>(value: Value, _data: FormData): Promise<Value> => value,
);
const genericResult: Promise<string> = generic("value", new FormData());
async function correlated<Value>(first: Value, second: Value, _data: FormData): Promise<Value> {
  return first;
}
const wrappedCorrelated = statefulFlightAction(correlated);
const correlatedResult: Promise<string> = wrappedCorrelated("first", "second", new FormData());
// @ts-expect-error The original action requires correlated arguments.
correlated("first", 123, new FormData());
// @ts-expect-error Wrapping must preserve the same generic correlation.
wrappedCorrelated("first", 123, new FormData());
declare function overloaded(value: string, data: FormData): Promise<string>;
declare function overloaded(value: number, data: FormData): Promise<number>;
const wrappedOverload = statefulFlightAction(overloaded);
const registeredOverload: typeof overloaded = registerFlightServerFunction(
  "overloaded",
  overloaded,
);
const stringResult: Promise<string> = wrappedOverload("value", new FormData());
const numberResult: Promise<number> = wrappedOverload(1, new FormData());
declare function mixed(previous: State): Promise<State>;
declare function mixed(previous: State, data: FormData): Promise<State>;
declare function mixedReverse(previous: State, data: FormData): Promise<State>;
declare function mixedReverse(previous: State): Promise<State>;
declare function mixedGeneric<Value>(previous: Value): Promise<Value>;
declare function mixedGeneric<Value>(previous: Value, data: FormData): Promise<Value>;
declare function mixedPayload(previous: State, data: string): Promise<State>;
declare function mixedPayload(previous: State, data: FormData): Promise<State>;
declare function mixedSync(previous: string, data: FormData): number;
declare function mixedSync(previous: State, data: FormData): Promise<State>;
declare function genericOverload(value: string, data: FormData): Promise<{ text: string }>;
declare function genericOverload<Value>(value: Value, data: FormData): Promise<Value>;
declare function correlatedOverload<Value>(first: Value, second: Value): Promise<Value>;
declare function correlatedOverload<Value>(
  first: Value,
  second: Value,
  data: FormData,
): Promise<Value>;
declare function manyOverloads(value: "one"): Promise<1>;
declare function manyOverloads(value: "two"): Promise<2>;
declare function manyOverloads(value: "three"): Promise<3>;
declare function manyOverloads(value: "four"): Promise<4>;
declare function manyOverloads(value: "five"): Promise<5>;
declare function manyOverloads(value: "six", data: FormData): Promise<6>;
const wrappedMixed: typeof mixed = statefulFlightAction(mixed);
const ordinaryResult: Promise<State> = wrappedMixed({ count: 0 });
const formResult: Promise<State> = wrappedMixed({ count: 0 }, new FormData());
const wrappedMixedGeneric: typeof mixedGeneric = statefulFlightAction(mixedGeneric);
const ordinaryGenericResult: Promise<number> = wrappedMixedGeneric(1);
const formGenericResult: Promise<string> = wrappedMixedGeneric("value", new FormData());
const wrappedMixedPayload: typeof mixedPayload = statefulFlightAction(mixedPayload);
const ordinaryPayloadResult: Promise<State> = wrappedMixedPayload({ count: 0 }, "value");
const wrappedMixedSync: typeof mixedSync = statefulFlightAction(mixedSync);
const syncResult: number = wrappedMixedSync("value", new FormData());
const wrappedGenericOverload = statefulFlightAction(genericOverload);
const genericOverloadResult: Promise<{ text: string }> = wrappedGenericOverload(
  "value",
  new FormData(),
);
const genericNumberResult: Promise<number> = wrappedGenericOverload(1, new FormData());
const wrappedCorrelatedOverload: typeof correlatedOverload =
  statefulFlightAction(correlatedOverload);
const ordinaryCorrelatedResult: Promise<string> = wrappedCorrelatedOverload("first", "second");
const formCorrelatedResult: Promise<number> = wrappedCorrelatedOverload(1, 2, new FormData());
const wrappedManyOverloads: typeof manyOverloads = statefulFlightAction(manyOverloads);
const firstOverloadResult: Promise<1> = wrappedManyOverloads("one");
const lastOverloadResult: Promise<6> = wrappedManyOverloads("six", new FormData());
// @ts-expect-error The ordinary overload retains its generic correlation.
wrappedCorrelatedOverload("first", 123);
// @ts-expect-error The form overload retains its generic correlation.
wrappedCorrelatedOverload("first", 123, new FormData());
// @ts-expect-error The final overload must be an eligible form action.
statefulFlightAction(mixedReverse);
dispatch(new FormData());
void count;
void result;
void genericResult;
void PackageAction;
void registered;
void registeredOverload;
void stringResult;
void numberResult;
void genericOverloadResult;
void genericNumberResult;

// @ts-expect-error The scope must be a string.
action(123, state, new FormData());
// @ts-expect-error The payload must be FormData.
dispatch("invalid");
// @ts-expect-error Server Functions must be asynchronous.
statefulFlightAction((previous: State, _data: FormData) => previous);
// @ts-expect-error The final argument must be a required FormData payload.
statefulFlightAction(async (previous: State, _data: string): Promise<State> => previous);
// @ts-expect-error Object state without a FormData payload is not projected by the hydrated runtime.
statefulFlightAction(async (previous: State): Promise<State> => previous);
// @ts-expect-error The FormData payload must be required.
statefulFlightAction(async (previous: State, _data?: FormData): Promise<State> => previous);
// @ts-expect-error An eligible action needs a state argument before FormData.
statefulFlightAction(async (_data: FormData): Promise<void> => {});
// @ts-expect-error An eligible payload must accept ordinary FormData values.
statefulFlightAction(
  async (previous: State, _data: FormData & { marker: true }): Promise<State> => previous,
);
// @ts-expect-error An impossible payload is not an eligible FormData action.
statefulFlightAction(async (previous: State, _data: never): Promise<State> => previous);
