declare module "forge-start:flight-functions" {
  export function registerFlightServerFunction<Action>(name: string, action: Action): Action;
}
