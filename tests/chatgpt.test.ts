import { mcp, requireMcpAuth } from "@better-auth/mcp"
import { cimd } from "@better-auth/cimd"
import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"
import { jwt } from "better-auth/plugins"
import { describe, expect, it } from "vitest"
import { nextPath } from "../src/lib/next-path"
import { chatGptClientOptions, isChatGptClient } from "../src/server/mcp/chatgpt-client"
import { connectRoute } from "../src/server/mcp/paths"

const ORIGIN = "https://store.example"
const RESOURCE = `${ORIGIN}/mcp`
const CLIENT = "https://chatgpt.com/oauth/client.json"
const CALLBACK = "https://chatgpt.com/connector_platform_oauth_redirect"

// What https://chatgpt.com/oauth/client.json returned on 2027-01-02.
const CHATGPT_DOCUMENT = {
  client_id: CLIENT,
  client_uri: "https://chatgpt.com/",
  client_ip_ranges_uri: "https://openai.com/chatgpt-connectors-oauth.json",
  redirect_uris: [CALLBACK],
  client_name: "ChatGPT",
  logo_uri: "https://persistent.oaistatic.com/sonic/misc/openai-logo.png",
  token_endpoint_auth_method: "private_key_jwt",
  token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
  grant_types: ["authorization_code", "refresh_token", "urn:ietf:params:oauth:grant-type:jwt-bearer"],
  response_types: ["code"],
  token_endpoint_auth_signing_alg: "RS256",
  jwks_uri: "https://chatgpt.com/oauth/jwks.json",
}

type Json = Record<string, any>
const json = (res: Response) => res.json() as Promise<Json>
const b64 = (v: ArrayBuffer | string) => Buffer.from(v as string).toString("base64url")

describe("which apps can ask for access", () => {
  it("accepts only ChatGPT's own client documents", () => {
    expect(isChatGptClient(CLIENT)).toBe(true)
    expect(isChatGptClient("https://chatgpt.com/oauth/abc-123_x/client.json")).toBe(true)
    for (const bad of [
      "https://chatgpt.com.evil.example/oauth/client.json",
      "https://evil.example/oauth/client.json",
      "http://chatgpt.com/oauth/client.json",
      "https://chatgpt.com/share/client.json",
      "https://chatgpt.com/oauth/a/b/client.json",
      "https://chatgpt.com/oauth/client.json?x=1",
      "https://user@chatgpt.com/oauth/client.json",
    ]) expect(isChatGptClient(bad), bad).toBe(false)
  })

  it("never fetches from anywhere but chatgpt.com", async () => {
    const calls: string[] = []
    const options = chatGptClientOptions(async (input) => (calls.push(String(input)), new Response("{}")))
    await expect(options.fetchClientMetadataResource("https://evil.example/jwks.json", {} as never)).rejects.toThrow()
    expect(calls).toEqual([])
  })
})

describe("sign-in hops", () => {
  it("only continues to the connection step after sign-in", () => {
    expect(nextPath("/api/auth/oauth2/authorize?client_id=x")).toBeTruthy()
    for (const bad of ["https://evil.example", "//evil.example", "/admin", "/api/auth/sign-out", undefined]) expect(nextPath(bad)).toBeUndefined()
  })

  it("drops the signature and prompt so sign-in can't loop", async () => {
    const res = (await connectRoute(new Request(`${ORIGIN}/connect/login?client_id=a&state=123&prompt=login&sig=zzz&ba_param=client_id`)))!
    expect(new URL(res.headers.get("location")!, ORIGIN).searchParams.get("next")).toBe("/api/auth/oauth2/authorize?client_id=a&state=123")
  })
})

