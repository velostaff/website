(() => {
  "use strict";
  if (/^(?:(?:www\.)?keshavwithvelo\.in|(?:[a-f0-9]{8}\.)?keshavwithvelo\.pages\.dev)$/.test(location.hostname)) {
    location.replace("https://api.keshavwithvelo.in/admin/");
    return;
  }
  const $ = (s) => document.querySelector(s);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const localApi = "http://127.0.0.1:4000".replace("127.0.0.1", location.hostname);
  const directApi = local && location.port === new URL(localApi).port;
  const origin = local ? (directApi ? location.origin : localApi) : "https://api.keshavwithvelo.in";
  if (local) {
    $("#liveChoice").hidden = false;
    $("#site").insertAdjacentHTML("beforebegin", '<small class="preview-label">Local preview</small>');
    $("#site").href = directApi ? "http://127.0.0.1:8080/" : "/";
  }
  const app = $("#workspace"),
    login = $("#login");
  let token = sessionStorage.getItem("velo.admin"),
    current = "Overview",
    standardDays = null,
    revision = 0,
    timeout;
  function notice(text, bad = false) {
    const node = $("#status");
    clearTimeout(timeout);
    node.textContent = text;
    node.hidden = false;
    node.classList.toggle("error", bad);
    timeout = setTimeout(() => (node.hidden = true), bad ? 9000 : 4500);
  }
  function logout() {
    traffic?.stop();
    revision++;
    clearTimeout(searchDelay);
    loadController?.abort();
    listing = null;
    standardDays = null;
    dismiss();
    token = null;
    sessionStorage.removeItem("velo.admin");
    sessionStorage.removeItem("velo.section");
    app.replaceChildren();
    loadLogin();
    $("#desk").hidden = $("#signout").hidden = true;
  }
  async function api(path, data, method = data ? "POST" : "GET", auth = token, signal) {
    const blob = data instanceof File;
    const res = await fetch(origin + "/api/admin/" + path, {
      method,
      signal: signal ?? (method === "GET" || ["login","dev-login"].includes(path) ? AbortSignal.timeout(12000) : undefined),
      cache: "no-store",
      headers: {
        ...(auth ? { Authorization: "Bearer " + auth } : {}),
        ...(data ? { "Content-Type": blob ? "application/zip" : "application/json" } : {}),
      },
      body: data ? (blob ? data : JSON.stringify(data)) : undefined,
    });
    if (res.status === 429 && !res.headers.get("content-type")?.includes("application/json")) {
      const seconds = Number(res.headers.get("retry-after"));
      throw Error(seconds > 0 ? "Request limit reached. Retry in " + Math.ceil(seconds / 60) + " min." :
        "Request limit reached. Please wait a few minutes before retrying.");
    }
    if (!res.headers.get("content-type")?.includes("application/json"))
      throw Error("Admin API unavailable. Check the server address and reload.");
    const result = await res.json();
    if (!res.ok) {
      if (res.status === 401 && token && auth === token) {
        logout();
        throw Error("Session expired. Sign in with your admin credentials.");
      }
      throw Error(
        Object.values(result.details?.fieldErrors || {}).flat()[0] ||
          result.error ||
          "Could not complete request",
      );
    }
    return result;
  }
  async function attempt(button, handler) {
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try {
      await handler();
    } catch (err) {
      notice(
        err.message === "Failed to fetch"
          ? "Cannot reach the admin API. Check that the license server is running."
          : err.message,
        true,
      );
    } finally {
      if (button) button.disabled = false;
    }
  }
  let mode = "login";
  function showLogin(next) {
    mode = next;
    const setup = next === "setup",
      preview = next === "preview",
      form = setup || next === "login";
    login.reset();
    $("#confirm").setCustomValidity("");
    $("#local").hidden = !preview;
    $("#credentials").disabled = $("#credentials").hidden = !form;
    $("#confirm").disabled = $("#confirmLabel").hidden = !setup;
    $("#configure").hidden = !preview && !setup;
    $("#configure").textContent = setup ? "Back to preview" : "Set up local sign-in";
    $("#retry").hidden = next !== "offline";
    $("#passwordLabel").textContent = setup ? "New local password · 8+ characters" : "Password";
    login.elements.password.autocomplete = setup ? "new-password" : "current-password";
    $("#submitLogin").textContent = setup ? "Create local account" : "Sign in";
    if (local) {
      $("#loginBadge").textContent = "Velo 400X · This computer";
      const [title, description] = {
        preview: [
          "Local admin.",
          "Explore the dashboard with local data. Set up local sign-in to view saved keys with a password.",
        ],
        setup: [
          "Local sign-in.",
          "Choose an email and a new password for this computer. This replaces the preview shortcut. Keep your live password separate.",
        ],
        login: ["Local sign-in.", "Use the email and password set up for this local database."],
        loading: ["Local admin.", "Connecting to the local API…"],
        offline: ["API offline.", "Start the local license API and retry."],
      }[next];
      $("#loginTitle").textContent = title;
      $("#loginIntro").textContent = description;
    }
    login.hidden = false;
    if (setup) login.elements.email.focus();
  }
  async function loadLogin() {
    if (!local) return showLogin("login");
    showLogin("loading");
    try {
      const res = await fetch(origin + "/api/admin/local-mode", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw Error("API unavailable");
      const info = await res.json();
      if (!token) showLogin(info.preview ? "preview" : "login");
    } catch {
      if (!token) showLogin("offline");
    }
  }
  $("#retry").onclick = loadLogin;
  $("#configure").onclick = () => showLogin(mode === "preview" ? "setup" : "preview");
  login.oninput = () => $("#confirm").setCustomValidity("");
  function useAdminSession(result) {
    const next = result?.token;
    if (!next) throw Error("The server did not return an admin session.");
    token = next;
    sessionStorage.setItem("velo.admin", token);
  }
  async function signIn(action) {
    if (action === "setup" && login.elements.password.value !== $("#confirm").value) {
      $("#confirm").setCustomValidity("Both local passwords must match.");
      $("#confirm").reportValidity();
      return;
    }
    await attempt(action === "preview" ? $("#local") : $("#submitLogin"), async () => {
      $("#configure").disabled = true;
      try {
        const data = action === "preview" ? {} : Object.fromEntries(new FormData(login));
        let result = await api(action === "login" ? "login" : "dev-login", action === "login" ? data : {});
        if (action === "setup") {
          result = await api("local-setup", data, "POST", result.token);
        }
        useAdminSession(result);
        login.reset();
        $("#status").hidden = true;
        show("Overview");
      } catch (err) {
        if (action !== "login") await loadLogin();
        throw err;
      } finally {
        $("#configure").disabled = false;
      }
    });
  }
  login.onsubmit = (e) => {
    e.preventDefault();
    if (mode === "login" || mode === "setup") signIn(mode);
  };
  $("#local").onclick = () => signIn("preview");
  $("#signout").onclick = logout;
  const safe = (v) =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const field = (name, label, value = "", type = "text", extra = "") =>
    `<label>${label}<input name="${name}" type="${type}" value="${safe(value)}" ${extra}></label>`;
  const check = (name, label, on = false) =>
    `<label class="check"><input type="checkbox" name="${name}" ${on ? "checked" : ""}>${label}</label>`;
  const area = (name, label, value = "", extra = "") =>
    `<label>${label}<textarea name="${name}" ${extra}>${safe(value)}</textarea></label>`;
  const select = (name, label, options, value) =>
    `<label>${label}<select name="${name}">${options.map((x) => "<option " + (x === value ? "selected" : "") + ">" + safe(x) + "</option>").join("")}</select></label>`;
  const action = (id, title, route = "") =>
    `<button type="button" data-action="${id}" data-route="${safe(route)}">${safe(title)}</button>`;
  const form = (path, title, fields, button = "Save changes") =>
    `<form data-path="${safe(path)}"><h2>${safe(title)}</h2>${fields}<button class="primary">${button}</button></form>`;
  const row = (name, details, buttons = "") =>
    `<div class="row"><div><strong>${safe(name)}</strong><p>${safe(details)}</p></div><div class="options">${buttons}</div></div>`;
  const list = (title, rows) =>
    `<article class="wide"><h2>${safe(title)}</h2>${rows.join("") || "<p>No records yet.</p>"}</article>`;
  const dateInput = (value) => {
    const d = new Date(value);
    if (!value || isNaN(d)) return "";
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const types = ["standard", "lifetime", "trial"];
  const editions = { legacy: "AE 2019–2022", current: "AE 2023–2027" };
  const readinessNames = {
    supportAI: "Online AI (optional)",
    webhook: "Payment recovery secret",
    legacy: "AE 2019–2022 ZIP",
    current: "AE 2023–2027 ZIP",
    mail: "Email delivery",
    razorpay: "Razorpay keys",
    google: "Google sign-in",
  };
  const pages = {
    Traffic: async () => '<div class="wide traffic" id="trafficDashboard"></div>',
    async Overview() {
      const { readiness, counts, standardDays: days, demo } = await api("overview");
      rememberDuration(days);
      const stats = [
        ["Paid orders", counts.sales, "Customers"],
        ["Licenses", counts.licenses, "Licenses"],
        ["Subscribers", counts.subscribers, "Updates"],
        ["Pending reviews", counts.pending, "Reviews"],
      ];
      const tools = [
        ["Find a license", "Licenses/filter", "search"],
        ["Create license", "Licenses/manual-license", "add"],
        ["Replacements", "Replacements", "Replacements"],
        ["Customers", "Customers", "Customers"],
        ["Activation attempts", "Activity", "Activity"],
        ["Upload ZIP", "Releases/upload", "Releases"],
        ["Versions", "Releases/versions", "Releases"],
        ["Tutorial video", "Settings/tutorial", "eye"],
        ["Maintenance", "Settings/maintenance", "Settings"],
      ];
      return `${demo ? '<p class="wide sampleNote">Local sample data · Orders and licenses are test records.</p>' : ""}<div class="stats wide">${stats.map(([title,count,page],i) =>
        `<button data-action="go" data-route="${page}"><span>${icon(i ? page : "receipt")}${title}</span><b>${numberFormat.format(count)}</b>${icon("next")}</button>`).join("")}</div>
        <article class="feature"><h2>Quick actions</h2>
        <div class="shortcuts">${tools.map(([label,route,glyph]) =>
          `<button data-action="go" data-route="${route}">${icon(glyph)}${label}</button>`).join("")}</div></article>
        <article class="setup"><h2>Store setup</h2>${Object.entries(readiness).map(([key,value]) =>
          `<div class="line">${safe(readinessNames[key])}${badge(value ? "configured" : "missing")}</div>`
        ).join("")}<p>Shows configuration only. Live services are checked separately.</p></article>`;
    },
    async Releases() {
      const versions = await api("versions");
      return (
        Object.entries(editions)
          .map(([key, title]) =>
            form(
              "upload/" + key,
              title,
              field(
                "version",
                "Version",
                "",
                "text",
                'required maxlength="40" pattern="[0-9]+([.][0-9]+)*" placeholder="1.2.0"',
              ) +
                field("file", "Private ZIP", "", "file", 'accept=".zip" required') +
                area("notes", "Release notes", "", "maxlength=900") +
                check("announce", "Email subscribers on release") +
                action("previewRelease", "Preview release email") +
                '<iframe hidden title="Release email preview" sandbox=""></iframe><p>This replaces the active download for this edition only.</p><output></output>',
              "Upload & publish",
            ),
          )
          .join("") +
        form(
          "versions",
          "Register a private ZIP",
          field("version", "Version", "", "text", 'required maxlength="40"') +
            field(
              "downloadPath",
              "Existing server file",
              "",
              "text",
              'required placeholder="storage/extensions/filename.zip"',
            ) +
            area("notes", "Version notes", "", "maxlength=1000") +
            "<p>For an existing 2023–2027 ZIP on this server. To publish a new file, use the edition upload above.</p>" +
            check("isActive", "Make this the active 2023–2027 release"),
          "Save version",
        ) +
        list(
          "Release history",
          versions.map((v) =>
            row(editions[v.edition] + " · " + v.version + (v.is_active ? " · Active" : ""), v.notes),
          ),
        )
      );
    },
    async Updates() {
      const { count, campaigns, mailReady } = await api("campaigns");
      return (
        form(
          "campaigns",
          "Product announcement",
          "<p>" +
            count +
            " opted-in subscribers. " +
            (mailReady ? "" : "Set up SMTP or Resend to send email.") +
            "</p>" +
            field("subject", "Subject", "", "text", "required minlength=3 maxlength=110") +
            area("body", "Message", "", "rows=7 required minlength=5 maxlength=4000") +
            field("due", "Launch date and time · local, optional", "", "datetime-local") +
            action("preview", "Preview email"),
          "Schedule or send",
        ) +
        '<article><h2>Email preview</h2><iframe title="Email preview" sandbox=""></iframe></article>' +
        list(
          "Campaigns",
          campaigns.map((c) =>
            row(
              c.subject,
              new Date(c.due).toLocaleString() +
                " · " +
                (c.sent || 0) +
                " sent · " +
                (c.queued || 0) +
                " queued · " +
                (c.failed || 0) +
                " failed",
              c.queued ? action("cancel", "Cancel remaining", "campaigns/" + c.id + "/cancel") : "",
            ),
          ),
        )
      );
    },
    async Reviews() {
      const items = await api("reviews");
      return list(
        "Verified license reviews",
        items.map((r) =>
          row(
            [r.name, r.city, r.rating + "/5", r.state].filter(Boolean).join(" · "),
            r.comment,
            action("approved", "Approve", "reviews/" + r.id) + action("hidden", "Hide", "reviews/" + r.id),
          ),
        ),
      );
    },
    async Settings() {
      const definitions = {
        "offer-banner": [
          "Announcement",
          (s) =>
            field("text", "Banner text", s.text, "text", "maxlength=220") +
            check("isActive", "Show banner", s.isActive),
        ],
        "promo-timer": [
          "Countdown",
          (s) =>
            field("badge", "Label", s.badge, "text", "maxlength=40") +
            field("endsAt", "End time · local", dateInput(s.endsAt), "datetime-local") +
            check("isActive", "Show timer", s.isActive),
        ],
        maintenance: [
          "Maintenance",
          (s) =>
            area("message", "Store message", s.message, "maxlength=220") +
            check("isActive", "Pause the storefront", s.isActive),
        ],
        tutorial: [
          "Tutorial video",
          (s) =>
            field("youtubeUrl", "Website tutorial URL or video ID", s.youtubeUrl) +
            action("clearVideo", "Clear link"),
        ],
        "checkout-coupons": ["Checkout", (s) => check("isEnabled", "Show the coupon field", s.isEnabled)],
      };
      return (
        await Promise.all(
          Object.entries(definitions).map(async ([key, [title, fields]]) => {
            const path = "settings/" + key;
            return form(path, title, fields(await api(path)));
          }),
        )
      ).join("");
    },
    async Pricing() {
      const plans = await api("pricing/plans");
      return plans
        .map((p) =>
          form(
            "pricing/plans/" + encodeURIComponent(p.key),
            p.key,
            field("title", "Plan name", p.title, "text", "required maxlength=80") +
              field(
                "amount",
                "Price in " + safe(p.currency),
                p.amount / 100,
                "number",
                "required min=1 step=0.01",
              ) +
              field("currency", "Currency", p.currency, "text", "readonly") +
              select("licenseType", "License", types, p.licenseType) +
              area("description", "Description", p.description, "required maxlength=160") +
              check("isActive", "Available for sale", p.isActive),
          ),
        )
        .join("");
    },
    async Coupons() {
      const items = await api("pricing/coupons");
      return (
        form(
          "pricing/coupons",
          "Add or update code",
          field("code", "Coupon code", "", "text", "required minlength=2 maxlength=40") +
            select("discountType", "Discount", ["percent", "fixed"]) +
            field(
              "discountValue",
              "Value in percent or whole currency units",
              "",
              "number",
              "required min=1",
            ) +
            select("currency", "Currency (blank for both)", ["", "INR", "USD"]) +
            field("maxRedemptions", "Redemption limit", "", "number", "min=1") +
            field("expiresAt", "Expiry · local", "", "datetime-local") +
            check("isActive", "Enabled", true),
        ) +
        list(
          "Coupon library",
          items.map((c) => {
            const path = "pricing/coupons/" + encodeURIComponent(c.code);
            return row(
              c.code,
              (c.discountType === "percent"
                ? c.discountValue + "%"
                : c.discountValue / 100 + " " + c.currency) +
                " · " +
                c.redeemedCount +
                " used",
              action("toggle", c.isActive ? "Disable" : "Enable", path + "/toggle") +
                action("delete", "Delete", path),
            );
          }),
        )
      );
    },
    Licenses: null,
    async Replacements() {
      const items = await api("replacements");
      return (
        '<article class="wide"><h2>Find a paid order</h2><p>The old key is retired once the mail provider accepts the replacement. Check orders marked for review before issuing another license.</p>' +
        field("filter", "Search by customer, reason, key ending or payment ID", "", "search") +
        "</article>" +
        list(
          "Paid orders · " + items.length,
          items.map((item) => {
            const reason = item.kind === "lost" ? "Lost key" : "Device transfer";
            const delivery = {
              pending: "Queued",
              sending: "Sending",
              failed: "Email failed",
              review: "Needs review",
              sent: "Email sent",
            }[item.state];
            const ending =
              "•••• " + item.previous + (item.replacement ? " → •••• " + item.replacement : "");
            const retry =
              item.state === "failed"
                ? action("retryDelivery", "Retry email", "replacements/" + item.id + "/retry")
                : "";
            const timestamp = new Date(item.paid).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
            });
            return `<div class="row replacement-order">
                <div><strong>${safe(item.name || item.email)}</strong>
                <p>${safe(item.email)}<br>${safe(timestamp)}</p></div>
                <div><strong>${reason} · ₹${safe(item.amount / 100)}</strong>
                <p>${safe(ending)}<br>${safe(item.payment_id)} · ${safe(item.order_id)}</p></div>
                <div class="delivery-state"><small data-state="${safe(item.state)}">${safe(delivery)}</small>
                ${item.backup_pending ? "<small>Backup pending</small>" : ""}${retry}</div>
              </div>`;
          }),
        )
      );
    },
    Customers: null,
    Activity: null,
  };
  const icons = {
    Traffic: "M3 3v18h18 M7 16l4-6 4 3 6-9 M16 4h5v5",
    Overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    Licenses: "M14.5 15a6.5 6.5 0 1 0-6-6L2 15.5V22h5v-3h3v-3h3z M16 8h.01",
    Customers: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M16 3a4 4 0 0 1 0 8 M18 14a5 5 0 0 1 4 5v2",
    Activity: "M2 12h5l3-9 4 18 3-9h5",
    Replacements: "M20 4v5h-5 M20 9a8.5 8.5 0 0 0-15-2 M4 20v-5h5 M4 15a8.5 8.5 0 0 0 15 2",
    Releases: "M12 3l9 5v9l-9 5-9-5V8z M3 8l9 5 9-5 M12 13v9 M7.5 5.5l9 5",
    Pricing: "M4 4h16 M4 9h16 M7 4h3a5 5 0 0 1 0 10H6l9 8",
    Coupons: "M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M14 5v2m0 4v2m0 4v2",
    Reviews: "M12 2l3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3L7 14.4l-5.1-5 7-1z",
    Updates: "M3 5h18v14H3z M3 6l9 7 9-7",
    Settings: "M3 7h3m5 0h10M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0 M3 17h10m5 0h3 M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0",
    search: "M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0 M15 15l6 6",
    next: "M9 6l6 6-6 6", previous: "M15 6l-6 6 6 6",
    add: "M12 4v16M4 12h16", close: "M6 6l12 12M6 18 18 6",
    check: "M4 12l5 5 11-11", copy: "M8 8h13v13H8z M16 5V3H3v13h2",
    eye: "M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0",
    more: "M5 12h.2m6.8 0h.2m6.8 0h.2",
    refresh: "M20 4v6h-6 M20 10a8.3 8.3 0 1 0-.4 5",
    receipt: "M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2 M2 9h20 M6 15h3",
    lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 15v2",
  };
  const icon = (name) => `<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === "more" ? 3.5 : 1.75}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
  const traffic = window.createTrafficPanel?.({ api, icon, safe });
  const descriptions = {
    Traffic: "Worldwide storefront activity.",
    Overview: "Store performance and quick actions.",
    Licenses: "Find an existing key or create a manual license.",
    Customers: "View purchases, email delivery and linked licenses.",
    Activity: "Recent extension activation attempts, including failed attempts.",
    Replacements: "Track lost keys, device transfers and email retries.",
    Releases: "Manage downloads for both editions of Velo 400X.",
    Pricing: "Edit plans and availability by payment region.",
    Coupons: "Create discounts and manage redemption limits.",
    Reviews: "Moderate reviews from verified customers.",
    Updates: "Preview, schedule and send product emails.",
    Settings: "Manage storefront messages, checkout and installation help.",
  };
  const groups = {
    Workspace: ["Overview", "Traffic", "Licenses", "Customers", "Activity", "Replacements"],
    Store: ["Releases", "Pricing", "Coupons", "Reviews", "Updates", "Settings"],
  };
  $("nav").innerHTML = Object.entries(groups).map(([group, pages]) =>
    `<small>${group}</small>` + pages.map(label =>
      `<button data-action="go" data-route="${label}">${icon(label)}${label}</button>`
    ).join("")).join("");
  $("#reload").innerHTML = icon("refresh") + "<span>Refresh</span>";
  $("#issue").innerHTML = icon("add") + "Create license";
  function rememberDuration(days) {
    if (!token) return;
    standardDays = Number.isFinite(days) && days >= 0 ? days : null;
    $("#issue").disabled = standardDays === null;
    if (current === "Licenses") {
      $("#description").textContent = standardDays === null
        ? "Refresh to load the license settings before creating a key."
        : "Standard · " + (standardDays === 0 ? "No expiry" : standardDays + " days") + " · One device";
    }
  }
  const records = {
    Licenses: {
      placeholder: "Name, email or last 4 characters",
      headings: ["Customer", "License key", "Status", "Plan", "Created", "Actions"],
      statuses: ["active", "inactive", "blocked", "expired", "replaced"],
      render: licenseRow,
    },
    Customers: {
      placeholder: "Customer name or email",
      headings: ["Customer", "Licenses", "Purchases & delivery", "Joined"],
      render: customerRow,
    },
    Activity: {
      placeholder: "Email, last 4 or reason",
      headings: ["Activation email", "Key ending", "Result", "Reason", "Time"],
      statuses: ["success", "failed"],
      render: a => [
        safe(a.email || "Unknown"), ending(a.license_hint), badge(a.result), safe(a.reason || "—"), when(a.created_at)
      ],
    },
  };
  const dates = new Intl.DateTimeFormat("en-GB", {day:"numeric",month:"short",year:"numeric"});
  const times = new Intl.DateTimeFormat("en-US", {hour:"numeric",minute:"2-digit"});
  const date = v => new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v) ? v.replace(" ","T")+"Z" : v);
  const when = (v, source) => {
    const instant = date(v);
    if (!v || isNaN(instant)) return "—";
    const label = {manual:"Manual",purchase:"Purchase",replacement:"Replacement"}[source];
    return `<time datetime="${instant.toISOString()}">${dates.format(instant)}</time>
      <small>${label ? label + " · " : ""}${times.format(instant)}</small>`;
  };
  const ending = v => v ? `<code>•••• ${safe(String(v).slice(-4))}</code>` : "—";
  const badge = state => `<span class="badge" data-state="${safe(state)}">${safe(state)}</span>`;
  const numberFormat = new Intl.NumberFormat("en-IN");
  const customer = row => {
    const initials = (row.name || row.email || "?").trim().split(/\s+/).slice(0,2).map(w => w[0]).join("");
    return `<div class="person"><span class="avatar" aria-hidden="true">${safe(initials)}</span><div><b>${safe(row.name || "Customer")}</b><small>${safe(row.email)}</small></div></div>`;
  };
  function licenseRow(l, index, canView) {
    const expired = l.expiry_date && date(l.expiry_date) < new Date();
    const state = l.retired ? "replaced" : expired && l.status !== "blocked" ? "expired" : l.status;
    const usable = ["active","inactive"].includes(state);
    const available = l.source && usable && canView;
    const label = !l.source ? "Last 4 only" : !usable ? "Unavailable" : canView ? "View key" : "Owner only";
    const hint = `<span>${ending(l.license_hint)}<small>${label}</small></span>`;
    const keyCell = available
      ? `<button type="button" class="keyCell" data-row="view" data-index="${index}"
          aria-label="View full license key ending in ${safe(l.license_hint)}" aria-haspopup="dialog"
          title="View full license key"><span class="keyEye">${icon("eye")}</span>${hint}</button>`
      : `<div class="keyCell"><span class="keyLocked">${icon("lock")}</span>${hint}</div>`;
    const expiry = l.expiry_date && !isNaN(date(l.expiry_date)) ? dates.format(date(l.expiry_date)) : "No expiry";
    return [
      customer(l), keyCell, badge(state),
      `<span class="plan">${safe(l.license_type)}</span><small>${expiry}</small>`, when(l.created_at, l.source),
      l.retired ? "—" : `<button class="more" data-row="manage" data-index="${index}" aria-label="Manage license ending ${safe(l.license_hint)}">${icon("more")}</button>`,
    ];
  }
  function customerRow(u, index) {
    const payments = u.purchase_history.map(p => `<div class="payment">${safe(p.paymentId)}
      <small>${p.amount == null ? "" : safe(p.currency || "")+" "+(p.amount / 100).toFixed(2)+" · "}Email ${safe(p.delivery)}</small></div>`);
    return [
      customer(u),
      `<button class="view" data-row="licenses" data-index="${index}">${u.license_count} ${u.license_count === 1 ? "license" : "licenses"} ${icon("next")}</button>`,
      payments.length ? payments[0] + (payments.length > 1 ? `<details><summary>${payments.length - 1} more</summary>${payments.slice(1).join("")}</details>` : "") : "No purchases",
      when(u.created_at),
    ];
  }
  let listing, searchDelay, loadController;
  const pageSize = () => {
    const size = Number(localStorage.getItem("velo.pageSize"));
    return [10,20,50].includes(size) ? size : 20;
  };
  function resetListing(q = "") {
    listing = { page:1, size:pageSize(), status:"", oldest:false, q, exactEmail:!!q };
  }
  function renderRecords(name) {
    const spec = records[name];
    const option = (value, text, current) =>
      `<option value="${value}" ${value === current ? "selected" : ""}>${text}</option>`;
    app.innerHTML = `<article class="wide records" data-table="${name}">
      <div class="filters">
        <label class="find">${icon("search")}<input type="search" name="filter" aria-label="Search ${name}" placeholder="${spec.placeholder}" maxlength="254" autocomplete="off" spellcheck="false" /></label>
        ${spec.statuses ? `<select id="states" aria-label="Filter by status"><option value="">All statuses</option>
          ${spec.statuses.map(s => option(s,s[0].toUpperCase()+s.slice(1),listing.status)).join("")}</select>` : ""}
        <select id="order" aria-label="Sort records">${option(0,"Newest first",+listing.oldest)}${option(1,"Oldest first",+listing.oldest)}</select>
      </div>
      <div class="results" aria-live="polite"></div>
      <div class="pagination"></div>
    </article>`;
    const search = $('[name="filter"]');
    search.value = listing.q;
    search.oninput = () => {
      listing.q = search.value;
      listing.exactEmail = false;
      listing.page = 1;
      loadController?.abort();
      clearTimeout(searchDelay);
      searchDelay = setTimeout(loadRows, 220);
    };
    if ($("#states")) $("#states").onchange = e => {
      listing.status = e.target.value;
      listing.page = 1;
      loadRows();
    };
    $("#order").onchange = e => {
      listing.oldest = e.target.value === "1";
      listing.page = 1;
      loadRows();
    };
    loadRows();
  }
  function loadError(target, err, retry) {
    target.innerHTML = `<div class="wide empty"><h2>Couldn’t load this section</h2><p>${safe(err.name === "TimeoutError" ? "The server took too long to respond." : err.message)}</p><button>Try again</button></div>`;
    target.querySelector("button").onclick = retry;
  }
  async function loadRows() {
    clearTimeout(searchDelay);
    loadController?.abort();
    const results = $(".results"), footer = $(".pagination");
    if (!results) return;
    const spec = records[current], controller = loadController = new AbortController();
    const deadline = setTimeout(() => controller.abort(new DOMException("Timed out","TimeoutError")), 12000);
    const valid = () => results.isConnected && !controller.signal.aborted;
    results.setAttribute("aria-busy","true");
    if (!results.firstChild) results.innerHTML = skeleton;
    try {
      const { rows, page, pages, size, total, owner, standardDays: days } = await api("records/"+current.toLowerCase(), listing, "POST", token, controller.signal);
      const setup = local && current === "Licenses" && !owner &&
        await api("local-mode", undefined, "GET", token, controller.signal).then(info => info.preview === true, () => false);
      if (!valid()) return;
      rememberDuration(days);
      listing.page = page;
      const heading = spec.headings.map(h => `<th scope="col">${h}</th>`).join("");
      const body = rows.map((r,i) => `<tr>${spec.render(r,i,owner || setup).map((v,j) =>
        `<td data-label="${spec.headings[j]}">${v}</td>`).join("")}</tr>`).join("");
      const filtered = listing.q || listing.status;
      results.innerHTML = rows.length
        ? `<table aria-label="${current}"><thead><tr>${heading}</tr></thead><tbody>${body}</tbody></table>`
        : `<div class="empty">${icon(filtered ? "search" : current)}<h2>${filtered ? "No matches" : "No "+current.toLowerCase()+" yet"}</h2>
          ${filtered ? '<button data-row="reset">Clear filters</button>' : current === "Licenses" ? "<p>New purchases and manual keys will appear here.</p>" : ""}</div>`;
      results.onclick = e => {
        const b = e.target.closest("[data-row]");
        if (!b || !valid()) return;
        const record = rows[Number(b.dataset.index)];
        switch (b.dataset.row) {
          case "reset": resetListing(); renderRecords(current); break;
          case "view": viewKey(record, setup); break;
          case "manage": manageKey(record); break;
          case "licenses": show("Licenses",record.email); window.scrollTo(0,0); break;
        }
      };
      footer.innerHTML = `<span>${total ? numberFormat.format((page-1)*size+1)+"–"+numberFormat.format((page-1)*size+rows.length)+" of " : ""}${numberFormat.format(total)} records</span>
        <label>Rows <select aria-label="Rows per page">${[10,20,50].map(n=>`<option ${size === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <div><button aria-label="Previous page" ${page === 1 ? "disabled" : ""}>${icon("previous")}</button>
        ${page} / ${pages}<button aria-label="Next page" ${page === pages ? "disabled" : ""}>${icon("next")}</button></div>`;
      footer.querySelector("select").onchange = e => {
        listing.size = Number(e.target.value);
        localStorage.setItem("velo.pageSize", listing.size);
        listing.page = 1;
        loadRows();
      };
      footer.querySelectorAll("button").forEach((btn,i) => btn.onclick = () => {
        listing.page = page + (i ? 1 : -1);
        window.scrollTo(0,0);
        loadRows();
      });
    } catch (err) {
      if (valid() || (results.isConnected && loadController === controller && err.name === "TimeoutError")) {
        footer.replaceChildren();
        results.onclick = null;
        loadError(results,err,loadRows);
      }
    } finally {
      clearTimeout(deadline);
      if (loadController === controller) results.removeAttribute("aria-busy");
    }
  }
  const dialog = $("#licenseDialog");
  let hideTimer;
  function dismiss() {
    clearTimeout(hideTimer);
    dialog.close();
    dialog.replaceChildren();
  }
  window.addEventListener("pagehide", dismiss);
  dialog.oncancel = e => {
    e.preventDefault();
    if (!dialog.matches("[aria-busy=true]")) dismiss();
  };
  function pop(title, body) {
    clearTimeout(hideTimer);
    dialog.innerHTML = `<div class="dialogTop"><span>${icon("Licenses")}Velo 400X</span>
      <button aria-label="Close" type="button">${icon("close")}</button></div>
      <h2 id="dialogHeading">${title}</h2>${body}<p role="alert"></p>`;
    dialog.querySelector("button").onclick = dismiss;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector("input, .primary, .done")?.focus();
  }
  async function runDialog(btn, handler) {
    if (dialog.getAttribute("aria-busy") === "true") return;
    const close = dialog.querySelector("button");
    const message = dialog.querySelector("[role=alert]");
    message.textContent = "";
    btn.disabled = close.disabled = true;
    dialog.setAttribute("aria-busy","true");
    try { await handler(); }
    catch (err) { message.textContent = err.message; }
    finally {
      btn.disabled = close.disabled = false;
      dialog.removeAttribute("aria-busy");
    }
  }
  function displayKey(result, created) {
    pop(created ? "License created" : "Saved license key", `<p class="recipient">${safe(result.email)}</p>
      ${created && result.licenseType ? `<p><span class="plan">${safe(result.licenseType)}</span> · ${result.expiryDate ? "Expires " + dates.format(date(result.expiryDate)) : "No expiry"} · One device</p>` : ""}
      <div class="keyBox"><small>Full license key</small><output></output>
        <div role="status"></div></div>
      <p>${created ? "Manual licenses are shared by you. No email was sent." : "Share only with the verified license owner."}</p>
      ${result.saved === false ? '<p class="warning">Recovery storage unavailable. Save a copy before closing.</p>' : ""}
      <div class="dialogActions"><button class="done">Done</button><button class="primary">${icon("copy")}Copy key</button></div>`);
    const output = dialog.querySelector("output");
    output.textContent = result.licenseKey;
    const status = dialog.querySelector("[role=status]");
    async function copy() {
      try {
        await navigator.clipboard.writeText(output.textContent);
        status.innerHTML = icon("check") + "Copied to clipboard";
      } catch {
        if (!output.isConnected) return;
        const range = document.createRange();
        range.selectNodeContents(output);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = "Key selected. Use Copy or Ctrl+C.";
      }
    }
    dialog.querySelector(".primary").onclick = copy;
    dialog.querySelector(".done").onclick = dismiss;
    if (created) copy();
    if (result.saved !== false) hideTimer = setTimeout(dismiss, 90000);
  }
  function createKey() {
    if (standardDays === null) return notice("Refresh Licenses to load the server’s validity settings.", true);
    pop("Create license", `<p>Enter the customer’s activation details. You’ll share the key manually.</p>
      <form data-path="manual-license">
      ${field("name","Customer name","","text",'required minlength="2" maxlength="80" autocomplete="off" placeholder="Full name"')}
      ${field("email","Activation email","","email",'required autocomplete="off" placeholder="customer@example.com"')}
      <div class="pair">${select("licenseType","License type",types)}
      ${field("expiryDays","Validity in days","","number",'min="0" max="3650" placeholder="Store default"')}</div>
      <p id="duration" aria-live="polite"></p>
      <button class="primary">${icon("add")}Generate & copy</button></form>`);
    const f = dialog.querySelector("form");
    const days = f.elements.expiryDays;
    const updateDuration = () => {
      const type = f.elements.licenseType.value;
      days.disabled = type === "lifetime" || (type === "standard" && standardDays === 0);
      days.required = type === "trial";
      days.min = days.required ? 1 : 0;
      days.value = "";
      days.parentElement.firstChild.textContent = days.disabled ? "Validity" : "Validity in days";
      days.placeholder = days.disabled ? "No expiry" : days.required ? "Required" : standardDays + " days";
      $("#duration").textContent = days.disabled ? "Permanent on one device. Choose Trial to set an end date." : days.required
        ? "Enter the number of days for the trial." : "Leave blank for " + standardDays + " days or use 0 for no expiry.";
    };
    f.elements.licenseType.onchange = updateDuration;
    updateDuration();
    f.onsubmit = e => {
      e.preventDefault();
      const data = values(f);
      if (days.disabled) data.expiryDays = 0;
      const duration = data.expiryDays ?? standardDays;
      if (!confirm("Create a " + data.licenseType + " license for " + data.email +
        " (" + (duration === 0 ? "no expiry" : duration + " days") + ")?")) return;
      runDialog(f.querySelector(".primary"), async () => {
        const result = await api("manual-license",data);
        if (!f.isConnected) return;
        resetListing();
        renderRecords("Licenses");
        displayKey(result,true);
      });
    };
  }
  $("#issue").onclick = createKey;
  function viewKey(row, setup = false) {
    const intro = setup
      ? "Set up a local owner login once to view saved keys. This replaces the preview shortcut. Use a test email and a separate password."
      : `Confirm your owner password to view the key ending in <b>${safe(row.license_hint)}</b>. This access is logged.`;
    const fields = setup
      ? field("email", "Local admin email", "", "email", 'autocomplete="off" required') +
        field("password", "New local password · 8+ characters", "", "password", 'autocomplete="new-password" minlength="8" required') +
        field("repeat", "Confirm local password", "", "password", 'autocomplete="new-password" minlength="8" required')
      : field("password","Admin password","","password",'autocomplete="current-password" required');
    pop(setup ? "Set up local sign-in" : "View license key", `${customer(row)}
      <p>${intro}</p><form>${fields}
      <button class="primary">${icon("lock")}${setup ? "Create local login & view key" : "View key"}</button></form>`);
    const f = dialog.querySelector("form");
    f.onsubmit = e => {
      e.preventDefault();
      runDialog(f.querySelector(".primary"), async () => {
        const password = f.elements.password.value;
        if (setup) {
          if (password !== f.elements.repeat.value) throw Error("Both local passwords must match.");
          const account = await api("local-setup", {email:f.elements.email.value, password});
          if (!f.isConnected) return;
          useAdminSession(account);
          loadRows();
        }
        f.reset();
        try {
          const result = await api("licenses/"+row.id+"/reveal", {password});
          if (f.isConnected) displayKey(result,false);
        } catch (error) {
          if (!setup || !f.isConnected) throw error;
          viewKey(row);
          dialog.querySelector("[role=alert]").textContent = error.message;
        }
      });
    };
  }
  function manageKey(row) {
    const blocked = row.status === "blocked";
    const operations = [
      [blocked ? "Unblock" : "Block", blocked ? "Restore access to this license." : "Pause access on all devices.", blocked ? "/unblock" : "/block"],
      ["Reset device", "Clear the current device binding.", "/reset-device"],
      ["Revoke", "Block access and clear the linked device.", ""],
    ];
    pop("Manage license", `${customer(row)}<div class="keySummary">${ending(row.license_hint)} ${badge(row.status)}</div>
      ${operations.map(([label,detail])=>`<div class="operation"><p>${detail}</p><button>${label}</button></div>`).join("")}`);
    dialog.querySelectorAll(".operation button").forEach((btn,i) => btn.onclick = () => {
      const [label,,suffix] = operations[i];
      if (!confirm(`${label} license ending ${row.license_hint} for ${row.email}?`)) return;
      runDialog(btn, async () => {
        await api("licenses/"+row.id+suffix,{},suffix ? "POST":"DELETE");
        if (!btn.isConnected) return;
        dismiss();
        notice("License updated.");
        loadRows();
      });
    });
  }
  const skeleton = '<div class="skeleton wide" role="status" aria-label="Loading"><i></i><i></i><i></i></div>';
  async function show(name, query) {
    if (!Object.hasOwn(pages, name)) return;
    clearTimeout(searchDelay);
    loadController?.abort();
    if (name !== current || query !== undefined || !listing) resetListing(query);
    current = name;
    sessionStorage.setItem("velo.section", name);
    const stamp = ++revision;
    login.hidden = true;
    $("#signout").hidden = $("#desk").hidden = false;
    $("#title").textContent = name;
    traffic?.start(name);
    $("#description").textContent = descriptions[name];
    $("#issue").hidden = name !== "Licenses";
    $("#issue").disabled = standardDays === null;
    document.querySelectorAll("nav button").forEach(b =>
      b.setAttribute("aria-pressed", String(b.dataset.route === name)));
    const activeTab = $("nav [aria-pressed=true]");
    if (activeTab && activeTab.parentElement.scrollWidth > activeTab.parentElement.clientWidth)
      activeTab.scrollIntoView({ block: "nearest", inline: "center" });
    if (records[name]) return renderRecords(name);
    app.innerHTML = skeleton;
    try {
      const html = await pages[name]();
      if (stamp !== revision) return;
      app.innerHTML = html;
      if (name === "Traffic") {
        if (!traffic) throw Error("Reload to open traffic reports.");
        traffic.open($("#trafficDashboard"));
      }
      const search = app.querySelector("[name=filter]");
      if (search)
        search.oninput = () => {
          for (const item of app.querySelectorAll(".row"))
            item.hidden = !item.textContent.toLowerCase().includes(search.value.toLowerCase());
        };
    } catch (err) {
      if (stamp === revision) loadError(app,err,() => show(current));
    }
  }
  $("#reload").onclick = () => show(current);
  function values(f) {
    const data = Object.fromEntries(new FormData(f));
    for (const i of f.elements) {
      if (!i.name) continue;
      if (i.type === "checkbox") data[i.name] = i.checked;
      if (i.type === "number") data[i.name] = i.value === "" ? undefined : Number(i.value);
      if (i.type === "datetime-local") data[i.name] = i.value ? new Date(i.value).toISOString() : "";
    }
    if ("due" in data) data.due = data.due ? Date.parse(data.due) : undefined;
    if ("amount" in data) data.amount = Math.round(data.amount * 100);
    if (data.discountType === "fixed") data.discountValue *= 100;
    return data;
  }
  async function preview(f) {
    if (!f.reportValidity()) return;
    const data = values(f);
    const result = await api("campaigns/preview", data);
    if (!f.isConnected) return;
    $("iframe").srcdoc = result.html;
    return data;
  }
  $("#desk").onclick = (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const { action: id, route } = btn.dataset;
    if (id === "go") {
      const [section, target] = route.split("/");
      show(section).then(() => {
        if (!target || current !== section) return;
        if (target === "manual-license") return createKey();
        const node =
          target === "filter"
            ? app.querySelector('[name="filter"]')
            : app.querySelector('form[data-path*="' + target + '"]');
        node?.scrollIntoView({ block: "center", behavior: "instant" });
        (node?.matches("input") ? node : node?.querySelector("input,textarea"))?.focus({
          preventScroll: true,
        });
      });
      window.scrollTo(0, 0);
      return;
    }
    attempt(btn, async () => {
      if (id === "clearVideo") {
        btn.form.elements.youtubeUrl.value = "";
        btn.form.elements.youtubeUrl.focus();
        return;
      }
      if (id === "retryDelivery" && !confirm("Resend the same replacement key to the registered email?"))
        return;
      if (id === "preview") return preview(btn.form);
      if (id === "previewRelease") {
        const f = btn.form;
        if (!f.elements.version.reportValidity()) return;
        const edition = f.dataset.path.split("/")[1],
          { version, notes } = values(f);
        const { html } = await api("campaigns/release-preview", { edition, version, notes });
        const frame = f.querySelector("iframe");
        frame.srcdoc = html;
        frame.hidden = false;
        return;
      }
      if (["delete", "change", "cancel"].includes(id) && !confirm(btn.textContent + " this record?"))
        return;
      const data = ["approved", "hidden"].includes(id) ? { state: id } : {};
      await api(route, data, id === "delete" ? "DELETE" : "POST");
      notice("Saved");
      show(current);
    });
  };
  app.addEventListener("input", (e) => {
    const f = e.target.form;
    if (f?.dataset.path?.startsWith("upload/") && ["notes", "version"].includes(e.target.name))
      f.querySelector("iframe").hidden = true;
  });
  app.onsubmit = (e) => {
    e.preventDefault();
    const f = e.target,
      path = f.dataset.path,
      btn = f.querySelector(".primary"),
      data = values(f);
    attempt(btn, async () => {
      if (path.startsWith("upload/")) {
        if (!data.file.size || !data.file.name.toLowerCase().endsWith(".zip"))
          throw Error("Select a ZIP file.");
        if (
          !confirm(
            "Publish " + data.file.name + (data.announce ? " and email all opted-in subscribers?" : "?"),
          )
        )
          return;
        const query = new URLSearchParams({
          edition: path.split("/")[1],
          version: data.version,
          notes: data.notes,
          isActive: "true",
          announce: data.announce,
        });
        f.querySelector("output").textContent = "Uploading " + data.file.name + "…";
        try {
          await api("versions/upload?" + query, data.file);
        } finally {
          f.querySelector("output").textContent = "";
        }
      } else if (path === "campaigns") {
        if (!(await preview(f))) return;
        if (
          !confirm(
            (data.due
              ? "Schedule this email for " + new Date(data.due).toLocaleString()
              : "Send this email now") + " to all opted-in subscribers?",
          )
        )
          return;
        const result = await api(path, data);
        notice(result.queued + " messages queued.");
        show(current);
        return;
      } else {
        if (data.discountType === "percent" && data.discountValue > 100)
          throw Error("Use a percentage up to 100.");
        if (data.discountType === "fixed" && !data.currency)
          throw Error("Select a currency for a fixed discount.");
        await api(path, data, path.startsWith("pricing/plans/") ? "PUT" : "POST");
      }
      notice("Changes saved.");
      if (f.isConnected && !path.startsWith("settings/") && !path.startsWith("pricing/plans/"))
        show(current);
    });
  };
  if (token) {
    const section = sessionStorage.getItem("velo.section");
    show(Object.hasOwn(pages, section) ? section : current);
  }
  if (!token) loadLogin();
})();
