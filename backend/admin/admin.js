(() => {
  "use strict";
  if (/^[a-f0-9]{8}\.keshavwithvelo\.pages\.dev$/.test(location.hostname)) {
    location.replace("https://api.keshavwithvelo.in/admin/");
    return;
  }
  const $ = (s) => document.querySelector(s);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const origin = local
    ? location.port === "4000"
      ? location.origin
      : "http://127.0.0.1:4000"
    : "https://api.keshavwithvelo.in";
  if (local) {
    $("#liveChoice").hidden = false;
    $("#site").insertAdjacentHTML("beforebegin", '<small class="preview-label">Local preview</small>');
    $("#site").href = location.port === "4000" ? "http://127.0.0.1:8080/" : "/";
  }
  const app = $("#workspace"),
    login = $("#login");
  let token = sessionStorage.getItem("velo.admin"),
    current = "Overview",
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
    revision++;
    token = null;
    sessionStorage.removeItem("velo.admin");
    sessionStorage.removeItem("velo.section");
    app.replaceChildren();
    loadLogin();
    $("#desk").hidden = $("#signout").hidden = true;
  }
  async function api(path, data, method = data ? "POST" : "GET", auth = token) {
    const blob = data instanceof File;
    const res = await fetch(origin + "/api/admin/" + path, {
      method,
      cache: "no-store",
      headers: {
        ...(auth ? { Authorization: "Bearer " + auth } : {}),
        ...(data ? { "Content-Type": blob ? "application/zip" : "application/json" } : {}),
      },
      body: data ? (blob ? data : JSON.stringify(data)) : undefined,
    });
    if (!res.headers.get("content-type")?.includes("application/json"))
      throw Error("Admin API unavailable. Check the server address and reload.");
    const result = await res.json();
    if (!res.ok) {
      if (res.status === 401 && token) {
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
          "This preview has its own database. Open the dashboard to test the store with local data.",
        ],
        setup: [
          "Local sign-in.",
          "Choose an email and a new password for this computer. This replaces the preview shortcut. Keep your live password separate.",
        ],
        login: ["Local sign-in.", "Use the email and password set up for this local database."],
        loading: ["Local admin.", "Connecting to the local API…"],
        offline: ["API offline.", "Start the local license API on port 4000 and retry."],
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
        if (!result?.token) throw Error("The server did not return an admin session.");
        token = result.token;
        sessionStorage.setItem("velo.admin", token);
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
    async Overview() {
      const { readiness, counts } = await api("overview");
      const stats = [
        ["Paid orders", counts.sales, "Customers"],
        ["Licenses", counts.licenses, "Licenses"],
        ["Subscribers", counts.subscribers, "Updates"],
        ["Pending reviews", counts.pending, "Reviews"],
      ];
      return `<div class="stats wide">${stats.map(([title, count, page]) => `<button data-action="go" data-route="${page}">${title}<b>${count}</b></button>`).join("")}</div>
    <article class="feature"><small>Velo 400X</small><h2>Store tools.</h2>
    <div class="shortcuts">${[
      ["License search", "Licenses/filter"],
      ["₹69 replacements", "Replacements"],
      ["Manual license", "Licenses/manual-license"],
      ["Maintenance", "Settings/maintenance"],
      ["Tutorial video", "Settings/tutorial"],
      ["Versions", "Releases/versions"],
      ["Upload ZIP", "Releases/upload"],
      ["Customers", "Customers"],
      ["Activation attempts", "Activity"],
    ]
      .map(([name, path]) => action("go", name, path))
      .join("")}</div></article>
    <article><h2>Store setup</h2>${Object.entries(readiness)
      .map(
        ([key, value]) =>
          `<div class="line">${readinessNames[key]}<small class="${value ? "ok" : ""}">${value ? "Configured" : "Missing"}</small></div>`,
      )
      .join("")}<p>Checks files and configuration. Test live connections separately.</p></article>`;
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
    async Licenses() {
      const licenses = await api("licenses");
      return (
        form(
          "manual-license",
          "Manual license",
          field("name", "Customer name", "", "text", "required minlength=2 maxlength=80") +
            field("email", "Activation email", "", "email", "required") +
            select("licenseType", "License", types) +
            field("expiryDays", "Days · 0 for permanent", "", "number", "min=0 max=3650") +
            "<output></output>",
          "Generate key",
        ) +
        "<article><h2>License search</h2>" +
        field("filter", "Email, name or last four characters", "", "search") +
        "<p>Verify payment and identity before replacing a key. Manual generation displays the new key once. It does not email the customer.</p></article>" +
        list(
          "Licenses",
          licenses.map((l) => {
            const path = "licenses/" + l.id;
            return row(
              l.name + " · " + l.email,
              "•••• " +
                l.license_hint +
                " · " +
                l.status +
                " · " +
                l.license_type +
                " · " +
                (l.expiry_date || "No expiry"),
              l.retired
                ? "<small>Replaced</small>"
                : action(
                    "change",
                    l.status === "blocked" ? "Unblock" : "Block",
                    path + (l.status === "blocked" ? "/unblock" : "/block"),
                  ) +
                    action("change", "Reset device", path + "/reset-device") +
                    action("delete", "Revoke", path),
            );
          }),
        )
      );
    },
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
    async Customers() {
      const items = await api("users");
      return list(
        "Customers & purchases",
        items.map((u) =>
          row(
            u.name + " · " + u.email,
            u.license_count +
              " licenses · " +
              u.purchase_history
                .map(
                  (p) => p.paymentId + " · " + p.amount / 100 + " " + p.currency + " · Email " + p.delivery,
                )
                .join(" / "),
          ),
        ),
      );
    },
    async Activity() {
      const items = await api("activation-attempts");
      return list(
        "Recent activation attempts",
        items.map((a) =>
          row(
            (a.email || "Unknown") + " · " + a.result,
            [a.created_at, a.license_hint, a.reason].filter(Boolean).join(" · "),
          ),
        ),
      );
    },
  };
  $("nav").innerHTML = Object.keys(pages)
    .map((label) => action("go", label, label))
    .join("");
  async function show(name) {
    if (!Object.hasOwn(pages, name)) return;
    current = name;
    sessionStorage.setItem("velo.section", name);
    const stamp = ++revision;
    login.hidden = true;
    $("#signout").hidden = $("#desk").hidden = false;
    $("#title").textContent = name;
    document
      .querySelectorAll("nav button")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.route === name)));
    const activeTab = $("nav [aria-pressed=true]");
    if (activeTab && activeTab.parentElement.scrollWidth > activeTab.parentElement.clientWidth)
      activeTab.scrollIntoView({ block: "nearest", inline: "center" });
    app.textContent = "Loading…";
    try {
      const html = await pages[name]();
      if (stamp !== revision) return;
      app.innerHTML = html;
      const search = app.querySelector("[name=filter]");
      if (search)
        search.oninput = () => {
          for (const item of app.querySelectorAll(".row"))
            item.hidden = !item.textContent.toLowerCase().includes(search.value.toLowerCase());
        };
    } catch (err) {
      if (stamp === revision) app.textContent = err.message;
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
      if (id === "copyKey") {
        await navigator.clipboard.writeText(btn.form.querySelector("output").textContent);
        notice("License key copied.");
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
    if (f?.dataset.path.startsWith("upload/") && ["notes", "version"].includes(e.target.name))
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
      } else if (path === "manual-license") {
        if (data.licenseType === "trial" && !data.expiryDays)
          throw Error("Enter the number of trial days.");
        if (!confirm("Issue a license to " + data.email + "?")) return;
        const result = await api(path, data);
        f.querySelector("output").textContent = result.licenseKey;
        if (!f.querySelector('[data-action="copyKey"]'))
          f.insertAdjacentHTML("beforeend", action("copyKey", "Copy key"));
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
