// Interactive samples at the measured coordinates of the 420px AE 2020 panel.
// Keep CEP, installation files and host operations out of the browser.
(() => {
  const data = window.veloSamples;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  function area(p, key) {
    const { y, end } = data[key];
    const card = el("div", "replica");
    card.style.aspectRatio = "420/" + (end - y);
    card.style.backgroundImage = "url(assets/tabs/p-" + key + ".webp)";
    card.dataset.art = key;
    p.append(card);
    return card;
  }
  function at(c, x, y, w, h, b) {
    const { y: start, end } = data[c.dataset.art];
    Object.assign(b.style, {
      position: "absolute",
      left: x / 4.2 + "%",
      top: ((y - start) * 100) / (end - start) + "%",
      width: w / 4.2 + "%",
      height: (h * 100) / (end - start) + "%",
    });
    c.append(b);
    return b;
  }
  function control(c, spec, fn, tag = "button") {
    const [id, label, ...rect] = spec;
    const b = el(tag, tag === "button" ? "hit" : "sample-field");
    b.setAttribute("aria-label", label);
    if (tag === "button") {
      b.type = "button";
      b.onclick = fn;
    }
    return at(c, ...rect, b);
  }
  function field(c, id, ...rect) {
    const b = control(
      c,
      rect.length ? [id, id, ...rect] : data[c.dataset.art].buttons.find((s) => s[0] === id),
      null,
      "input",
    );
    b.placeholder = b.getAttribute("aria-label");
    return b;
  }
  function msg(p, text) {
    let m = p.querySelector(".demo-message");
    if (!m) {
      m = el("output", "demo-message");
      p.append(m);
    }
    m.textContent = text;
    clearTimeout(m.timer);
    m.hidden = false;
    m.timer = setTimeout(() => (m.hidden = true), 2900);
  }
  function file(accept, onFiles, folder = false) {
    const f = el("input");
    f.type = "file";
    f.accept = accept;
    f.webkitdirectory = folder;
    f.onchange = () => {
      if (f.files.length) onFiles([...f.files]);
    };
    f.click();
  }
  function dragSurface(node, fn) {
    node.dataset.adjust = "true";
    node.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      node.setPointerCapture(e.pointerId);
      fn(e, true);
    };
    node.onpointermove = (e) => {
      if (node.hasPointerCapture(e.pointerId)) fn(e, false);
    };
  }
  function quick(p, run) {
    const c = area(p, "quick");
    for (const spec of window.veloControls.slice(6)) control(c, spec).dataset.id = spec[0];
    const hex = field(c, "Solid hex colour", 80, 797, 302, 35);
    const chip = control(c, ["colour", "Solid colour", 36, 797, 34, 35], null, "input");
    chip.type = "color";
    hex.maxLength = 7;
    hex.style.textAlign = "center";
    const sv = at(c, 36, 689, 321, 99, el("canvas"));
    sv.width = 321;
    sv.height = 99;
    const hue = at(c, 367, 689, 15, 99, el("div"));
    const ctx = sv.getContext("2d", { willReadFrequently: true });
    function update(value) {
      chip.value = value;
      hex.value = value.toUpperCase();
    }
    function rainbow(h) {
      const g = ctx.createLinearGradient(0, 0, 321, 0);
      g.addColorStop(0, "white");
      g.addColorStop(1, "hsl(" + h + ",100%,50%)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 321, 99);
      const b = ctx.createLinearGradient(0, 0, 0, 99);
      b.addColorStop(0, "transparent");
      b.addColorStop(1, "black");
      ctx.fillStyle = b;
      ctx.fillRect(0, 0, 321, 99);
    }
    const pick = (x, y) =>
      update(
        "#" +
          [...ctx.getImageData(x, y, 1, 1).data]
            .slice(0, 3)
            .map((n) => n.toString(16).padStart(2, "0"))
            .join(""),
      );
    const coord = (x, len, size) => Math.min(size - 1, Math.max(0, Math.floor((x / len) * size)));
    dragSurface(sv, (e) =>
      pick(coord(e.offsetX, sv.clientWidth, 321), coord(e.offsetY, sv.clientHeight, 99)),
    );
    dragSurface(hue, (e) => {
      rainbow(coord(e.offsetY, hue.clientHeight, 360));
      pick(320, 0);
    });
    rainbow(0);
    update("#ff0000");
    hex.onchange = () => update(/^#?[\da-f]{6}$/i.test(hex.value) ? "#" + hex.value.slice(-6) : chip.value);
    chip.oninput = () => update(chip.value);
    control(c, ["solid", "Create Solid", 24, 858, 369, 40], () =>
      run("solid", { color: chip.value }, "Solid layer", hex.value),
    );
  }
  function graph(p, run) {
    const c = area(p, "graph"),
      specs = data.graph.buttons;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 280 280");
    at(c, ...specs[1].slice(2), svg);
    const curves = structuredClone(data.curves),
      slots = [];
    const status = at(c, 34, 527, 350, 28, el("div", "sample-status"));
    let applied = curves[0],
      value = curves[0],
      saving = false,
      handle = 0;
    function draw(curve, title) {
      value = curve;
      const [a, b] = curve.handles;
      svg.innerHTML =
        '<path fill="none" stroke="#888" stroke-dasharray="3 3" d="M18 262 L' +
        a.join(" ") +
        " M262 262 L" +
        b.join(" ") +
        '"/><path fill="none" stroke="red" stroke-width="3.5" d="' +
        curve.curve +
        '"/>' +
        [a, b]
          .map(
            ([x, y]) =>
              '<circle fill="#111" stroke="red" stroke-width="3" r="8" cx="' + x + '" cy="' + y + '"/>',
          )
          .join("");
      if (title) {
        status.textContent = title;
        run("graph", { curve: curve.curve }, "Graph Editor", title);
      }
    }
    draw(value);
    status.textContent = "Copy an AE graph, tweak the handles, then apply it back.";
    dragSurface(svg, (e, start) => {
      const toUnit = (n) => Math.min(262, Math.max(18, (n / svg.clientWidth) * 280));
      const x = toUnit(e.offsetX),
        y = toUnit(e.offsetY);
      const handles = structuredClone(value.handles);
      if (start) {
        const d = handles.map(([a, b]) => Math.hypot(a - x, b - y));
        handle = d[0] < d[1] ? 0 : 1;
      }
      handles[handle] = [x, y];
      const [[a, b], [d, f]] = handles;
      // Sample the speed of the edited cubic, normalizing to the plot.
      const pts = Array.from({ length: 101 }, (_, i) => {
        const t = i / 100,
          u = 1 - t;
        const v = (j, k) => u * u * j + 2 * u * t * (k - j) + t * t * (1 - k);
        const dx = v((a - 18) / 244, (d - 18) / 244),
          dy = v((262 - b) / 244, (f - 18) / 244);
        return [
          18 * u ** 3 + 3 * u * u * t * a + 3 * u * t * t * d + 262 * t ** 3,
          Math.abs(dy / Math.max(0.01, dx)),
        ];
      });
      const max = Math.max(0.01, ...pts.map((v) => v[1]));
      const curve = "M" + pts.map(([x, v]) => x + " " + (262 - (244 * v) / max)).join(" L");
      draw({ curve, handles }, "Custom speed");
    });
    control(c, ["save", "Save Graph", 316, 330, 68, 25], () => {
      saving = !saving;
      status.textContent = saving ? "Select a slot to save this curve." : "Save cancelled.";
    });
    for (const [i, spec] of specs.slice(2, 12).entries()) {
      const n = i + 1;
      const b = control(c, spec, () => {
        if (saving || !curves[n]) {
          curves[n] = value;
          saving = false;
          const icon = svg.cloneNode(true);
          icon.querySelectorAll("circle,path:first-child").forEach((e) => e.remove());
          icon.removeAttribute("style");
          b.replaceChildren(icon);
          b.classList.add("new-curve");
          b.setAttribute("aria-label", "Saved curve " + n);
        }
        slots.forEach((x) => x.classList.toggle("picked", x === b));
        draw(curves[n], b.getAttribute("aria-label"));
      });
      slots.push(b);
    }
    control(c, specs[0], () => p.closeTool());
    control(c, specs[12], () => draw(applied, "Copied the sample graph"));
    control(c, specs[13], () => {
      slots.forEach((x) => x.classList.remove("picked"));
      saving = false;
      draw(curves[0], "Reset speed graph");
    });
    control(c, specs[14], () => {
      applied = value;
      draw(applied, "Applied to the sample keyframes");
    });
  }
  function gradient(p, run) {
    const c = area(p, "color"),
      grid = el("div", "swatches");
    p.append(grid);
    const choose = (col, title) => run("gradient", { swatches: col }, "Gradient", title);
    const fill = () => {
      grid.replaceChildren();
      data.gradients.forEach(([, bg], i) => {
        const tile = el("button");
        tile.style.backgroundImage = bg;
        tile.setAttribute("aria-label", "Apply gradient " + (i + 1));
        tile.onclick = () => {
          grid.querySelector(".picked")?.classList.remove("picked");
          tile.classList.add("picked");
          choose(bg.match(/rgb\([^)]+\)/g), tile.getAttribute("aria-label"));
        };
        grid.append(tile);
      });
    };
    fill();
    control(c, ["library", "Gradients", 38, 183, 165, 40], fill);
    async function sample(blob) {
      if (!blob) return;
      try {
        const image = await createImageBitmap(blob, { resizeWidth: 5, resizeHeight: 2 });
        const ctx = el("canvas").getContext("2d");
        ctx.drawImage(image, 0, 0, 5, 2);
        image.close();
        grid.replaceChildren();
        for (let i = 0; i < 10; i++) {
          const colors = [0, 1].map(
            (j) =>
              "rgb(" +
              [...ctx.getImageData((i + j) % 5, Math.floor(i / 5), 1, 1).data].slice(0, 3).join(",") +
              ")",
          );
          const b = el("button");
          b.style.background = "linear-gradient(" + colors.join(",") + ")";
          b.setAttribute("aria-label", "Image colour " + (i + 1));
          b.onclick = () => choose(colors, b.getAttribute("aria-label"));
          grid.append(b);
        }
      } catch {
        msg(p, "Choose a smaller PNG or JPG.");
      }
    }
    control(c, ["paste", "Paste image colors", 212, 183, 170, 40], async () => {
      try {
        const [item] = await navigator.clipboard.read();
        const t = item.types.find((k) => k.startsWith("image/"));
        if (!t) throw Error();
        await sample(await item.getType(t));
      } catch {
        file("image/*", ([f]) => sample(f));
      }
    });
    p.onpaste = (e) => sample(e.clipboardData.files[0]);
  }

  function comps(p, run) {
    const vault = { saved: [], projects: [], effects: [] };
    let number = 0;
    function draw(key) {
      p.replaceChildren();
      const c = area(p, key),
        list = el("div", "sample-list");
      p.append(list);
      const rows = vault[key];
      let query = "";
      function refresh() {
        list.replaceChildren();
        for (const row of rows) {
          if (!row.name.toLowerCase().includes(query)) continue;
          const b = el("button", "", row.name),
            remove = el("button", "", "×"),
            line = el("div");
          b.onclick = () =>
            row.sample
              ? run(...row.sample)
              : run(
                  key === "effects" ? "overlay" : "project",
                  {},
                  row.name,
                  "Previewing this selection in the sample composition.",
                );
          remove.setAttribute("aria-label", "Remove " + row.name);
          remove.onclick = () => {
            rows.splice(rows.indexOf(row), 1);
            refresh();
          };
          line.append(b, remove);
          list.append(line);
        }
        if (!list.childElementCount && (key === "effects" || query))
          list.textContent = query ? "No matching effects." : "No effects scanned yet.";
      }
      function add(folder) {
        file(
          ".aep,.aepx",
          (files) => {
            const projects = files.filter((f) => /\.aepx?$/i.test(f.name));
            for (const f of projects) vault.projects.push({ name: f.name });
            if (projects.length) draw("projects");
            else msg(p, "Choose an After Effects project.");
          },
          folder,
        );
      }
      const actions = {
        btnCompSaverTopChooseFolder: () => add(true),
        btnCompSaverRefreshLibrary: () => {
          refresh();
          msg(p, "Library refreshed");
        },
        btnCompSaverClearAll: () => {
          if (!rows.length) return msg(p, "Library is empty.");
          if (confirm("Clear this demo list?")) {
            rows.length = 0;
            refresh();
          }
        },
        btnSaveComp: () => {
          rows.unshift({ name: "Velo 400X · Comp " + ++number, sample: p.currentEdit() });
          refresh();
          run("save");
        },
        btnCompProjectSaveOpen: () => {
          rows.unshift({ name: "Velo 400X " + ++number + ".aep" });
          refresh();
          run("project");
        },
        btnCompProjectAddFile: () => add(false),
        btnCompProjectAddFolder: () => add(true),
        btnCompEffectsRefresh: () => {
          rows.splice(
            0,
            rows.length,
            ...["Gaussian Blur", "Levels", "Glow", "Tint", "Fill"].map((name) => ({ name })),
          );
          refresh();
          msg(p, "Sample effects loaded");
        },
      };
      for (const spec of data[key].buttons) {
        const id = spec[0];
        if (id === "compEffectsSearch") {
          const search = field(c, id);
          search.oninput = () => {
            query = search.value.toLowerCase();
            refresh();
          };
        } else control(c, spec, actions[id] || (() => draw(id)));
      }
      refresh();
    }
    draw("saved");
  }
  function overlays(p, run) {
    const c = area(p, "folders"),
      tree = el("div", "asset-tree"),
      status = el("p", "lib-status");
    p.append(status, tree);
    let sound = false,
      enabled = true,
      stop = () => {},
      playing;
    const local = [[], []],
      search = field(c, "overlayScopedSearch");
    const audio = new Audio();
    audio.preload = "none";
    audio.volume = 0.38;
    audio.src = "assets/tabs/audition.m4a";
    const reset = () => {
      stop();
      clearTimeout(audio.timer);
      audio.pause();
      playing?.classList.remove("picked");
    };
    p.deactivate = reset;
    new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) reset();
    }).observe(p);
    function populate() {
      reset();
      tree.replaceChildren();
      const filter = search.value.trim().toLowerCase(),
        dirs = new Map([["", tree]]);
      status.textContent = sound
        ? "SFX loaded. Open a folder, then click any sound to preview."
        : "Overlays loaded. Open a folder.";
      const files = sound ? veloLibrary.sounds : veloLibrary.pictures;
      function insert([parts, name, ext, hoverIndex], ix, custom) {
        if (filter && ![...parts, name, ext].join(" ").toLowerCase().includes(filter)) return;
        let key = "",
          container = tree;
        for (const part of parts) {
          key += "/" + part;
          if (!dirs.has(key)) {
            const dir = el("details"),
              head = el("summary", "", part),
              content = el("div", "folder-content");
            head.append(el("small"));
            dir.open = !!filter;
            dir.append(head, content);
            container.append(dir);
            dirs.set(key, content);
          }
          container = dirs.get(key);
        }

        if (sound) {
          const row = el("div", "sample-sound"),
            btn = el("button"),
            add = el("button", "", "+");
          btn.append(el("span", "", "▶"), el("b", "", name), el("small", "", ext));
          btn.setAttribute("aria-label", "Play " + name);
          add.setAttribute("aria-label", "Add " + name);
          btn.onclick = () => {
            const pause = playing === btn && !audio.paused;
            reset();
            if (pause) return;
            playing = btn;
            btn.classList.add("picked");
            const src = custom?.url || "assets/tabs/audition.m4a";
            if (audio.getAttribute("src") !== src) audio.src = src;
            const start = custom ? 0 : (ix * 2) / 3;
            audio.currentTime = start;
            audio.onplaying = () => {
              clearTimeout(audio.timer);
              audio.timer = setTimeout(() => {
                audio.pause();
                btn.classList.remove("picked");
              }, 605);
            };
            audio.play().catch(() => {
              btn.classList.remove("picked");
              status.textContent = "Preview unavailable. Try again.";
            });
            run("sfx", {}, name, "Sound effect preview");
          };
          add.onclick = () => run("sfx", {}, name, "Added to the sample timeline.");
          row.append(btn, add);
          container.append(row);
        } else {
          const b = el("button", "asset-card"),
            thumb = el("span");
          b.setAttribute("aria-label", name);
          b.append(thumb, el("b", "", name), el("small", "", ext));
          function still() {
            thumb.style.backgroundImage = custom
              ? "url(" + custom.url + ")"
              : "url(assets/tabs/library.webp?v=2)";
            thumb.style.backgroundSize = custom ? "contain" : "2000% 3500%";
            thumb.style.backgroundPosition = custom
              ? "center"
              : ((ix % 20) * 100) / 19 + "% " + (Math.floor(ix / 20) * 100) / 34 + "%";
          }
          still();
          if (hoverIndex >= 0) {
            b.onpointerenter = () => {
              stop();
              if (!enabled || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
              let t = 0;
              thumb.style.backgroundImage =
                "url(assets/tabs/hover" + Math.floor(hoverIndex / 50) + ".webp?v=2)";
              thumb.style.backgroundSize = "3000% 4000%";
              const frame = () => {
                thumb.style.backgroundPosition =
                  (((hoverIndex % 5) * 6 + (t % 6)) * 100) / 29 +
                  "% " +
                  ((Math.floor((hoverIndex % 50) / 5) * 4 + Math.floor(t / 6)) * 100) / 39 +
                  "%";
                t = (t + 1) % 24;
              };
              frame();
              const timer = setInterval(frame, 84);
              stop = () => {
                clearInterval(timer);
                still();
              };
            };
            b.onpointerleave = () => stop();
          }
          b.onclick = () => {
            tree.querySelector(".picked")?.classList.remove("picked");
            b.classList.add("picked");
            run(
              "overlay",
              { proxy: custom?.url || "assets/tabs/library.webp?v=2", ix, local: !!custom },
              name,
              "Overlay preview · Double-click to add.",
            );
          };
          b.ondblclick = () => {
            b.click();
            status.textContent = "Added " + name + " to the sample.";
          };
          container.append(b);
        }
      }
      files.forEach((item, index) => insert(item, index));
      for (const item of local[+sound]) {
        const dot = item.name.lastIndexOf(".");
        insert(
          [
            [],
            dot > 0 ? item.name.slice(0, dot) : item.name,
            dot > 0 ? item.name.slice(dot + 1).toUpperCase() : "",
            -1,
          ],
          0,
          item,
        );
      }
      for (const group of dirs.values())
        if (group !== tree)
          group.previousSibling.lastElementChild.textContent = "(" + group.childElementCount + ")";
      if (!tree.childElementCount) status.textContent = "No matches";
    }
    search.oninput = populate;
    const buttons = data.folders.buttons;
    const change = (mode) => {
      if (mode === sound) return;
      sound = mode;
      search.value = "";
      c.classList.toggle("in-sfx", mode);
      populate();
    };
    control(c, buttons[0], () => change(false));
    control(c, buttons[1], () => change(true));
    const power = control(c, buttons[2], () => {
      enabled = !enabled;
      power.classList.toggle("powered-off", !enabled);
      power.setAttribute("aria-pressed", String(enabled));
      reset();
      status.textContent = enabled ? "Hover previews enabled" : "Hover previews paused";
    });
    control(c, buttons[3], () => {
      const mode = sound;
      file(
        mode ? "audio/*" : "image/*",
        (files) => {
          for (const f of files
            .filter((f) =>
              mode ? f.type.startsWith("audio/") : /^image\/(png|jpeg|gif|webp)$/.test(f.type),
            )
            .slice(0, 100)) {
            local[+mode].push({ name: "Custom/" + f.name, url: URL.createObjectURL(f) });
          }
          populate();
          status.textContent = "Custom files stay in this tab.";
        },
        true,
      );
    });
    control(c, buttons[5], () => {
      search.value = "";
      populate();
    });
    populate();
  }
  function media(p, run) {
    let current = "media",
      device = 0;
    function draw(key) {
      current = key;
      p.replaceChildren();
      const c = area(p, key),
        specs = data[key].buttons;
      for (const [i, k] of ["enhance", "download", "media"].entries())
        control(c, specs[i + 3], () => draw(k));
      control(c, specs[1], () => (key === "media" ? p.closeTool() : draw("media")));
      control(c, specs[2], () => p.closeTool());
      const folder = () => msg(p, "In this demo, files use your browser’s Downloads folder.");
      if (key === "download") {
        const input = field(c, "videoDownloaderUrl"),
          format = control(c, specs[7], null, "select");
        for (const name of ["Best Quality MP4", "Music MP3"]) format.add(new Option(name, name));
        const film = document.getElementById("reel").src;
        const start = field(c, "videoDownloaderRangeStart"),
          end = field(c, "videoDownloaderRangeEnd");
        start.placeholder = "Start time";
        end.placeholder = "End time";
        start.type = end.type = "number";
        start.min = end.min = 0;
        start.max = end.max = 218;
        const preview = at(c, 25, 211, 370, 142, el("button", "video-poster", "Use demo video"));
        const progress = at(c, 30, 516, 355, 32, el("div", "sample-status", "Ready"));
        const ranges = [start, end].map((box, i) => {
          const t = field(c, "Trim " + (i ? "end" : "start"), 26, 431, 368, 24);
          t.classList.add("clip-range");
          t.type = "range";
          t.min = 0;
          t.max = 218;
          t.value = i ? 218 : 0;
          box.oninput = () => {
            t.value = box.value;
          };
          t.oninput = () => (box.value = t.value);
          return t;
        });
        preview.onclick = () => {
          input.value = film;
          input.oninput();
        };
        input.oninput = () => {
          preview.textContent = input.value ? "Preview demo video" : "Use demo video";
          preview.style.backgroundImage = input.value
            ? "linear-gradient(#0007,#0007),url(assets/poster.webp)"
            : "none";
          progress.textContent = input.value ? "Sample ready" : "Ready";
        };
        control(c, specs[12], () => {
          if (!input.value) preview.click();
          if (+ranges[0].value >= +ranges[1].value) return msg(p, "Choose an end time after the start.");
          const mp3 = format.selectedIndex;
          run(
            mp3 ? "mp3" : "download",
            {},
            mp3 ? "Music MP3" : "Downloader",
            "Browser preview uses the store film only.",
          );
          if (input.value !== film || mp3 || +ranges[0].value || +ranges[1].value < 218) {
            progress.textContent = "Preview only · Use the extension to export.";
            return;
          }
          const link = el("a");
          link.href = film;
          link.download = "Velo-400X.mp4";
          link.click();
          progress.textContent = "Demo video sent to browser downloads";
        });
        control(c, specs[13], () => run("download", {}, "Import", "Sample clip added to the project."));
        control(c, specs[14], () => draw(key));
        control(c, specs[15], folder);
      } else {
        const bg = key === "media";
        const preview = at(
          c,
          ...(bg ? [10, 142, 399, 117] : [20, 147, 378, 62]),
          el("button", "drop-sample"),
        );
        preview.setAttribute("aria-label", bg ? "Choose photo" : "Choose photo or video");
        function load(f) {
          if (!f || (!f.type.startsWith("image/") && (bg || !f.type.startsWith("video/"))))
            return msg(p, bg ? "Choose a still photo." : "Choose a photo or video.");
          preview.textContent = f.name;
          if (f.type.startsWith("image/")) {
            const img = el("img");
            img.alt = "Selected photo";
            img.src = URL.createObjectURL(f);
            img.onload = img.onerror = () => URL.revokeObjectURL(img.src);
            preview.replaceChildren(img);
          }
          msg(p, "Local preview only. Processing runs in the extension.");
        }
        preview.onclick = () => file(bg ? "image/*" : "image/*,video/*", ([f]) => load(f));
        preview.ondragover = (e) => e.preventDefault();
        preview.ondrop = (e) => {
          e.preventDefault();
          load(e.dataTransfer.files[0]);
        };
        const sample = () =>
          run(
            bg ? "remove" : "enhance",
            {},
            bg ? "BG Remover" : "Enhancer",
            bg ? "Sample edit · Still photos only." : "Sample edit · Photos and video.",
          );
        if (bg) {
          control(c, specs[6], folder);
          control(c, specs[7], () => draw(key));
          control(c, specs[8], sample);
          at(c, 14, 298, 391, 23, el("div", "sample-status", "Still photos only"));
        } else {
          control(c, specs[6], sample);
          const gpu = control(c, specs[7], () => {
            device = 1 - device;
            gpu.textContent = device ? "CPU" : "Auto GPU";
            gpu.classList.add("new-curve");
          });
        }
      }
    }
    draw(current);
  }

  function notes(p) {
    const c = area(p, "notes"),
      entries = [{ text: "", n: 1 }],
      removed = [];
    const search = field(c, "Search notes", 47, 83, 282, 26);
    const body = at(c, 9, 152, 338, 190, el("textarea", "sample-field"));
    body.placeholder = "Take a note…";
    body.setAttribute("aria-label", "Note");
    const list = at(c, 10, 111, 334, 39, el("div", "note-tabs"));
    const count = at(c, 180, 347, 161, 22, el("small", "sample-status"));
    let n = 1,
      active = entries[0];
    function refresh() {
      list.replaceChildren();
      for (const note of entries.filter((v) => v.text.toLowerCase().includes(search.value.toLowerCase()))) {
        const b = el("button", "", "Note " + note.n);
        b.setAttribute("aria-pressed", String(active === note));
        b.onclick = () => {
          active = note;
          refresh();
        };
        list.append(b);
      }
      body.value = active.text;
      body.oninput();
    }
    body.oninput = () => {
      active.text = body.value;
      count.textContent = body.value.length + " characters · This tab";
    };
    search.oninput = refresh;
    const add = () => {
      active = { text: "", n: ++n };
      entries.push(active);
      search.value = "";
      refresh();
    };
    control(c, ["new", "New note", 18, 42, 25, 25], add);
    control(c, ["undo", "Undo deleted note", 259, 43, 24, 24], () => {
      if (!removed.length) return msg(p, "Nothing to undo.");
      active = removed.pop();
      entries.push(active);
      refresh();
    });
    control(c, ["delete", "Clear note", 287, 43, 24, 24], () => {
      removed.push(active);
      entries.splice(entries.indexOf(active), 1);
      if (!entries.length) return add();
      active = entries[0];
      refresh();
    });
    control(c, ["close", "Close notes", 315, 43, 24, 24], () => p.closeTool());
    refresh();
  }
  function social(p) {
    const c = area(p, "social");
    const links = [
      "https://www.instagram.com/keshav._editz/",
      "https://www.youtube.com/@Keshavwithvelo",
      "https://t.me/keshavwithvelochat",
      "https://t.me/Keshavwithvelo",
      "https://discord.gg/Yx5VaqPtFq",
      "mailto:keshavwithvelo@gmail.com",
    ];
    links.forEach((href, i) => {
      const b = control(
        c,
        [
          "social",
          ["Instagram", "YouTube", "Telegram chat", "Material channel", "Discord", "Email"][i],
          25,
          69 + i * 59,
          368,
          50,
        ],
        null,
        "a",
      );
      b.href = href;
      b.rel = "noopener";
      b.target = "_blank";
      b.className = "hit";
    });
    control(c, ["close", "Close social links", 367, 24, 26, 26], () => p.closeTool());
    control(c, ["updates", "Check updates", 25, 424, 368, 52], () =>
      document.querySelector("[data-dialog=account]").click(),
    );
    control(c, ["manage", "Manage license", 25, 482, 368, 28], () =>
      document.querySelector("[data-dialog=account]").click(),
    );
  }
  window.sampleBuilders = {
    quick,
    beat: comps,
    color: gradient,
    overlays,
    btnGraphPanel: graph,
    btnAiHub: media,
    btnStickyNotes: notes,
    btnKwvSocials: social,
  };
})();
