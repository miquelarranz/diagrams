import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { DiagramsApiError, DiagramsClient } from "./client";
import { createServer, type ValidateSource } from "./server";

export interface HttpHandlerOptions {
  /** Base URL of the REST API. */
  baseUrl: string;
  fetch?: typeof fetch;
  /** Checks diagram source on create and update; see `ValidateSource`. */
  validate?: ValidateSource;
  /**
   * Where the OAuth protected resource metadata is served (RFC 9728). When set, every 401 points
   * clients at it, which is how claude.ai finds the sign-in.
   */
  resourceMetadataUrl?: string;
  /**
   * Local mode: serve requests with no token. The REST API then acts as its one local user and
   * ignores the placeholder token, so only enable it where the API does the same.
   */
  anonymous?: boolean;
}

const TOKEN_PREFIX = "dg_";

function jsonError(status: number, message: string, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function bearerToken(request: Request): string | undefined {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  const token = match?.[1];
  return token?.startsWith(TOKEN_PREFIX) ? token : undefined;
}

/**
 * Stateless streamable-HTTP handler: every request carries its own bearer token, which is
 * validated against the REST API and then used to call it as that token's user. Nothing is kept
 * between requests. Never logs headers or tokens.
 */
export function createHttpHandler(options: HttpHandlerOptions) {
  const challenge = (invalidToken: boolean) => ({
    "www-authenticate": [
      'Bearer realm="diagrams"',
      ...(invalidToken ? ['error="invalid_token"'] : []),
      ...(options.resourceMetadataUrl
        ? [`resource_metadata="${options.resourceMetadataUrl}"`]
        : []),
    ].join(", "),
  });
  return async (request: Request): Promise<Response> => {
    const token = bearerToken(request) ?? (options.anonymous ? `${TOKEN_PREFIX}local` : undefined);
    if (!token) {
      return jsonError(
        401,
        "Missing or malformed Authorization: Bearer dg_... header.",
        challenge(request.headers.has("authorization")),
      );
    }
    const client = new DiagramsClient({
      baseUrl: options.baseUrl,
      token,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    try {
      await client.me();
    } catch (err) {
      if (err instanceof DiagramsApiError && err.message.includes("rejected the token")) {
        return jsonError(401, "Invalid or revoked token.", challenge(true));
      }
      return jsonError(502, err instanceof DiagramsApiError ? err.message : "Upstream API error.");
    }

    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    const server = createServer(client, options.validate ? { validate: options.validate } : {});
    await server.connect(transport);
    try {
      return await transport.handleRequest(request);
    } finally {
      void server.close();
    }
  };
}
