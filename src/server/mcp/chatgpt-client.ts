import type { CimdOptions } from "@better-auth/cimd"

// ChatGPT identifies itself by the web address of a small document it publishes, so there is no client
// secret to set up. Only ChatGPT's own addresses are accepted: no other app can ask an admin for access.
// https://developers.openai.com/plugins/build/auth

const CHATGPT = "https://chatgpt.com"

/** True for ChatGPT's own client documents: /oauth/client.json, or /oauth/{connection id}/client.json. */
export function isChatGptClient(clientId: string): boolean {
  return /^https:\/\/chatgpt\.com\/oauth\/(?:[\w-]+\/)?client\.json$/.test(clientId)
}

export function chatGptClientOptions(fetcher: typeof fetch = (input, init) => fetch(input, init)): CimdOptions {
  return {
    metadataProfile: "mcp-2026-07-28",
    isMetadataDocumentUrlAllowed: isChatGptClient,
    // If chatgpt.com has a short outage, keep using the copy we have.
    metadataStaleIfError: "6h",
    // Better Auth asks for a transport that can't be steered to private addresses. Workers can't pin a
    // connection, but this only ever talks to chatgpt.com and never follows a redirect.
    fetchClientMetadataResource: async (input, init) => {
      const request = new Request(input, init)
      if (new URL(request.url).origin !== CHATGPT) throw new TypeError("Only ChatGPT's own addresses are allowed")
      return fetcher(request.url, { method: request.method, headers: request.headers, signal: init?.signal, redirect: "manual" })
    },
  }
}