// The whole connection as ChatGPT does it, with its real document and a signed client assertion.
describe("connecting ChatGPT", () => {
  it("signs in, asks for consent, and gets a token that works only with the right scope and address", async () => {
    const keys = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    )
    const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "k1", use: "sig", alg: "RS256" }
    const fakeChatGpt = async (input: RequestInfo | URL) =>
      Response.json(String(input) === CLIENT ? CHATGPT_DOCUMENT : { keys: [jwk] }, { headers: { "cache-control": "max-age=300" } })
    const auth = betterAuth({
      baseURL: ORIGIN,
      secret: "test-secret-0123456789abcdef-0123456789",
      database: memoryAdapter({
        user: [], session: [], account: [], verification: [], jwks: [], oauthClient: [], oauthResource: [], oauthClientResource: [],
        oauthRefreshToken: [], oauthAccessToken: [], oauthConsent: [], oauthClientAssertion: [],
      }),
      emailAndPassword: { enabled: true },
      disabledPaths: ["/token"],
      plugins: [
        jwt({ disableSettingJwtHeader: true }),
        mcp({ loginPage: "/connect/login", consentPage: "/connect/consent", resource: RESOURCE, scopes: ["openid", "email", "offline_access", "accounts"] }),
        cimd(chatGptClientOptions(fakeChatGpt as typeof fetch)),
      ],
    })
    const call = (path: string, init?: RequestInit) => auth.handler(new Request(`${ORIGIN}${path}`, init))

    // Discovery
    const resource = await json(await call("/.well-known/oauth-protected-resource/mcp"))
    expect(resource).toMatchObject({ resource: RESOURCE, authorization_servers: [`${ORIGIN}/api/auth`], scopes_supported: ["accounts"] })
    const meta = await json(await call("/.well-known/oauth-authorization-server/api/auth"))
    expect(meta).toMatchObject({ client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true })
    expect(meta.registration_endpoint).toBeUndefined()
    expect(meta.code_challenge_methods_supported).toContain("S256")
    expect(meta.scopes_supported).toContain("offline_access")

    // Sign-in, then consent
    const verifier = "v".repeat(64)
    const query = (client = CLIENT) =>
      new URLSearchParams({
        response_type: "code", client_id: client, redirect_uri: CALLBACK, scope: "openid email offline_access accounts", state: "123", resource: RESOURCE,
        code_challenge: "", code_challenge_method: "S256",
      })
    const q = query()
    q.set("code_challenge", b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))))
    const signedOut = await call(`/api/auth/oauth2/authorize?${q}`)
    expect(signedOut.headers.get("location")).toContain("/connect/login?")
    const signUp = await call("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ name: "Owner", email: "owner@example.com", password: "password123" }),
    })
    const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ")
    const consent = await call(`/api/auth/oauth2/authorize?${q}`, { headers: { cookie } })
    const signed = consent.headers.get("location")!.split("/connect/consent?")[1]
    expect(signed).toBeTruthy()
    const accepted = await call("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie },
      body: JSON.stringify({ accept: true, oauth_query: signed }),
    })
    const back = new URL((await json(accepted)).url)
    expect(back.origin + back.pathname).toBe(CALLBACK)
    expect(back.searchParams.get("iss")).toBe(meta.issuer)

    // Token exchange with ChatGPT's signed assertion, then a refresh
    const token = async (form: Record<string, string>) => {
      const now = Math.floor(Date.now() / 1000)
      const body = `${b64(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" }))}.${b64(JSON.stringify({ iss: CLIENT, sub: CLIENT, aud: meta.token_endpoint, jti: crypto.randomUUID(), iat: now, exp: now + 60 }))}`
      const sig = b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(body)))
      const res = await call("/api/auth/oauth2/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          ...form, client_id: CLIENT, resource: RESOURCE,
          client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: `${body}.${sig}`,
        }),
      })
      return { status: res.status, body: await json(res) }
    }
    const first = await token({ grant_type: "authorization_code", code: back.searchParams.get("code")!, redirect_uri: CALLBACK, code_verifier: verifier })
    expect(first.body).toMatchObject({ token_type: "Bearer" })
    const second = await token({ grant_type: "refresh_token", refresh_token: first.body.refresh_token })
    expect(second.status).toBe(200)

    // The token at /mcp
    const use = (bearer: string, requiredScopes = ["accounts"], audience = RESOURCE) =>
      requireMcpAuth(auth, async (_r, claims) => Response.json(claims), { resource: audience, requiredScopes })(
        new Request(RESOURCE, { method: "POST", headers: bearer ? { authorization: `Bearer ${bearer}` } : {} }),
      )
    const good = await use(second.body.access_token)
    expect(good.status).toBe(200)
    expect(await good.json()).toMatchObject({ azp: CLIENT })
    const none = await use("")
    expect(none.status).toBe(401)
    expect(none.headers.get("www-authenticate")).toContain(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`)
    expect((await use(second.body.access_token, ["something-else"])).status).toBe(403)
    expect((await use(second.body.access_token, ["accounts"], `${ORIGIN}/other`)).status).toBe(401)

    // Any other app is turned away
    const stranger = await call(`/api/auth/oauth2/authorize?${query("https://evil.example/oauth/client.json")}`, { headers: { cookie } })
    expect(stranger.headers.get("location") ?? "").not.toMatch(/consent|connect\/login/)
  })
})
