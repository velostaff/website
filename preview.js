(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const icons = {
    down: "M6 9l6 6 6-6",
    left: "M15 5l-7 7 7 7",
    right: "M9 5l7 7-7 7",
    person: "M19 21v-1a7 6 0 0 0-14 0v1 M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
    gift: "M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C7 8 4 6 6 3S12 5 12 8C12 5 16 0 18 3S17 8 12 8",
    playCircle: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M10 8l6 4-6 4z",
    play: "M7 4l12 8-12 8z",
    pause: "M7 5h3v14H7zM14 5h3v14h-3z",
    cube: "M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5",
    expand: "M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6",
    arrow: "M5 19 19 5H6M19 5v13",
    check: "M4 12l5 5L20 6",
    close: "M6 6l12 12M6 18 18 6",
    graph: "M3 19V4m0 15h18M5 16C18 16 6 6 19 6",
    gear: "M10 3h4l1 2 3 1 2 3-1 3 1 3-2 3-3 1-1 2h-4l-1-2-3-1-2-3 1-3-1-3 2-3 3-1z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    back: "M5 6v12m14-12L9 12l10 6z",
    next: "M19 6v12M5 6l10 6-10 6z",
  };
  const icon = (key) =>
    `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" fill="${["pause", "play", "back", "next"].includes(key) ? "currentColor" : "none"}"><path d="${icons[key]}"/></svg>`;
  $$("[data-icon]").forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
  $$(".close").forEach((el) => (el.innerHTML = icon("close")));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  const { paint, chapters } = window.VeloMotion;
  // Render the AE panels from their original bounds, excluding the editor's
  // selected shape paths. Only the 16:9 scene changes during playback.
  function renderWorkspaces() {
    const ui = new Image();
    ui.src = "assets/workspace.webp";
    const frames = $$(".ae-frame");
    function draw() {
      const scene = document.createElement("canvas");
      scene.width = 960;
      scene.height = 540;
      const comp = scene.getContext("2d");
      comp.scale(4 / 3, 4 / 3);
      paint(comp, "intro", 0.92);
      for (const frame of frames) {
        const context = frame.getContext("2d");
        context.fillStyle = "#232323";
        context.fillRect(0, 0, frame.width, frame.height);
        if (ui.naturalWidth) {
          const panel = (x, y, width, height) =>
            context.drawImage(ui, x, y, width, height, x, y, width, height);
          panel(0, 0, 324, 631); // Project
          panel(324, 0, 1205, 53); // Composition tabs
          panel(1529, 0, 389, 631); // Effects and playback controls
          panel(324, 608, 1205, 23); // Viewer controls
          panel(0, 639, 1918, 237); // Timeline
          context.fillStyle = "#191919";
          context.fillRect(0, 631, 1918, 8);
          context.fillStyle = "#232323";
          context.fillRect(0, 639, 2, 237);
          context.fillRect(1916, 639, 2, 237);
          context.fillRect(151, 752, 109, 16);
          context.fillStyle = "#c5c5ca";
          context.font = "11px Arial";
          context.fillText("MOTION", 156, 764);
          context.drawImage(scene, 6, 34, 114, 65);
        }
        context.drawImage(scene, 446, 60);
      }
    }
    draw();
    Promise.allSettled([ui.decode(), document.fonts.load("900 128px Inter", "MOTION")]).then(draw);
  }
  const proxy = new Image();
  function lab(root) {
    const find = (selector) => $(selector, root),
      stage = find(".device-stage"),
      output = find(".demo-output");
    const tabs = {
      quick: "Quick Tools",
      srt: "SRT Pro",
      text: "Apple",
      carousel: "Carousel",
      overlays: "Overlays",
      beat: "Comp Saver",
      color: "Gradient",
    };
    const hotspot = ([id, label, x, y, w, h]) =>
      `<button class="hit" data-id="${id}" aria-label="${label}" style="left:${x / 4.2}%;top:${y / 7.3}%;width:${w / 4.2}%;height:${h / 7.3}%"></button>`;
    stage.innerHTML = `<div class="orbit" role="group" aria-label="Interactive 400X panel. Use arrow keys or drag to rotate." tabindex="0">
   <div class="drift"><div class="body3d">
   <div class="rear"><img src="assets/velo.svg" alt=""><b>400X</b></div>
   ${Array.from({ length: 14 }, (_, i) => '<div class="rim" style="transform:translateZ(' + (i - 7) * 1.35 + 'px)"></div>').join("")}
   <div class="front">
    <img draggable="false" class="texture" src="assets/tabs/quick.webp" alt="">
    <div class="face">
      ${window.veloControls.slice(0, 6).map(hotspot).join("")}
      <time>00:00:00</time>
      <div class="panel-tabs">${Object.entries(tabs)
        .map(
          ([id, name]) =>
            `<button type="button" class="hit" data-id="${id}" aria-label="${name}">${name}</button>`,
        )
        .join("")}</div>
    </div>
   </div>
   </div></div>
  </div>
  <div class="spin-help"><span>Drag 360° · Tap any tool</span><button class="reset-rotation" aria-label="Reset rotation">↺</button><button type="button" class="motion-toggle"></button></div>`;
    output.innerHTML = `<div class="ae-shot"><canvas class="ae-frame" width="1918" height="876" role="img" aria-label="After Effects 2020, Velo motion composition"></canvas><canvas class="ae-scene" width="720" height="405" hidden></canvas></div>
    <div class="readout"><div aria-live="polite"><b>Velo 400X</b><p>Try Quick Split or open the Graph Editor.</p></div><button type="button" class="replay" aria-label="Replay sample">${icon("play")}</button></div>`;
    const canvas = find(".ae-scene"),
      ctx = canvas.getContext("2d"),
      body = find(".body3d"),
      orbit = find(".orbit"),
      drift = find(".drift");
    const hero = !!root.closest("#workflow");
    let rx = hero ? 0 : -3,
      ry = hero ? 0 : -13,
      drag,
      blocked = false,
      frame,
      kind = "intro",
      opts = {},
      activeTab = "quick",
      counter = 0,
      running = true,
      visible = false;
    let orientFrame;
    function orient() {
      if (!orientFrame)
        orientFrame = requestAnimationFrame(() => {
          orientFrame = 0;
          body.style.transform = "rotateX(" + rx + "deg) rotateY(" + ry + "deg)";
        });
    }
    orient();
    orbit.ondragstart = (e) => e.preventDefault();
    orbit.addEventListener(
      "pointerdown",
      () => {
        blocked = false;
        hold();
      },
      true,
    );
    // Turn the whole case about its centre once, before starting the gentle idle motion.
    // Both ends match the hero's resting transform, so handing back to drag doesn't jump.
    const motionButton = find(".motion-toggle");
    let motionEnabled = !reduced.matches,
      resumeTimer,
      turn;
    function syncMotion() {
      drift.classList.toggle("moving", motionEnabled && !turn);
      if (!turn) return;
      if (motionEnabled && visible && !document.hidden && !drag) turn.play();
      else turn.pause();
    }
    function endTurn() {
      if (!turn) return;
      turn.cancel();
      turn = null;
      syncMotion();
    }
    if (hero && motionEnabled && body.animate) {
      turn = body.animate(
        { transform: ["rotateY(0deg)", "rotateY(360deg)"] },
        { id: "velo-opening-turn", delay: 160, duration: 2200, easing: "cubic-bezier(.42,0,.32,1)" },
      );
      turn.onfinish = endTurn;
      document.addEventListener("visibilitychange", syncMotion);
    }
    function setMotion(enabled) {
      motionEnabled = enabled;
      if (reduced.matches) endTurn();
      syncMotion();
      motionButton.innerHTML = icon(enabled ? "pause" : "play");
      motionButton.setAttribute("aria-label", enabled ? "Pause panel motion" : "Play panel motion");
      if (!enabled) body.style.removeProperty("rotate");
    }
    function hold() {
      drift.classList.add("interacting");
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => drift.classList.remove("interacting"), 1800);
    }
    setMotion(motionEnabled);
    motionButton.onclick = () => setMotion(!motionEnabled);
    reduced.addEventListener("change", () => setMotion(!reduced.matches));
    orbit.addEventListener("wheel", () => {
      endTurn();
      hold();
    }, { passive: true });
    orbit.addEventListener("scroll", hold, true);

    orbit.addEventListener("pointermove", (e) => {
      if (turn || !motionEnabled || e.pointerType !== "mouse" || e.buttons || drag) return;
      const rect = orbit.getBoundingClientRect();
      hold();
      const offset = (e.clientX - rect.left) / rect.width - 0.5;
      body.style.rotate = "y " + (offset * 6.12).toFixed(2) + "deg";
    });
    find(".reset-rotation").onclick = () => {
      endTurn();
      rx = ry = 0;
      hold();
      body.style.removeProperty("rotate");
      for (const animation of drift.getAnimations()) animation.currentTime = 0;
      orient();
    };
    orbit.onkeydown = (e) => {
      if (e.key === "Escape" && find(".full-panel")) {
        open(activeTab);
        return;
      }
      if (!e.key.startsWith("Arrow") || e.target.matches("input,textarea,select")) return;
      e.preventDefault();
      endTurn();
      hold();
      ry += e.key === "ArrowLeft" ? -15 : e.key === "ArrowRight" ? 15 : 0;
      rx += e.key === "ArrowUp" ? 15 : e.key === "ArrowDown" ? -15 : 0;
      orient();
    };
    orbit.onpointerdown = (e) => {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        e.target.closest("input,textarea,select,a,label,.kw-dim,[data-adjust]")
      )
        return;
      blocked = false;
      const scroller = e.target.closest(".kw-page");
      const scrollable =
        e.pointerType !== "mouse" && scroller && scroller.scrollHeight > scroller.clientHeight + 1;
      turn?.pause();
      const angle = turn ? 360 * (turn.effect.getComputedTiming().progress ?? 0) : ry;
      drag = { x: e.clientX, y: e.clientY, rx, ry: angle, id: e.pointerId, scrollable };
    };
    orbit.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      if (!blocked && Math.hypot(x, y) < 5) return;
      if (!blocked && drag.scrollable && Math.abs(y) >= Math.abs(x)) {
        drag = null;
        endTurn();
        return;
      }
      if (!blocked) {
        endTurn();
        orbit.setPointerCapture(e.pointerId);
        orbit.classList.add("dragging");
      }
      blocked = true;
      rx = drag.rx - y * 0.84;
      ry = drag.ry + x * 0.84;
      orient();
    };
    function endDrag(e) {
      if (!drag || drag.id !== e.pointerId) return;
      drag = null;
      syncMotion();
      hold();
      orbit.classList.remove("dragging");
      if (blocked)
        setTimeout(() => {
          if (!drag) blocked = false;
        }, 120);
    }
    orbit.onpointerup = orbit.onpointercancel = endDrag;
    // Touch buttons initially hold implicit capture. Only a loss from the orbit ends rotation.
    orbit.onlostpointercapture = (e) => {
      if (e.target === orbit) endDrag(e);
    };
    orbit.onpointerleave = () => {
      body.style.removeProperty("rotate");
      if (!blocked && drag) {
        drag = null;
        syncMotion();
      }
    };
    const timer = find("time");
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncMotion();
      drift.classList.toggle("in-view", visible);
      if (!visible) {
        cancelAnimationFrame(frame);
        mini.hidden = true;
      }
    }).observe(root);
    function clock() {
      timer.textContent = new Date(counter * 1000).toISOString().slice(11, 19);
    }
    setInterval(() => {
      if (visible && running && !document.hidden) {
        counter++;
        clock();
      }
    }, 1000);
    const mini = document.createElement("div");
    mini.className = "sample-float";
    mini.innerHTML = '<canvas width="360" height="203"></canvas><b></b>';
    mini.hidden = true;
    document.body.append(mini);
    document.addEventListener("dialogchange", () => (mini.hidden = true));
    window.addEventListener(
      "scroll",
      () => {
        if (mini.hidden) return;
        const area = root.getBoundingClientRect();
        if (area.bottom < innerHeight * 0.4 || area.top > innerHeight * 0.6) mini.hidden = true;
      },
      { passive: true },
    );
    const miniCtx = $("canvas", mini).getContext("2d");
    let autoHide,
      lastTap = 0;
    orbit.addEventListener("pointerdown", (e) => (lastTap = e.clientY));
    function run(type, params = {}, title, caption) {
      kind = type;
      opts = params;
      const info = chapters.find((item) => item[0] === kind);
      find(".readout b").textContent = title || info?.[1] || "Velo 400X";
      find(".readout p").textContent = caption || info?.[3] || "Select another tool to edit this sample.";
      cancelAnimationFrame(frame);
      canvas.hidden = false;
      const duration =
        kind === "styled" ? Math.max(2600, opts.lines.length * 870) : kind === "orbit" ? 3600 : 2160;
      const rect = canvas.getBoundingClientRect();
      mini.hidden = rect.bottom < innerHeight && rect.top > 96;
      if (!mini.hidden) {
        $("b", mini).textContent = find(".readout b").textContent;
        mini.classList.toggle("above", lastTap > innerHeight * 0.53);
        clearTimeout(autoHide);
        autoHide = setTimeout(() => (mini.hidden = true), duration + 430);
      }
      const start = performance.now();
      function render(time) {
        const t = reduced.matches
          ? 0.79
          : Math.min(kind === "styled" ? 0.975 : 0.92, Math.max(0, (time - start) / duration));
        if (kind === "overlay" && opts.proxy) {
          const img = opts.local ? (opts.img ??= new Image()) : proxy;
          if (!img.getAttribute("src")) img.src = opts.proxy;
          if (img.complete && img.naturalWidth) {
            ctx.fillStyle = "#050505";
            ctx.fillRect(0, 0, 720, 405);
            if (opts.local) {
              const scale = Math.min(720 / img.width, 405 / img.height);
              ctx.drawImage(
                img,
                (720 - img.width * scale) / 2,
                (405 - img.height * scale) / 2,
                img.width * scale,
                img.height * scale,
              );
            } else
              ctx.drawImage(
                img,
                (opts.ix % 20) * 112,
                Math.floor(opts.ix / 20) * 64,
                112,
                64,
                0,
                0,
                720,
                405,
              );
          } else if (!img.complete) {
            img.onload = () => {
              if (kind === "overlay" && opts === params) render(performance.now());
            };
          }
        } else paint(ctx, kind, t, opts);
        if (!mini.hidden) miniCtx.drawImage(canvas, 0, 0, 360, 203);
        if (!reduced.matches && t < (kind === "styled" ? 0.975 : 0.92))
          frame = requestAnimationFrame(render);
      }
      render(start);
    }
    const replay = find(".replay");
    replay.onclick = () => run(kind, opts, find(".readout b").textContent, find(".readout p").textContent);
    if (root.closest(".studio") && !reduced.matches) {
      const steps = [
        ["btnSplit", "split"],
        ["btnAdj", "adj"],
        ["btnEasyEase", "graph"],
        ["al-left", "align", { x: -135 }],
        ["btnTextExplodeChars", "text"],
      ];
      let step = 0,
        highlight,
        ready = performance.now() + 4800;
      const auto = document.createElement("button");
      auto.className = "auto-run";
      auto.setAttribute("aria-label", "Pause guided demo");
      auto.innerHTML = icon("pause");
      replay.before(auto);
      replay.hidden = true;
      find(".readout div").setAttribute("aria-live", "off");
      function release() {
        find(".readout div").setAttribute("aria-live", "polite");
        clearInterval(interval);
        highlight?.classList.remove("guided");
        auto.remove();
        replay.hidden = false;
      }
      const interval = setInterval(() => {
        if (
          !visible ||
          document.hidden ||
          $("dialog[open]") ||
          orbit.matches(":hover") ||
          canvas.getBoundingClientRect().top > innerHeight ||
          performance.now() < ready
        )
          return;
        const rect = output.getBoundingClientRect();
        if (rect.top < 85 || rect.bottom > innerHeight) return;
        highlight?.classList.remove("guided");
        const [id, demo, params] = steps[step++ % steps.length];
        highlight = find('[data-id="' + id + '"]');
        highlight.classList.add("guided");
        setTimeout(() => {
          if (auto.isConnected && visible && !document.hidden && !orbit.matches(":hover"))
            run(demo, params);
        }, 535);
        ready = performance.now() + 4400;
      }, 450);
      auto.onclick = () => {
        if (auto.getAttribute("aria-pressed") === "true") {
          auto.setAttribute("aria-pressed", "false");
          auto.setAttribute("aria-label", "Pause guided demo");
          auto.innerHTML = icon("pause");
          ready = performance.now();
        } else {
          auto.setAttribute("aria-pressed", "true");
          auto.setAttribute("aria-label", "Resume guided demo");
          auto.innerHTML = icon("play");
          ready = Infinity;
          cancelAnimationFrame(frame);
        }
      };
      orbit.addEventListener("pointerdown", release, { once: true });
      orbit.addEventListener("focusin", release, { once: true });
      reduced.addEventListener("change", release, { once: true });
    }
    const livePanel = window.createLivePanel(
      find(".face"),
      run,
      () => open(activeTab),
      () => [kind, opts, find(".readout b").textContent, find(".readout p").textContent],
    );
    function open(tab) {
      if (Object.hasOwn(tabs, tab)) {
        activeTab = tab;
        for (const key of Object.keys(tabs))
          find('[data-id="' + key + '"]').setAttribute("aria-pressed", String(key === tab));
      }
      livePanel(tab);
      for (const el of find(".face").children)
        if (!el.classList.contains("panel-live")) el.inert = tab !== activeTab;
    }
    open("quick");
    orbit.addEventListener(
      "click",
      (e) => {
        if (blocked) {
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true,
    );
    orbit.onclick = (e) => {
      const b = e.target.closest("[data-id]");
      if (!b || blocked) return;
      const id = b.dataset.id,
        label = b.getAttribute("aria-label");
      if (Object.hasOwn(window.sampleBuilders, id) || Object.hasOwn(tabs, id)) {
        open(id);
        return;
      }
      if (id === "btnProjectTimerPause") {
        running = !running;
        b.setAttribute("aria-label", running ? "Pause Timer" : "Resume Timer");
        timer.classList.toggle("stopped", !running);
        return;
      }
      if (id === "btnProjectTimerReset") {
        counter = 0;
        clock();
        return;
      }
      if (chapters.some((item) => item[0] === id)) {
        run(id);
        return;
      }
      if (id.startsWith("an-")) {
        run("align", { anchor: id.slice(3) }, label, "Anchor point on the text layer.");
        return;
      }
      if (id.startsWith("al-")) {
        const align = id.slice(3),
          x = align === "left" ? -135 : align === "right" ? 135 : 0,
          y = align === "top" ? -130 : align === "bottom" ? 130 : 0;
        run("align", { x, y, scale: { fitW: 1.5, fitH: 2.1, fitStretch: 1.68 }[align] }, label);
        return;
      }
      const actionTips = {
        btnPreComp: "Group three layers inside one composition.",
        btnUnprecomp: "Bring the individual layers back into view.",
        btnDuplicator: "Duplicate the selected layers.",
        btnOrganize: "Sort the project into media, audio and comp folders.",
        btnSequence: "Start each selected layer at the end of the previous layer.",
        btnQuickPasteImage: "Paste a sample frame from the clipboard.",
        btnAePurge: "Clear cached frames in the sample.",
        btnSmartNull: "Link the layers to a common controller.",
        btnCamera: "Push the camera through the scene.",
        btnFrameAlignLeft: "Move the in point earlier.",
        btnFrameAlignRight: "Move the in point later.",
        btnFrameStackBackward: "Move one level down the layer stack.",
        btnFrameStackForward: "Move one level up the layer stack.",
        btnKeys: "Add position keyframes.",
        btnBounce: "Overshoot the final position and settle.",
        btnMaskLayerSplitter: "Separate a masked layer into two sections.",
      };
      if (actionTips[id]) {
        run("utility", { id }, label, actionTips[id]);
        return;
      }
      const map = {
        btnTextExplodeChars: "text",
        btnTextExplodeWords: "caption",
        btnSplit: "split",
        btnAdj: "adj",
        btnEasyEase: "graph",
        btnEmptyText: "text",
      };
      run(map[id] || "layers", {}, label);
    };
  }
  $$("[data-lab]").forEach(lab);
  renderWorkspaces();
  const reel = $("#reel"),
    film = $("#film"),
    full = $("#fullFilm");
  const captions = new Blob([$("#filmCaptions").textContent], { type: "text/vtt" });
  const source = URL.createObjectURL(captions);
  const pages = /^(?:www\.)?keshavwithvelo\.in$|^(?:[a-f0-9]{8}\.)?keshavwithvelo\.pages\.dev$/.test(location.hostname);
  for (const player of [reel, full]) {
    // The approved master exceeds the file limit on Pages. Both encodes have the same chapter times.
    if (pages) player.src = "assets/velo-web.mp4?v=2";
    player.querySelector("track").src = source;
  }
  let inView = false,
    paused = reduced.matches,
    autoPause = false;
  function sync() {
    if (!inView || document.hidden || $("dialog[open]")) {
      if (!reel.paused) {
        autoPause = true;
        reel.pause();
      }
    } else if (!paused) reel.play().catch(() => {});
  }
  reel.onpause = () => {
    if (!autoPause) paused = true;
    autoPause = false;
  };
  reel.onplay = () => {
    paused = false;
  };
  new IntersectionObserver(
    ([e]) => {
      inView = e.intersectionRatio > 0.25;
      sync();
    },
    { threshold: [0, 0.25, 0.5] },
  ).observe(reel);
  document.addEventListener("visibilitychange", sync);
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      paused = true;
      reel.pause();
    }
  });
  document.addEventListener("dialogchange", () => {
    sync();
    if (film.open) full.play().catch(() => {});
    else full.pause();
  });
  const row = $(".chapters");
  const rail = document.createElement("div");
  rail.className = "timeline-rail";
  row.before(rail);
  rail.append(row);
  for (const side of [-1, 1]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = side < 0 ? "‹" : "›";
    btn.setAttribute("aria-label", side < 0 ? "Earlier chapters" : "Later chapters");
    btn.onclick = () =>
      row.scrollBy({
        left: side * row.clientWidth * 0.82,
        behavior: reduced.matches ? "instant" : "smooth",
      });
    side < 0 ? rail.prepend(btn) : rail.append(btn);
  }
  let lastChapter = -1;
  chapters.forEach(([key, name, , desc]) => {
    const button = document.createElement("button");
    button.title = desc;
    const seconds = VeloMotion.starts[key];
    const at = document.createElement("time");
    at.textContent = new Date(seconds * 1000).toISOString().slice(14, 19);
    const label = document.createElement("span");
    label.textContent =
      { mp3: "MP4 to MP3", sfx: "Sound effects", overlay: "Overlays", audio: "Audio cleaner" }[key] || name;
    button.append(at, label);
    button.onclick = () => {
      reel.currentTime = VeloMotion.starts[key] + 0.14;
      reel.play().catch(() => {});
      if (reel.getBoundingClientRect().bottom < 160) reel.scrollIntoView({ block: "center" });
    };
    row.append(button);
  });
  reel.ontimeupdate = () => {
    const i =
      reel.currentTime >= VeloMotion.outro
        ? -1
        : chapters.findLastIndex(([key]) => reel.currentTime >= VeloMotion.starts[key]);
    if (i === lastChapter) return;
    lastChapter = i;
    Array.from(row.children).forEach((b, j) => {
      b.classList.toggle("current", i === j);
      if (i === j) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
    const b = row.children[i];
    if (
      b &&
      !row.matches(":hover,:focus-within") &&
      (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)
    )
      row.scrollTo({ left: b.offsetLeft, behavior: reduced.matches ? "instant" : "smooth" });
  };
})();
