Reflect.set(globalThis, "splitLoaderLoaded", true);
        export const loader = ({ params }: { params: { postId: string } }) =>
          params.postId.toUpperCase();