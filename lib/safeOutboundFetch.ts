import * as https from "node:https";
import { createSafePushAgent, isSafePushEndpoint } from "./pushEndpoint";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const safeAgent = createSafePushAgent();

function requestUrl(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function serializeBody(body: BodyInit | null | undefined): string | Buffer | Uint8Array | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (Buffer.isBuffer(body) || body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  throw new Error("Unsupported request body for safe outbound fetch");
}

/**
 * Minimal fetch-compatible HTTPS client for user-supplied outbound URLs
 * (webhooks, CalDAV). It rejects non-HTTPS/private-literal targets up front and
 * uses an https.Agent whose connection-time DNS lookup validates and pins the
 * resolved address, closing the DNS-rebinding TOCTOU window that global fetch
 * leaves open. Redirects are never followed.
 */
export async function safeHttpsFetch(
  input: string | URL | Request,
  init: RequestInit = {}
): Promise<Response> {
  const url = requestUrl(input);
  if (!isSafePushEndpoint(url)) {
    throw new Error("Blocked outbound URL: only public HTTPS targets are allowed.");
  }

  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  const headerRecord: Record<string, string> = {};
  headers.forEach((value, key) => {
    headerRecord[key] = value;
  });
  const body = serializeBody(init.body);

  return new Promise<Response>((resolve, reject) => {
    const req = https.request(
      url,
      {
        method,
        headers: headerRecord,
        agent: safeAgent,
        signal: init.signal ?? undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer | string) => {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buffer.length;
          if (total > MAX_RESPONSE_BYTES) {
            req.destroy(new Error("Outbound response exceeded size limit"));
            return;
          }
          chunks.push(buffer);
        });
        res.on("end", () => {
          const status = res.statusCode ?? 0;
          const responseHeaders = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            if (Array.isArray(value)) {
              for (const item of value) responseHeaders.append(key, item);
            } else if (typeof value === "string") {
              responseHeaders.set(key, value);
            }
          }
          const bodyBuffer =
            status === 204 || status === 205 || status === 304
              ? null
              : Buffer.concat(chunks);
          try {
            resolve(
              new Response(bodyBuffer, {
                status,
                statusText: res.statusMessage ?? "",
                headers: responseHeaders,
              })
            );
          } catch (error) {
            reject(error);
          }
        });
        res.on("error", reject);
      }
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
