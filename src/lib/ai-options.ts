// The AI services the assistant can use. Shared by the server and the browser, so no keys here.

export const AI_PROVIDER_KEYS = ["CLAUDE", "GEMINI", "CHATGPT"] as const;
export type AiProviderKey = (typeof AI_PROVIDER_KEYS)[number];

export const AI_PROVIDERS: Record<AiProviderKey, { label: string; company: string; keyName: string; keyUrl: string }> = {
  CLAUDE: { label: "Claude", company: "Anthropic", keyName: "ANTHROPIC_API_KEY", keyUrl: "https://platform.claude.com" },
  GEMINI: { label: "Gemini", company: "Google", keyName: "GEMINI_API_KEY", keyUrl: "https://aistudio.google.com" },
  CHATGPT: { label: "ChatGPT", company: "OpenAI", keyName: "OPENAI_API_KEY", keyUrl: "https://platform.openai.com" },
};
