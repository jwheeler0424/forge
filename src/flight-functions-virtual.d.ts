declare module "forge-start:flight-functions" {
  /** Opts FormData-ending calls into stateful result transport. Other overloads retain ordinary Parcel behavior. */
  export function statefulFlightAction<Action extends (...args: any[]) => Promise<unknown>>(
    action: Action,
    ...unsupported: Parameters<Action> extends [...unknown[], unknown, infer Payload]
      ? [Payload] extends [FormData]
        ? [FormData] extends [Payload]
          ? []
          : [never]
        : [never]
      : [never]
  ): Action;

  export function registerFlightServerFunction<Action extends (...args: any[]) => Promise<unknown>>(
    name: string,
    action: Action,
  ): Action;
}
