import http from "node:http";

const port = Number(process.env.MOCK_RESEND_PORT || 3999);
const host = "127.0.0.1";
const messages = [];

function readBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      raw += chunk;
    });
    request.on("end", () => resolve(raw));
    request.on("error", reject);
  });
}

function sendJson(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);

  if (request.method === "GET" && url.pathname === "/health") {
    sendJson(response, 200, { ok: true, messages: messages.length });
    return;
  }

  if (request.method === "POST" && url.pathname === "/v1/chat/completions") {
    try {
      await readBody(request);
      sendJson(response, 200, {
        id: "mock-chat",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: "Mock AI coach response from the local test provider.",
            },
            finish_reason: "stop",
          },
        ],
      });
    } catch {
      sendJson(response, 400, { error: "Invalid chat request" });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/emails") {
    try {
      const raw = await readBody(request);
      const payload = JSON.parse(raw);
      const to = Array.isArray(payload.to) ? payload.to[0] : payload.to;
      messages.push({
        id: `mock-${Date.now()}-${messages.length}`,
        to: typeof to === "string" ? to : "",
        from: payload.from ?? "",
        subject: payload.subject ?? "",
        text: payload.text ?? "",
        receivedAt: new Date().toISOString(),
      });
      sendJson(response, 200, { id: messages[messages.length - 1].id });
    } catch {
      sendJson(response, 400, { error: "Invalid email payload" });
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/messages") {
    const to = (url.searchParams.get("to") ?? "").trim().toLowerCase();
    const filtered = to
      ? messages.filter((message) => message.to.toLowerCase() === to)
      : messages;
    sendJson(response, 200, { messages: filtered });
    return;
  }

  if (request.method === "DELETE" && url.pathname === "/messages") {
    messages.length = 0;
    response.writeHead(204);
    response.end();
    return;
  }

  sendJson(response, 404, { error: "Not found" });
});

server.listen(port, host, () => {
  console.log(`Mock Resend listening on http://${host}:${port}`);
});
