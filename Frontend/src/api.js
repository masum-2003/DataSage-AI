async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, options);
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const detail = body?.detail;
    const message = typeof detail === "string" ? detail : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return body;
}

const json = (data) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});

export const api = {
  health: () => request("/health"),
  upload(file) {
    const form = new FormData();
    form.append("file", file);
    return request("/upload", { method: "POST", body: form });
  },
  sample: () => request("/sample", { method: "POST" }),
  scatter: (id, x, y) => request(`/datasets/${id}/scatter?${new URLSearchParams({ x, y })}`),
  group: (id, by, value, agg) => request(`/datasets/${id}/group?${new URLSearchParams({ by, value, agg })}`),
  insights: (id) => request(`/datasets/${id}/insights`, { method: "POST" }),
  ask: (id, question, history) => request(`/datasets/${id}/ask`, json({ question, history })),
  reviewStatus: () => request("/review/status"),
  reviewSearch: (q) => request(`/review/search?${new URLSearchParams({ q })}`),
  reviewUpload(file) {
    const form = new FormData();
    form.append("file", file);
    return request("/review/upload", { method: "POST", body: form });
  },
};

export function fmt(value) {
  if (value === null || value === undefined) return "—";
  if (typeof value !== "number") return String(value);
  if (Number.isInteger(value)) return value.toLocaleString();
  if (Math.abs(value) >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function compact(value) {
  if (typeof value !== "number") return value;
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(value);
}
