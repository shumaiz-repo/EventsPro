import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Don't let the dev server write an AGENTS.md file into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // exceljs is a Node library; keep it out of the server bundle.
  serverExternalPackages: ["exceljs"],
  // Docker Desktop does not pass file-change events into the container, so poll instead.
  ...(process.env.WATCHPACK_POLLING ? { watchOptions: { pollIntervalMs: 1000 } } : {}),
};

export default nextConfig;
