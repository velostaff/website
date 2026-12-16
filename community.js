(() => {
  const $ = (s) => document.querySelector(s);
  const base = ["127.0.0.1", "localhost", "[::1]", ""].includes(location.hostname)
    ? "http://localhost:4000"
    : "https://api.keshavwithvelo.in";
  let token;
  try {
    token = sessionStorage.getItem("velo.news");
  } catch {}
  async function api(path, body) {
    const res = await fetch(base + "/api/community/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(13000),
    });
    const data = await res.json();
    if (!res.ok) throw Object.assign(Error(data.error || "Please try again."), { status: res.status });
    return data;
  }
  function el(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  const discord = $(".discord-menu"),
    toggle = $("#discordToggle");
  let discordChecked = 0;
  function discordOpen(show) {
    if (show && Date.now() - discordChecked > 300000) {
      discordChecked = Date.now();
      api("discord")
        .then(({ members, online }) => {
          if (!Number.isInteger(members) || !Number.isInteger(online)) return;
          const count = $(".discord-count");
          count.textContent =
            online.toLocaleString("en-IN") + " online · " + members.toLocaleString("en-IN") + " members";
          count.title = "Estimated by Discord";
          count.hidden = false;
        })
        .catch(() => {});
    }
    toggle.setAttribute("aria-expanded", String(show));
    discord.classList.toggle("opened", show);
  }
  toggle.onclick = (e) => discordOpen(e.pointerType === "mouse" || !discord.classList.contains("opened"));
  discord.onpointerenter = (e) => {
    if (e.pointerType === "mouse") discordOpen(true);
  };
  discord.onpointerleave = (e) => {
    if (e.pointerType === "mouse") discordOpen(false);
  };
  discord.onfocusout = (e) => {
    if (!discord.contains(e.relatedTarget)) discordOpen(false);
  };
  document.addEventListener("pointerdown", (e) => {
    if (!discord.contains(e.target)) discordOpen(false);
  });
  const reviews = $("#reviewList");
  api("reviews")
    .then((items) => {
      if (!items.length)
        reviews.append(el("p", "Used 400X on a project? Share the first verified review."));
      for (const item of items) {
        const card = el("article", "");
        card.append(
          el("b", "★".repeat(item.rating) + "☆".repeat(5 - item.rating)),
          el("p", item.comment),
          el("strong", [item.name, item.city].filter(Boolean).join(" · ")),
          el("small", "Verified license"),
        );
        reviews.append(card);
      }
    })
    .catch(() => (reviews.textContent = "Reviews are temporarily unavailable."));
  const review = $("#reviewForm");
  review.onsubmit = async (e) => {
    e.preventDefault();
    const btn = review.querySelector("button");
    btn.disabled = true;
    const data = Object.fromEntries(new FormData(review));
    data.rating = +data.rating;
    try {
      await api("reviews", data);
      review.reset();
      $("#reviewStatus").textContent = "Thank you. Your review is awaiting moderation.";
    } catch (err) {
      $("#reviewStatus").textContent = err.message;
    } finally {
      review.elements.licenseKey.value = "";
      btn.disabled = false;
    }
  };
  $("#review").addEventListener("close", () => {
    review.elements.licenseKey.value = "";
  });
  const button = $("#signGoogle"),
    consent = $("#updateConsent"),
    googleStatus = $("#googleStatus"),
    profile = $("#googleProfile"),
    chat = $("#supportChat"),
    launcher = $("#chatLauncher"),
    gate = $("#chatGate"),
    chatStatus = $("#chatStatus"),
    chatGoogle = $("#chatGoogle"),
    room = $("#chatRoom"),
    input = $("#chatRoom form input"),
    log = $(".chat-log"),
    options = $(".chat-options"),
    online = $(".chat-mode input");
  let googleReady,
    member,
    settings,
    topic,
    language,
    busy = false;
  let session = 0,
    expiryTimer;

  function configuration() {
    return (settings ??= api("config").catch((error) => {
      settings = null;
      throw error;
    }));
  }
  function keepSession(value) {
    session++;
    token = value;
    try {
      if (token) sessionStorage.setItem("velo.news", token);
      else sessionStorage.removeItem("velo.news");
    } catch {}
  }
  function displayUser(info) {
    member = info;
    button.hidden = !!info;
    profile.hidden = !info;
    profile.querySelector("strong").textContent = info?.email || "";
    consent.checked = !!info?.subscribed;
    if ($("#downloads").hidden) $("#accountText").textContent = info ? "Account" : "My account";
    $(".chat-user span").textContent = info?.email || "";
    clearTimeout(expiryTimer);
    // Server revalidates every request. Also hide the conversation when idle.
    if (info?.expiresAt)
      expiryTimer = setTimeout(() => signOut(true), Math.max(0, info.expiresAt - Date.now()));
    if (!info) {
      room.hidden = true;
      gate.hidden = false;
      input.value = "";
      input.disabled = true;
      online.checked = false;
      log.replaceChildren();
      options.replaceChildren();
      topic = language = undefined;
      busy = false;
      log.setAttribute("aria-busy", "false");
    }
  }
  async function changePreference(value) {
    const current = session;
    consent.disabled = true;
    try {
      const updated = await api("preferences", { subscribed: value });
      if (current !== session) return;
      displayUser(updated);
      googleStatus.textContent = updated.subscribed
        ? "You’re subscribed to Velo emails."
        : "Update emails are off.";
    } catch (error) {
      if (current !== session) return;
      if (error.status === 401) signOut(true);
      consent.checked = !!member?.subscribed;
      googleStatus.textContent = error.message;
    } finally {
      consent.disabled = false;
    }
  }
  consent.onchange = () => {
    if (member) changePreference(consent.checked);
    else googleStatus.textContent = consent.checked ? "Sign in with Google to confirm." : "";
  };
  async function signedIn({ credential }) {
    if (!credential || member || consent.disabled) return;
    const optIn = $("#account").open && consent.checked;
    chatStatus.textContent = googleStatus.textContent = "Verifying your Google account…";
    consent.disabled = true;
    try {
      const result = await api("google", { credential });
      keepSession(result.token);
      displayUser(result);
      googleStatus.textContent = result.subscribed
        ? "You’re subscribed to Velo emails."
        : "Signed in. You can enable email updates here.";
      if (!chat.hidden) unlockChat();
      if (optIn && !result.subscribed) await changePreference(true);
    } catch (err) {
      chatStatus.textContent = googleStatus.textContent = err.status
        ? err.message
        : "Couldn’t reach the store. Please try again.";
    } finally {
      consent.disabled = false;
    }
  }
  function loadGoogle() {
    if (window.google?.accounts?.id) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(Error("Google could not load."));
      };
      document.head.append(script);
    });
  }
  async function initializeGoogle() {
    const { googleClientId } = await configuration();
    if (!googleClientId) throw Error();
    await loadGoogle();
    const id = window.google.accounts.id;
    id.initialize({
      client_id: googleClientId,
      callback: signedIn,
      auto_select: false,
      ux_mode: "popup",
    });
    return id;
  }
  // Only the owner of the OAuth client can authorize a development origin.
  // Keep the setup instructions out of the published store and account status.
  function localGoogleHelp(target, clientId) {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) return;
    if (target.nextElementSibling?.classList.contains("local-google-help")) return;
    const help = document.createElement("details");
    help.className = "local-google-help";
    const origin = el("code", location.origin);
    const copy = el("button", "Copy origin");
    copy.type = "button";
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.origin);
        copy.textContent = "Copied";
        setTimeout(() => (copy.textContent = "Copy origin"), 1800);
      } catch {
        const range = document.createRange();
        range.selectNodeContents(origin);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        copy.textContent = "Press Ctrl+C";
      }
    };
    const cloud = el("a", "Open Google Cloud ↗");
    const project = clientId.match(/^(\d+)-/);
    cloud.href =
      "https://console.cloud.google.com/auth/clients" + (project ? "?project=" + project[1] : "");
    cloud.target = "_blank";
    cloud.rel = "noopener noreferrer";
    help.append(
      el("summary", "Google blocked local sign-in?"),
      el(
        "span",
        "For Error 400 · origin_mismatch, add this address to your Web client’s Authorised JavaScript origins. Save and reload this preview.",
      ),
      origin,
      copy,
      cloud,
    );
    target.after(help);
  }
  async function prepareGoogle(target) {
    if (member || target.dataset.rendered) return;
    target.dataset.rendered = "true";
    try {
      // Google authorizes fixed origins. Keep the destination on the store, without
      // forwarding form values, credentials or session tokens from a preview.
      if (
        location.hostname === "www.keshavwithvelo.in" ||
        /^[a-f0-9]{8}\.keshavwithvelo\.pages\.dev$/.test(location.hostname)
      ) {
        const link = el("a", "Sign in with Google on keshavwithvelo.in");
        link.className = "google-store-link";
        link.href = "https://keshavwithvelo.in/" + (target === chatGoogle ? "#support-chat" : "#account");
        target.replaceChildren(link);
        return;
      }
      const id = await (googleReady ??= initializeGoogle());
      localGoogleHelp(target, (await configuration()).googleClientId);
      target.replaceChildren();
      id.renderButton(target, {
        type: "standard",
        text: "signin_with",
        theme: "outline",
        shape: "pill",
        size: "large",
        locale: "en",
      });
    } catch {
      googleReady = null;
      delete target.dataset.rendered;
      target.textContent = "Google sign-in unavailable. Close and reopen to retry.";
    }
  }
  function prepareAccount() {
    if ($("#account").open) prepareGoogle(button);
  }
  function signOut(expired = false) {
    keepSession(null);
    window.google?.accounts?.id?.disableAutoSelect?.();
    displayUser(null);
    chatStatus.textContent = googleStatus.textContent = expired
      ? "Session expired. Sign in again."
      : "Signed out.";
    prepareAccount();
    if (!chat.hidden) prepareGoogle(chatGoogle);
  }
  $("#logoutGoogle").onclick = $("#chatLogout").onclick = () => signOut();
  document.addEventListener("dialogchange", prepareAccount);

  // Fixed local destinations only. Reply text is never interpreted as HTML or a URL.
  const links = {
    contact: ["Contact support", "contact.html"],
    discord: ["Join Discord", "https://discord.gg/Yx5VaqPtFq"],
    tutorial: ["Installation guide", "#tutorial"],
    features: ["Tool demos", "#features"],
    shop: ["Store", "#pricing"],
    policy: ["Refund policy", "refund.html"],
    replacement: ["Missing license", ".missing-nav"],
    account: ["My account", ".login"],
    sendGift: ["Send a gift", ".gift-action"],
  };
  const promptsById = {
    mail: "Missing email",
    delivery: "Check my delivery",
    typo: "Wrong email",
    checked: "Checked spam",
    payment: "Payment issue",
    activation: "Activation",
    transfer: "Move device",
    lost: "Lost key",
    giftMail: "Gift email missing",
    otp: "No email code",
    noProof: "No last four",
    gift: "Gift",
    install: "Install",
    download: "Download",
    refund: "Refund",
  };
  const start = ["mail", "delivery", "payment", "activation", "install", "contact"];
  function suggest(actions) {
    options.replaceChildren();
    for (const action of actions) {
      if (Object.hasOwn(links, action)) {
        const [title, destination] = links[action];
        const b = el("button", title + " ↗");
        b.onclick = () => {
          show(false);
          if (destination.startsWith(".")) $(destination).click();
          else location.assign(destination);
        };
        options.append(b);
      } else if (Object.hasOwn(promptsById, action)) {
        const b = el("button", promptsById[action]);
        b.onclick = () => ask(b.textContent, action === "delivery");
        options.append(b);
      }
    }
    if (actions !== start) {
      const back = el("button", "More topics");
      back.onclick = () => {
        topic = undefined;
        suggest(start);
      };
      options.append(back);
    }
  }
  function unlockChat() {
    if (!member || chat.hidden) return;
    gate.hidden = true;
    room.hidden = false;
    chatStatus.textContent = "";
    configuration()
      .then((data) => ($(".chat-mode").hidden = !data.supportEnabled))
      .catch(() => {});
    if (!log.childElementCount) {
      log.append(
        el(
          "p",
          "How can I help? I can check the latest paid delivery for your Google email. Keep keys, emails, OTPs and payment details out of chat.",
        ),
      );
      suggest(start);
    }
    setBusy(busy);
    log.scrollTop = log.scrollHeight;
    if (!busy && matchMedia("(pointer:fine)").matches) input.focus({ preventScroll: true });
  }
  async function restoreSession() {
    const current = session;
    if (!token) {
      prepareAccount();
      if (!chat.hidden) prepareGoogle(chatGoogle);
      return;
    }
    chatStatus.textContent = "Checking your session…";
    try {
      const info = await api("me");
      if (current !== session) return;
      displayUser(info);
      unlockChat();
    } catch (err) {
      if (current !== session) return;
      if (err.status === 401) return signOut(true);
      chatStatus.textContent = "Couldn’t check your session. Reopen chat to retry.";
      googleStatus.textContent = "Couldn’t check your session. Please retry.";
      if (!chatGoogle.dataset.rendered) chatGoogle.textContent = "";
      if (!member) prepareAccount();
    }
  }
  function show(open) {
    chat.hidden = !open;
    launcher.hidden = open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) {
      room.hidden = true;
      gate.hidden = false;
      $("#supportChat header button").focus({ preventScroll: true });
      restoreSession();
    } else launcher.focus({ preventScroll: true });
  }
  launcher.onclick = () => show(true);
  $("#supportChat header button").onclick = () => show(false);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!chat.hidden) show(false);
      discordOpen(false);
    }
  });
  if (location.hash === "#support-chat") show(true);
  else restoreSession();

  function setBusy(value) {
    busy = value;
    input.disabled = !member;
    input.readOnly = value;
    for (const b of room.querySelectorAll(".chat-options button, form button")) b.disabled = value;
    log.setAttribute("aria-busy", String(value));
  }
  async function ask(q, checkDelivery = false) {
    q = q.trim();
    if (!q || busy || !member || !token || chat.hidden || room.hidden) return;
    input.value = "";
    if (
      /\b(?:[A-Z]{4} ){3}[A-Z]{4}\b/.test(q) ||
      /@|\d{6,}|\b(?:pay|order|rzp|sk)[_-]|\b(?:[a-z0-9]{4}-?){3}[a-z0-9]{4}\b|\b(?=[a-z0-9 ]{0,18}\d)(?:[a-z0-9]{4} ){3}[a-z0-9]{4}\b|\b(?:password|token|otp|secret|api key)\s*[:=]\s*\S|https?:\/\/|eyJ[\w-]+\./i.test(
        q.normalize("NFKC").replace(/[\u200b-\u200f\ufeff]/g, ""),
      )
    ) {
      log.append(
        el(
          "p",
          "Please remove emails, keys, OTPs, links and payment details. Use Check my delivery to check your own Google email.",
        ),
      );
      log.scrollTop = log.scrollHeight;
      return;
    }
    const current = session;
    const question = el("p", q);
    question.className = "query";
    const reply = el("p", checkDelivery ? "Checking your delivery…" : "Checking the store guide…");
    reply.className = "waiting";
    setBusy(true);
    log.append(question, reply);
    log.scrollTop = log.scrollHeight;
    try {
      const result = await api("support", {
        question: q,
        checkDelivery,
        topic,
        language,
        online: online.checked,
      });
      if (current !== session) return;
      topic = result.topic;
      language = result.language;
      reply.textContent = result.answer;
      suggest(result.actions);
    } catch (error) {
      if (current !== session) return;
      if (error.status === 401) return signOut(true);
      reply.textContent =
        error.status === 429
          ? "Please wait a minute before trying again."
          : error.status === 400
            ? "Please rephrase without personal details."
            : "I couldn’t reach the store. Try again or contact support privately.";
      suggest(["contact"]);
    } finally {
      if (current === session) {
        reply.className = "";
        setBusy(false);
        log.scrollTop = log.scrollHeight;
      }
    }
  }
  $("#supportChat form").onsubmit = (e) => {
    e.preventDefault();
    ask(input.value);
  };
  const hoverTargets = new Set();
  window.addEventListener("resize", () =>
    launcher.classList.toggle("compact-chat", hoverTargets.size > 0 && innerWidth < 1200),
  );
  const avoidCover = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) hoverTargets.add(e.target);
        else hoverTargets.delete(e.target);
      }
      launcher.classList.toggle("compact-chat", hoverTargets.size > 0 && innerWidth < 1200);
    },
    { rootMargin: "0px" },
  );
  document
    .querySelectorAll(".orbit,.chapters,.gallery-stage,#reel")
    .forEach((node) => avoidCover.observe(node));
  let i = 0;
  const prompts = ["Need help?", "Payment question?", "Missing license?", "Setting up Velo?"];
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    setInterval(() => {
      if (!chat.hidden || document.hidden || $("dialog[open]")) return;
      const text = $("#chatLauncher span");
      text.textContent = prompts[++i % prompts.length];
      text.animate(
        [
          { opacity: 0, transform: "translateY(5px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 360 },
      );
    }, 5000);
})();
