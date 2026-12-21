import { createLazyFileRoute } from "@tanstack/react-router";
        Reflect.set(globalThis, "lazyOnlyLoaded", true);
        const component = () => Route.useParams().postId.toUpperCase();
        export const Route = createLazyFileRoute("/posts/$postId")({ component });