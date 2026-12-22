
      import { createFileRoute } from "@tanstack/solid-router";
      import { createSignal, onMount } from "solid-js";
      import { action } from "../actions";
      import { marker } from "../private.server";
      export const Route = createFileRoute("/")({
        loader: () => action(),
        server: { handlers: { POST: async ({ request }) => new Response(marker + await request.text(), { status: 201 }) } },
        component: Page,
      });
      function Page() {
        const data = Route.useLoaderData();
        const [ready, setReady] = createSignal(false);
        const [value, setValue] = createSignal(data());
        onMount(() => setReady(true));
        return <><strong>Solid label</strong><button id="rpc" data-ready={ready()} onClick={async () => setValue(await action())}>Call</button><output>{value()}</output></>;
      }
    