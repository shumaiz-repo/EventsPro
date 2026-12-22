import { vi } from "vitest";

// Replace the Auth.js session lookup; everything else (membership, permissions) runs for real against Postgres.
vi.mock("@/lib/session-id", async () => {
  const { sessionState } = await import("./session-state");
  return { getSessionUserId: async () => sessionState.userId };
});
