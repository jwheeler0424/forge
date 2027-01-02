// @bun
import {
  createLazyFileRoute
} from "./chunk-bk0459va.js";

// examples/tanstack-router/.forge-lazy-only-SG3H5V/src/routes/posts.$postId.lazy.ts
Reflect.set(globalThis, "lazyOnlyLoaded", true);
var component = () => Route.useParams().postId.toUpperCase();
var Route = createLazyFileRoute("/posts/$postId")({ component });
export {
  Route
};
