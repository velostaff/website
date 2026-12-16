import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// Only server configuration can choose an origin. Never use an upload, the old
// database URL, or a request parameter as a remote download destination.
export function remoteLink(value, kind) {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash)
      throw new Error();
    if (kind === "drive") {
      if (
        url.hostname !== "drive.google.com" ||
        !(
          /^\/(?:file\/d|drive\/(?:u\/\d+\/)?folders)\/[\w-]+(?:\/|$)/.test(url.pathname) ||
          (["/open", "/uc"].includes(url.pathname) && /^[\w-]+$/.test(url.searchParams.get("id") || ""))
        )
      )
        throw new Error();
    } else if (
      kind !== "r2" ||
      !/^pub-[a-z0-9-]+\.r2\.dev$/.test(url.hostname) ||
      !/\.zip$/i.test(url.pathname) ||
      url.search
    )
      throw new Error();
    return url;
  } catch {
    throw Error("Invalid " + kind + " download configuration. Check the private store settings.");
  }
}

// Stream the legacy object only after license and token validation. Relay no
// client credentials, upstream cookies, redirects or response error details.
export async function streamLegacy(res, source, filename) {
  const range = res.req.get("range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return res.sendStatus(416);
  const abort = new AbortController();
  const cancel = () => abort.abort();
  res.once("close", cancel);
  const timer = setTimeout(cancel, 20000);
  try {
    const method = res.req.method === "HEAD" ? "HEAD" : "GET";
    const response = await fetch(source, {
      method,
      redirect: "error",
      headers: { "accept-encoding": "identity", ...(range ? { range } : {}) },
      signal: abort.signal,
    });
    clearTimeout(timer);
    if (response.status === 416) {
      await response.body?.cancel();
      if (response.headers.has("content-range"))
        res.set("Content-Range", response.headers.get("content-range"));
      return res.sendStatus(416);
    }
    if (
      ![200, 206].includes(response.status) ||
      (response.headers.get("content-encoding") || "identity") !== "identity" ||
      /text\/|json|xml/i.test(response.headers.get("content-type") || "")
    ) {
      await response.body?.cancel();
      throw Error("Legacy download unavailable");
    }
    res.status(response.status).attachment(filename).set("X-Accel-Buffering", "no");
    for (const key of ["content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
      if (response.headers.has(key)) res.set(key, response.headers.get(key));
    }
    if (method === "HEAD") return res.end();
    await pipeline(Readable.fromWeb(response.body), res);
  } catch {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    res.removeHeader("Content-Disposition");
    res.status(503).type("text").send("Download unavailable. Please contact support.");
  } finally {
    clearTimeout(timer);
    res.off("close", cancel);
  }
}
