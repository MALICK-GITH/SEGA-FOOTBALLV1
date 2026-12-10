import { createServerFn } from "@tanstack/react-start";

// The absolute origin of the request. Share cards need it because crawlers do not resolve a
// relative og:image. Read inside the handler so the server-only import never reaches the client.
export const siteOrigin = createServerFn({ method: "GET" }).handler(async () => {
  const { getRequestUrl } = await import("@tanstack/react-start/server");
  return new URL(getRequestUrl()).origin;
});
