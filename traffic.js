// Storefront only. No account information, URL parameters or referrers.
(() => {
  "use strict";
  if (window.top !== window || navigator.globalPrivacyControl || navigator.doNotTrack === "1" ||
      !globalThis.crypto?.randomUUID || !/^https?:$/.test(location.protocol)) return;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  if (!local && !["keshavwithvelo.in", "www.keshavwithvelo.in", "keshavwithvelo.pages.dev"].includes(location.hostname)) return;
  const base = local ? "http://127.0.0.1:4000".replace("127.0.0.1", location.hostname) : "https://api.keshavwithvelo.in";
  const key = "kwv.visit";
  const section = location.pathname.replace(/^\//, "").replace(/(?:\.html|\/)$/, "");
  const page = document.querySelector('meta[name="robots"][content="noindex"]') ? "not-found"
    : ["contact", "terms", "privacy", "shipping", "refund"].includes(section) ? section : "store";
  const options = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" };
  let fallback, timer, pending, viewed = false;

  // Share an idle-expiring random ID between tabs, including during a reload.
  function session() {
    const now = Date.now();
    let visit = fallback;
    try { visit = JSON.parse(localStorage.getItem(key)) || fallback; } catch {}
    if (!visit || !/^[a-f0-9-]{36}$/.test(visit.id) || !(visit.until > now))
      visit = { id: crypto.randomUUID() };
    fallback = { id: visit.id, until: now + 30 * 60000 };
    try { localStorage.setItem(key, JSON.stringify(fallback)); } catch {}
    return visit.id;
  }

  async function country() {
    if (local) return "XX";
    try {
      // Read only the two-letter country hint from the store's own edge.
      const res = await fetch("/cdn-cgi/trace", { ...options, mode: "same-origin", signal: AbortSignal.timeout(1500) });
      if (res.ok) return (await res.text()).match(/^loc=([A-Z]{2})$/m)?.[1] || "XX";
    } catch {}
    return "XX";
  }

  let region, retryAt = 0;
  async function signal() {
    if (document.visibilityState !== "visible" || pending || Date.now() < retryAt) return;
    pending = true;
    try {
      region ??= await country();
      if (document.visibilityState !== "visible") return;
      const id = navigator.locks ? await navigator.locks.request(key, session) : session();
      const response = await fetch(base + "/api/traffic", {
        ...options, method: "POST", keepalive: true, signal: AbortSignal.timeout(4000),
        body: JSON.stringify({ id, event: viewed ? "pulse" : "view", country: region, page }),
      });
      if (response.status === 204) {
        viewed = true;
        retryAt = 0;
      } else if ([400,403,404,405].includes(response.status)) {
        // The storefront can go live before the new API. Never spend the
        // previous server's checkout request budget retrying a missing route.
        retryAt = Infinity;
        clearInterval(timer);
      } else retryAt = Date.now() + 60000;
    } catch {
      retryAt = Date.now() + 60000;
    } finally {
      pending = false;
    }
  }

  function resume() {
    clearInterval(timer);
    if (document.visibilityState !== "visible" || retryAt === Infinity) return;
    signal();
    timer = setInterval(signal, 5000);
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pageshow", e => { if (e.persisted) resume(); });
  window.addEventListener("pagehide", () => clearInterval(timer));
  resume();
})();
