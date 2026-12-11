import { QueryClient, dehydrate, hydrate } from "@tanstack/react-query";
import type { DehydratedState } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

// A React Query snapshot is plain JSON, but the router only accepts a payload whose type it can
// prove serializable, and cached data is typed `unknown`. Declaring the snapshot as one more
// serializable type is the honest fix: the value never changes shape in transport.
declare module "@tanstack/router-core" {
  interface SerializableExtensions {
    QueryClientState: DehydratedState;
  }
}

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
    // The query cache travels inside the HTML. Without it the client asks every loader again, the
    // live feed answers with another score or odd, and React hydrates a tree that no longer matches
    // the server. With it the first client render is the server's render, and each query's own
    // freshness decides when the next real request happens.
    dehydrate: () => ({ queryClientState: dehydrate(queryClient) }),
    hydrate: (dehydrated: { queryClientState: DehydratedState }) => {
      hydrate(queryClient, dehydrated.queryClientState);
    },
  });

  return router;
};
