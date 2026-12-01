import { getStore } from "@netlify/blobs";

// Public: GET /api/state and GET /api/file/:id
// Owner only (Bearer ADMIN_TOKEN): PUT /api/state, PUT/DELETE /api/file/:id
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" },
  });

const authorized = (req) => {
  const token = process.env.ADMIN_TOKEN;
  return !!token && (req.headers.get("authorization") || "") === `Bearer ${token}`;
};

export default async (req) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const store = getStore({ name: "yc-beatz", consistency: "strong" });

  if (parts[0] === "state") {
    if (req.method === "GET") {
      const data = await store.get("state", { type: "json" });
      return json(data || { beats: [] });
    }
    if (req.method === "PUT") {
      if (!authorized(req)) return json({ error: "unauthorized" }, 401);
      const body = await req.json();
      await store.setJSON("state", { beats: Array.isArray(body.beats) ? body.beats : [], updatedAt: Date.now() });
      return json({ ok: true });
    }
  }

  if (parts[0] === "file" && parts[1]) {
    const key = parts[1];
    if (!/^[a-zA-Z0-9_-]{1,120}$/.test(key)) return json({ error: "bad key" }, 400);

    if (req.method === "GET") {
      const r = await store.getWithMetadata(key, { type: "arrayBuffer" });
      if (!r) return json({ error: "not found" }, 404);
      return new Response(r.data, {
        headers: {
          "content-type": r.metadata?.type || "application/octet-stream",
          "x-filename": encodeURIComponent(r.metadata?.name || "file"),
          "cache-control": "public, max-age=3600",
          "access-control-allow-origin": "*",
        },
      });
    }
    if (req.method === "PUT") {
      if (!authorized(req)) return json({ error: "unauthorized" }, 401);
      const data = await req.arrayBuffer();
      if (data.byteLength > 6 * 1024 * 1024) return json({ error: "too large" }, 413);
      await store.set(key, data, {
        metadata: {
          name: decodeURIComponent(req.headers.get("x-filename") || "file"),
          type: req.headers.get("content-type") || "application/octet-stream",
        },
      });
      return json({ ok: true });
    }
    if (req.method === "DELETE") {
      if (!authorized(req)) return json({ error: "unauthorized" }, 401);
      await store.delete(key);
      return json({ ok: true });
    }
  }
  return json({ error: "not found" }, 404);
};

export const config = { path: "/api/*" };
