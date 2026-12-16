(() => {
  const header = document.querySelector(".site-header"),
    nav = header.querySelector("nav");
  const items = [...nav.children],
    reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const previews = [
    [
      "Shop Velo 400X",
      0,
      "One license includes both After Effects editions.",
      ["Explore the store", "#pricing"],
      ["Buy 400X", "buy"],
      ["Send a gift", "gift"],
    ],
    [
      "Editing tools",
      26,
      "From captions and easing to Liquid Glass.",
      ["Watch the walkthrough", "#features"],
      ["Play full film", "film"],
      ["Try a tool", "#preview"],
    ],
    [
      "Inside the panel",
      62,
      "Drag to rotate. Tap a control to see the edit.",
      ["Try the 3D panel", "#preview"],
      ["See it in action", "#features"],
    ],
    [
      "Set up 400X",
      5,
      "Choose the ZIP for your version of After Effects.",
      ["Installation guide", "#tutorial"],
      ["Get my downloads", "account"],
    ],
    [
      "Get help",
      83,
      "Help with activation, delivery and payments.",
      ["Contact support", "contact.html"],
      ["My downloads", "account"],
      ["Refund policy", "refund.html"],
    ],
  ];
  const panel = document.createElement("div"),
    shade = document.createElement("div");
  shade.className = "nav-shade";
  panel.className = "nav-preview";
  panel.id = "peek";
  panel.inert = true;
  panel.innerHTML =
    '<div class="nav-inner"><section><small></small><h2></h2><p></p></section><div class="peek-links"></div><video playsinline muted preload="none" poster="assets/poster.webp" aria-hidden="true"></video></div>';
  nav.after(panel);
  header.after(shade);
  const video = panel.querySelector("video"),
    links = panel.querySelector(".peek-links");
  let current = -1,
    timer,
    leave,
    videoTimer;
  video.muted = true;
  function stop() {
    clearTimeout(timer);
    clearTimeout(videoTimer);
    clearTimeout(leave);
    video.pause();
    panel.inert = true;
    if (current >= 0) items[current].setAttribute("aria-expanded", "false");
    current = -1;
    header.classList.remove("show-peek");
  }
  function play() {
    if (current < 0 || reduce.matches || document.hidden) return;
    if (!video.src) video.src = document.getElementById("reel").src;
    video.currentTime = previews[current][1];
    video.play().catch(() => {});
  }
  video.ontimeupdate = () => {
    if (current >= 0 && video.currentTime > previews[current][1] + 6) play();
  };
  function show(i) {
    clearTimeout(leave);
    clearTimeout(timer);
    if (current === i || document.querySelector("dialog[open]")) return;
    if (current >= 0) items[current].setAttribute("aria-expanded", "false");
    current = i;
    const [title, , copy, ...actions] = previews[i];
    items[i].setAttribute("aria-expanded", "true");
    panel.querySelector("small").textContent = items[i].textContent.trim();
    panel.querySelector("h2").textContent = title;
    panel.querySelector("p").textContent = copy;
    links.replaceChildren(
      ...actions.map(([text, action]) => {
        const link = action.includes(".") || action.startsWith("#");
        const el = document.createElement(link ? "a" : "button");
        el.textContent = text;
        if (link) el.href = action;
        else if (["buy", "gift"].includes(action)) el.dataset.buy = action;
        else el.dataset.dialog = action;
        return el;
      }),
    );
    panel.inert = false;
    header.classList.add("show-peek");
    video.pause();
    clearTimeout(videoTimer);
    videoTimer = setTimeout(play, 105);
  }
  items.forEach((b, i) => {
    b.setAttribute("aria-controls", "peek");
    b.setAttribute("aria-expanded", "false");
    b.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      clearTimeout(leave);
      clearTimeout(timer);
      timer = setTimeout(() => show(i), current === -1 ? 90 : 40);
    });
    b.addEventListener("focus", () => {
      if (b.matches(":focus-visible")) show(i);
    });
    b.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        show(i);
        links.firstChild.focus();
      }
    });
  });
  for (const node of [nav, panel]) {
    node.addEventListener("pointerleave", () => {
      clearTimeout(timer);
      leave = setTimeout(stop, 170);
    });
    node.addEventListener("pointerenter", () => clearTimeout(leave));
    node.addEventListener("click", stop);
  }
  header.querySelector(".actions").addEventListener("pointerenter", stop);
  document.addEventListener("focusin", (e) => {
    if (!nav.contains(e.target) && !panel.contains(e.target)) stop();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && current >= 0) {
      items[current].focus({ preventScroll: true });
      stop();
    }
  });
  shade.onclick = stop;
  document.addEventListener("dialogchange", stop);
  document.addEventListener("visibilitychange", stop);
  window.addEventListener("scroll", stop, { passive: true });
  reduce.addEventListener("change", stop);
})();
