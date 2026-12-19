(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const [product] = window.veloProducts;
  const local = ["localhost", "127.0.0.1", "[::1]", ""].includes(location.hostname);
  const base = local ? "http://localhost:4000" : "https://api.keshavwithvelo.in";
  const form = $("#orderForm"),
    checkout = $("#checkout");
  const money = ({ amount, currency }) =>
    new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: amount % 100 ? 2 : 0,
    }).format(amount / 100);
  const region = (key) => (key === "India Launch" ? "India" : "International");
  let plans = [
    { key: "India Launch", currency: "INR", amount: 9900 },
    { key: "International", currency: "USD", amount: 200 },
  ];
  let busy = false,
    quote = null,
    quoteRevision = 0;
  async function api(route, body) {
    let response;
    try {
      response = await fetch(base + "/api/" + route, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(body ? 60000 : 8000),
      });
    } catch {
      throw new Error("Store connection unavailable. Please try again later.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data)
      throw new Error(data?.reason || data?.error || "The store could not process this request.");
    return data;
  }
  function dialogChange() {
    document.dispatchEvent(new Event("dialogchange"));
  }
  function openDialog(dialog) {
    const current = $("dialog[open]");
    if (current === dialog) return;
    if (current) current.close();
    dialog.showModal();
    dialog.scrollTop = 0;
    dialogChange();
  }
  $$("dialog").forEach((dialog) => {
    dialog.onclose = dialogChange;
    dialog.oncancel = (e) => {
      if (dialog.id === "maintenance" || busy) e.preventDefault();
    };
    dialog.addEventListener("click", (e) => {
      if (dialog.id === "maintenance" || busy || e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      )
        dialog.close();
    });
  });
  document.addEventListener("click", (e) => {
    const action = e.target.closest("[data-buy],[data-close],[data-dialog],#store a");
    if (!action || busy) return;
    if (action.hasAttribute("data-buy")) openCheckout(action.dataset.buy === "gift");
    else if (action.dataset.dialog) openDialog(document.getElementById(action.dataset.dialog));
    else action.closest("dialog").close();
  });
  function renderCatalog() {
    const cards = window.veloProducts
      .map(
        (item) => `<article class="product" data-product="${item.id}">
      <img loading="lazy" alt="" src="${item.image}"><small>${item.category}</small><h3><a href="${item.href}">${item.name}</a></h3>
      <p>${item.description}</p><div class="buttons">
      ${item.id === product.id ? '<button class="button small orange" data-buy>Buy <span data-from></span></button>' : ""}
      <a class="watch" href="${item.href}">Explore →</a></div></article>`,
      )
      .join("");
    const gift = `<article class="present"><div class="present-art">${$(".gift-action").innerHTML}</div><small>Personalised delivery</small>
      <h3>Gift an edit.</h3><p>Send a 400X license straight to an editor’s inbox with a note from you.</p>
      <div class="buttons"><button class="button white small" data-buy="gift">Send a gift</button></div></article>`;
    $$("[data-products]").forEach((el) => (el.innerHTML = cards + gift));
  }
  function renderPricing() {
    const selected = form.elements.plan?.value;
    const index = Math.max(
      0,
      plans.findIndex((p) => p.key === selected),
    );
    $$("[data-from]").forEach((el) => (el.textContent = plans.length ? "for " + money(plans[0]) : ""));
    $("#regions").innerHTML = plans
      .map(
        (plan, i) =>
          `<label><input type="radio" name="plan" value="${plan.key}" ${index === i ? "checked" : ""}>${region(plan.key)}<strong>${money(plan)}</strong></label>`,
      )
      .join("");
    updatePrice();
  }
  function clearQuote() {
    quoteRevision++;
    quote = null;
    $("#quote").textContent = "";
    $("#applyCoupon").disabled = false;
    updatePrice();
  }
  async function applyCoupon() {
    clearQuote();
    const couponCode = $("#coupon").value.trim();
    const status = $("#quote");
    if (!couponCode) {
      $("#coupon").focus();
      return false;
    }
    const revision = quoteRevision;
    $("#applyCoupon").disabled = true;
    status.classList.remove("applied");
    status.textContent = "Checking code…";
    try {
      const result = await api("checkout/quote", {
        productId: product.id,
        plan: form.elements.plan.value,
        couponCode,
      });
      if (revision !== quoteRevision) return false;
      quote = result;
      status.textContent =
        "You save " +
        money({ amount: result.originalAmount - result.amount, currency: result.currency }) +
        ". Total " +
        money(result) +
        ".";
      status.classList.add("applied");
      updatePrice();
      return true;
    } catch (error) {
      if (revision === quoteRevision) status.textContent = error.message;
      return false;
    } finally {
      if (revision === quoteRevision) $("#applyCoupon").disabled = false;
    }
  }
  $("#applyCoupon").onclick = applyCoupon;
  $("#coupon").addEventListener("input", clearQuote);
  function updatePrice() {
    const selected = plans.find((p) => p.key === form.elements.plan?.value);
    const total = selected ? money(quote || selected) : "";
    $("#orderTotal").textContent = total;
    $("#orderAmount").textContent = total;
    $("#pay").disabled = busy || !selected;
    $("#pay").textContent = selected
      ? "Continue to pay " + money(quote || selected)
      : "Currently unavailable";
  }
  const gallery = [
    ["", "400X Workflow Edition"],
    ["quick", "Quick Tools"],
    ["srt", "SRT Pro"],
    ["text", "Presets & audio"],
    ["color", "Gradients"],
  ];
  let slide = 0;
  const isGift = () => form.elements.mode.value === "gift";
  function showSlide(index) {
    const all = isGift() ? [["gift", "Your gift"], ...gallery] : gallery;
    slide = (index + all.length) % all.length;
    const [key, caption] = all[slide];
    $(".gallery [data-model]").hidden = !!key;
    $(".gift-card").hidden = key !== "gift";
    const photo = $("#galleryTab");
    photo.hidden = !key || key === "gift";
    if (!photo.hidden) {
      photo.src = "assets/tabs/" + key + ".webp";
      photo.alt = caption;
    }
    $("#galleryCaption").textContent = caption;
    $("#galleryDots").innerHTML = all
      .map(([, label], i) => `<button aria-label="${label}" aria-current="${i === slide}"></button>`)
      .join("");
    $$("#galleryDots button").forEach(
      (el, i) =>
        (el.onclick = () => {
          showSlide(i);
          $$("#galleryDots button")[i].focus({ preventScroll: true });
        }),
    );
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      $(".gallery-stage").animate(
        [
          { opacity: 0.6, filter: "blur(5px)" },
          { opacity: 1, filter: "blur(0)" },
        ],
        { duration: 260 },
      );
  }
  $$("[data-step]").forEach((el) => (el.onclick = () => showSlide(slide + Number(el.dataset.step))));
  function updateCard() {
    const fields = form.elements;
    $("#giftTo").textContent = "For " + (fields.recipientName.value.trim() || "your favourite editor");
    $("#giftFrom").textContent = "From " + (fields.name.value.trim() || "you");
    $("#giftNote").textContent = fields.message.value.trim();
  }
  function setMode() {
    const gift = isGift();
    $("#giftFields").disabled = $("#giftFields").hidden = !gift;
    $("#buyerEmailLabel").textContent = gift ? "Your payment email" : "Activation email";
    $("#buyTitle").textContent = gift ? "Your gift order" : "Your order";
    $("#orderType").textContent = gift ? "Gift license · Both editions" : "One license · Both editions";
    $("#deliveryInfo").textContent = gift
      ? "The license and downloads go to the recipient after payment. Check their email address carefully."
      : "Your license and both downloads will be emailed to you after payment confirmation.";
    updateCard();
    showSlide(0);
  }
  form.onchange = (e) => {
    if (e.target.name === "mode") setMode();
    if (e.target.name === "plan") clearQuote();
  };
  form.oninput = () => {
    updateCard();
    $("#orderStatus").textContent = "";
  };
  function openCheckout(gift) {
    form.reset();
    form.hidden = false;
    $("#receipt").hidden = true;
    $("#orderStatus").textContent = "";
    form.elements.mode.value = gift ? "gift" : "self";
    setMode();
    clearQuote();
    openDialog(checkout);
  }
  async function ensureGateway() {
    if (window.Razorpay) return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Payment service is taking too long. Please try again.")),
        15000,
      );
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      script.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Razorpay could not load. Please check your connection."));
      };
      document.head.append(script);
    });
  }
  function confirmPayment(payment) {
    return api("purchase", {
      productId: product.id,
      paymentProvider: "razorpay",
      paymentId: payment.razorpay_payment_id,
      razorpayOrderId: payment.razorpay_order_id,
      razorpaySignature: payment.razorpay_signature,
    });
  }
  function pay(order, buyer, dialog = checkout) {
    return new Promise((resolve, reject) => {
      const gateway = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: "Keshav With Velo",
        image: new URL("/favicon-192x192.png?v=kv1", location.origin).href,
        description: order.description,
        prefill: buyer,
        theme: { color: "#ed1636" },
        handler: resolve,
        modal: { ondismiss: () => reject(new Error("Checkout closed. You can resume below.")) },
      });
      document.documentElement.classList.add("paying");
      dialog.close();
      gateway.open();
    });
  }
  function showReceipt(title, description, id) {
    form.hidden = true;
    const receipt = $("#receipt");
    receipt.hidden = false;
    $("h3", receipt).textContent = title;
    $("p", receipt).textContent = description;
    $("strong", receipt).textContent = "Payment ID · " + id;
    $(".icon", receipt).hidden = title === "Payment needs review";
    checkout.scrollTop = 0;
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(form));
    const buyer = { name: fields.name.trim(), email: fields.email.trim() };
    const gift = isGift()
      ? {
          name: fields.recipientName.trim(),
          email: fields.recipientEmail.trim(),
          message: fields.message.trim(),
        }
      : undefined;
    if (buyer.name.length < 2 || (gift && gift.name.length < 2)) {
      $("#orderStatus").textContent = "Please enter full names.";
      return;
    }
    if (fields.couponCode?.trim() && !quote) {
      if (await applyCoupon()) $("#pay").focus();
      return;
    }
    busy = true;
    const controls = $$("input,textarea,button", checkout).filter((el) => !el.matches(":disabled"));
    controls.forEach((el) => (el.disabled = true));
    $("#pay").textContent = "Preparing checkout…";
    $("#orderStatus").textContent = "";
    let payment;
    try {
      const { order } = await api("razorpay/order", {
        productId: product.id,
        plan: fields.plan,
        ...buyer,
        gift,
        couponCode: fields.couponCode?.trim(),
      });
      if (gift && !order.giftEnabled) throw new Error("Gift checkout is temporarily unavailable.");
      const expected = quote || plans.find((p) => p.key === fields.plan);
      if (Number(order.amount) !== expected.amount || order.currency !== expected.currency) {
        clearQuote();
        plans = (await api("pricing")).plans;
        renderPricing();
        throw new Error("Pricing has changed. Review the new total and continue again.");
      }
      await ensureGateway();
      payment = await pay(order, buyer);
      openDialog(checkout);
      $("#pay").textContent = "Confirming payment…";
      const result = await confirmPayment(payment);
      const message = result.emailDelivery.sent
        ? "License and downloads sent to " + result.email + "."
        : "Email delivery needs help. Save your payment ID and contact support. Please do not pay again.";
      showReceipt(
        result.gift ? "Gift purchased" : "Purchase confirmed",
        message,
        payment.razorpay_payment_id,
      );
    } catch (error) {
      if (!checkout.open) openDialog(checkout);
      if (payment)
        showReceipt(
          "Payment needs review",
          "Save the payment ID below and contact support. Please do not pay again.",
          payment.razorpay_payment_id,
        );
      else $("#orderStatus").textContent = error.message;
    } finally {
      document.documentElement.classList.remove("paying");
      controls.forEach((el) => (el.disabled = false));
      busy = false;
      updatePrice();
    }
  };

  // Keep the full key only in memory while this tab is open.
  try {
    localStorage.removeItem("kwvCustomerSession");
    sessionStorage.removeItem("kwvCustomerSession");
  } catch {}
  let access;
  const login = $("#loginForm");
  login.onsubmit = async (e) => {
    e.preventDefault();
    const credentials = Object.fromEntries(new FormData(login));
    $("#loginStatus").textContent = "";
    $("button", login).disabled = true;
    try {
      const { customer } = await api("customer-login", credentials);
      access = credentials;
      login.reset();
      login.hidden = true;
      $("#downloads").hidden = false;
      $("#who").textContent = customer.email + " · " + customer.licenseStatus;
      $("#accountText").textContent = "Account";
    } catch (error) {
      $("#loginStatus").textContent = error.message;
    } finally {
      $("button", login).disabled = false;
    }
  };
  // Request the shared page only after license verification.
  function currentDrivePage(sharedLink) {
    const unavailable = new Error("Download unavailable. Please contact support.");
    let source;
    try {
      source = new URL(sharedLink);
    } catch {
      throw unavailable;
    }
    if (source.origin !== "https://drive.google.com" || source.username || source.password)
      throw unavailable;
    // Keep shared file and folder links intact. A direct /uc link needs a viewer URL.
    if (/^\/(?:file\/d|drive\/(?:u\/\d+\/)?folders)\/[\w-]+(?:\/|$)/.test(source.pathname))
      return source;
    const id = source.searchParams.get("id");
    if (!id || !/^[\w-]+$/.test(id)) throw unavailable;
    if (source.pathname === "/open") return source;
    if (source.pathname !== "/uc") throw unavailable;
    const viewer = new URL("/file/d/" + id + "/view", source);
    const resourceKey = source.searchParams.get("resourcekey") || source.searchParams.get("resourceKey");
    if (resourceKey) viewer.searchParams.set("resourcekey", resourceKey);
    return viewer;
  }
  product.editions.forEach((edition) => {
    const row = document.createElement("div");
    const info = document.createElement("div");
    const name = "AE " + edition.label;
    const label = document.createElement("strong");
    label.textContent = name;
    info.append(label);
    const video = $('.setup-videos [data-tutorial="' + edition.id + '"]');
    if (video) {
      const guide = video.cloneNode(false);
      guide.className = "edition-guide";
      guide.textContent = "Watch tutorial ›";
      guide.setAttribute("aria-label", "Watch tutorial for " + name);
      info.append(guide);
    }
    const button = document.createElement("button");
    button.className = "button blue";
    button.textContent = "Download ↓";
    button.setAttribute("aria-label", "Download for " + name);
    button.onclick = async () => {
      const session = access;
      button.disabled = true;
      $("#loginStatus").textContent = "";
      try {
        const current = edition.id === "current";
        const result = await api("customer-download/" + (current ? "drive" : edition.id), session);
        const url = current ? currentDrivePage(result.driveUrl) : new URL(result.downloadUrl);
        if (!current && (url.origin !== base || url.pathname !== "/api/download-link"))
          throw new Error("Invalid download response.");
        if (access === session) location.assign(url.href);
      } catch (error) {
        $("#loginStatus").textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
    row.append(info, button);
    $("#editions").append(row);
  });
  $("#logout").onclick = () => {
    access = null;
    $("#downloads").hidden = true;
    $("#accountText").textContent = "My account";
    $("#who").textContent = $("#loginStatus").textContent = "";
    login.hidden = false;
  };
  // Proof stays in this form until submission. Payment only receives a verified server order.
  const replacement = $("#replacement"),
    details = $("#replaceDetails"),
    verify = $("#replaceVerify"),
    confirmOrder = $("#replaceReview"),
    receiptPanel = $("#replaceReceipt"),
    status = $("#replaceStatus");
  const steps = [details, verify, confirmOrder, receiptPanel];
  let challenge, selection, order;
  function setStage(index) {
    steps.forEach((step, i) => (step.hidden = i !== index));
    $("#replaceSteps").hidden = index === 3;
    $$("#replaceSteps span").forEach((step, i) => step.classList.toggle("current", i <= index));
    $("#reissueTitle").textContent = [
      "Replace your license.",
      "Check your inbox.",
      "Your replacement.",
      "Payment received.",
    ][index];
    status.textContent = "";
    replacement.scrollTop = 0;
    if (index === 1) verify.elements.code.focus();
  }
  $("#replacementHelp").addEventListener("toggle", (e) => {
    if (e.target.open) e.target.scrollIntoView({ block: "nearest" });
  });
  function changeKind() {
    const transfer = details.elements.kind.value === "transfer",
      proof = details.elements.proof;
    proof.value = "";
    proof.type = transfer ? "password" : "text";
    proof.removeAttribute("minlength");
    proof.maxLength = transfer ? 80 : 4;
    proof.minLength = transfer ? 16 : 4;
    proof.pattern = transfer ? "[a-zA-Z0-9]{4}(?:[ \\-]?[a-zA-Z0-9]{4}){3}" : "[a-zA-Z0-9]{4}";
    proof.placeholder = transfer ? "XXXX-XXXX-XXXX-XXXX" : "A7X2";
    $("#proofLabel").textContent = transfer ? "Full license key" : "Last 4 characters of your key";
    $("#replaceExplanation").textContent = transfer
      ? "Enter your current key. After replacement, use the new key on your new computer."
      : "Enter the letters or numbers at the end of your key. We’ll verify your email before payment.";
    status.textContent = "";
  }
  details.onchange = (e) => {
    if (e.target.name === "kind") changeKind();
  };
  function resetReplacement() {
    details.reset();
    verify.reset();
    challenge = selection = order = null;
    $("#replaceAddress").textContent =
      $("#replaceRecipient").textContent =
      $("#replacePayment").textContent =
        "";
    $("#replacementHelp").open = false;
    changeKind();
    setStage(0);
  }
  resetReplacement();
  replacement.addEventListener("close", () => {
    if (!busy && !replacement.open) resetReplacement();
  });
  async function withLock(task) {
    if (busy) return;
    busy = true;
    const controls = $$("button,input", replacement);
    controls.forEach((b) => (b.disabled = true));
    try {
      await task();
    } catch (e) {
      status.textContent = e.message;
    } finally {
      busy = false;
      controls.forEach((b) => (b.disabled = false));
      if (!verify.hidden) verify.elements.code.focus();
    }
  }
  details.onsubmit = (e) => {
    e.preventDefault();
    const input = Object.fromEntries(new FormData(details));
    withLock(async () => {
      status.textContent = "Checking details…";
      const result = await api("replacements/request", input);
      challenge = result.challenge;
      selection = { email: input.email.trim(), kind: input.kind };
      $("#replaceAddress").textContent = selection.email;
      details.elements.proof.value = "";
      verify.reset();
      setStage(1);
    });
  };
  $("#replaceBack").onclick = () => {
    challenge = null;
    verify.reset();
    setStage(0);
    details.elements.proof.focus();
  };
  verify.onsubmit = (e) => {
    e.preventDefault();
    withLock(async () => {
      status.textContent = "Verifying your email…";
      const result = await api("replacements/order", {
        challenge,
        code: verify.elements.code.value.trim(),
      });
      verify.reset();
      order = result.order;
      if (order?.amount !== 6900 || order.currency !== "INR" || !order.orderId)
        throw Error("Please check the replacement amount with support.");
      $("#replaceReason").textContent = selection.kind === "lost" ? "Lost license" : "Device transfer";
      $("#replaceRecipient").textContent = selection.email;
      setStage(2);
    });
  };
  $("#replacePay").onclick = () =>
    withLock(async () => {
      if (!order) return;
      let payment,
        underReview = false;
      try {
        status.textContent = "Opening Razorpay…";
        await ensureGateway();
        payment = await pay(order, { email: selection.email }, replacement);
        openDialog(replacement);
        status.textContent = "Confirming payment and sending your key…";
        const result = await confirmPayment(payment);
        if (!result.replacement) throw Error("Payment needs review");
        $("#replaceResult").textContent = result.emailDelivery.sent
          ? "New license sent to " +
            result.email +
            ". Activate it on one computer. Your old key is disabled."
          : "Your email delivery is pending. Keep this payment ID and contact support if needed. Please don’t pay again.";
        if (result.emailDelivery.review) {
          underReview = true;
          $("#replaceResult").textContent =
            "Payment received. Your license needs a manual check. Please contact support privately with the payment ID below. Don’t pay again.";
        }
        if (result.emailDelivery.sent && access?.email?.toLowerCase() === selection.email.toLowerCase())
          $("#logout").click();
      } catch (error) {
        if (!replacement.open) openDialog(replacement);
        if (!payment) throw error;
        underReview = true;
        $("#replaceResult").textContent =
          "Save this payment ID. We couldn’t confirm delivery yet. Contact support before any further payment.";
      } finally {
        document.documentElement.classList.remove("paying");
      }
      $("#replacePayment").textContent = "Payment ID · " + payment.razorpay_payment_id;
      order = null;
      setStage(3);
      if (underReview) $("#reissueTitle").textContent = "Payment under review.";
    });
  if (location.hash === "#account") openDialog($("#account"));
  if (location.hash === "#missing-license") openDialog(replacement);

  renderCatalog();
  renderPricing();
  if (location.hash === "#buy") openCheckout(false);
  const setting = (key, apply) =>
    api("site-settings/" + key)
      .then(apply)
      .catch(() => {});
  api("pricing")
    .then((data) => {
      plans = data.plans.filter((p) => ["India Launch", "International"].includes(p.key));
      renderPricing();
    })
    .catch(() => {});
  setting(
    "checkout-coupons",
    (data) => ($("#couponField").hidden = form.elements.couponCode.disabled = !data.isEnabled),
  );
  setting("maintenance", (data) => {
    if (data.isActive) {
      $("#maintenance p").textContent = data.message || "Please visit us again soon.";
      openDialog($("#maintenance"));
    }
  });
  const banner = () => ($("#announcement").hidden = !$("#offer").textContent && !$("#timer").textContent);
  setting("offer-banner", (data) => {
    if (data.isActive) $("#offer").textContent = data.text;
    banner();
  });
  setting("promo-timer", (data) => {
    if (!data.isActive || !Date.parse(data.endsAt)) return;
    function tick() {
      const remaining = Math.max(0, Math.ceil((Date.parse(data.endsAt) - Date.now()) / 1000));
      const time = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
      $("#timer").textContent = remaining ? time + " · " + (data.badge || "Offer ends soon") : "";
      banner();
      if (remaining) setTimeout(tick, 1000);
    }
    tick();
  });
  setting("tutorial", (data) => {
    if (!data.youtubeUrl) return;
    const value = data.youtubeUrl;
    let id = value;
    if (!/^[\w-]{11}$/.test(id)) {
      const url = new URL(value);
      id = url.searchParams.get("v") || url.pathname.split("/").pop();
    }
    if (/^[\w-]{11}$/.test(id)) {
      if ($$(".setup-videos [data-tutorial]").some((link) => {
        const video = new URL(link.href);
        return (video.searchParams.get("v") || video.pathname.slice(1)) === id;
      })) return;
      $("#tutorialLink").href = "https://www.youtube.com/watch?v=" + id;
      $("#tutorialLink").hidden = false;
    }
  });
})();
