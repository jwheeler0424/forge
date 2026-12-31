declare module "forge-start:flight" {
  export function loadFlight(signal?: AbortSignal): Promise<import("react").ReactNode>;
  export function registerFlightRevision(
    apply: (value: import("react").ReactNode) => boolean,
  ): () => void;
}

declare module "forge-start:native-forms" {
  type Scalar = string | number | boolean | null;
  type FormState = readonly [Scalar, string, string, number];
  type Next = (options: { context: { __forgeNativeFormState: FormState } }) => unknown;
  type PostHandler = (options: { request: Request; next: Next }) => unknown;
  export function nativeFormEnabled(path: string): boolean;
  export function nativeFormAction<State extends Scalar>(
    path: string,
  ): (previous: State, data: FormData) => Promise<State>;
  export function nativeFormRouteOptions(handlers: { POST: PostHandler }): object;
  export function delegateNativeForm(request: Request, next: Next): Promise<unknown>;
}
