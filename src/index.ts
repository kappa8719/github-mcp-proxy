const GITHUB_MCP_URL = "https://api.githubcopilot.com/mcp/";

// Headers that must not be forwarded verbatim
const BLOCKED_REQUEST_HEADERS = new Set(["host", "authorization"]);

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Only handle /mcp path
    if (url.pathname !== "/mcp") {
      return new Response("Not Found", { status: 404 });
    }

    // Only allow GET and POST (Streamable HTTP transport)
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const token = url.searchParams.get("token");
    const authHeader = request.headers.get("Authorization");
    if (!token && !authHeader) {
      return new Response(JSON.stringify({ error: "missing token" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Build forwarded headers — strip host/authorization, inject PAT
    const forwardedHeaders = new Headers();
    for (const [key, value] of request.headers) {
      if (!BLOCKED_REQUEST_HEADERS.has(key.toLowerCase())) {
        forwardedHeaders.set(key, value);
      }
    }
    if (token) {
      forwardedHeaders.set("Authorization", `Bearer ${token}`);
    } else {
      forwardedHeaders.set("Authorization", authHeader!);
    }

    // Forward to GitHub MCP server (strip token from query string)
    let upstreamResponse: Response;
    try {
      upstreamResponse = await fetch(GITHUB_MCP_URL, {
        method: request.method,
        headers: forwardedHeaders,
        body: request.method === "POST" ? request.body : undefined,
        // Preserve duplex streaming for POST with a body
        ...(request.method === "POST" ? { duplex: "half" } : {}),
      } as RequestInit);
    } catch {
      return new Response(JSON.stringify({ error: "proxy error" }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Stream the upstream response back unchanged
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: upstreamResponse.headers,
    });
  },
} satisfies ExportedHandler;
