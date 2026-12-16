// Browser-only controls. Only visual samples and display names reach the store.
(() => {
  const { slices, templates, names, languages } = window.veloPanels;
  const { names: layouts } = PanelMotion;
  function make(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function button(label, fn, cls = "") {
    const b = make("button", cls, label);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  function input(title, value, type = "text", min, max) {
    const el = make("input");
    el.type = type;
    el.value = value;
    el.setAttribute("aria-label", title);
    if (min != null) el.min = min;
    if (max != null) el.max = max;
    return el;
  }
  function select(label, items, initial) {
    const el = make("select");
    el.setAttribute("aria-label", label);
    items.forEach((item) => el.add(new Option(item, item)));
    if (initial) el.value = initial;
    return el;
  }
  function group(label, el) {
    const item = make("label", "kw-field", label);
    item.append(el);
    return item;
  }
  function row(...items) {
    const node = make("div", "kw-row");
    node.append(...items);
    return node;
  }
  function place(parent, [name, x, y, w, h], bounds, el) {
    if (el.tagName === "BUTTON") {
      el.setAttribute("aria-label", name);
      el.classList.add("kw-hit");
    }
    Object.assign(el.style, {
      position: "absolute",
      left: ((x - bounds.x) / bounds.w) * 100 + "%",
      top: ((y - bounds.y) / bounds.h) * 100 + "%",
      width: (w / bounds.w) * 100 + "%",
      height: (h / bounds.h) * 100 + "%",
    });
    parent.append(el);
    return el;
  }
  function movie() {
    const el = make("video");
    el.loop = true;
    el.muted = true;
    el.playsInline = true;
    el.disablePictureInPicture = true;
    return el;
  }
  function carousel(root, run) {
    const grid = make("div", "kw-art kw-grid");
    const video = movie();
    video.src = "assets/tabs/carousel.mp4";
    video.preload = "auto";
    grid.append(video);
    templates.forEach(([name, ...box], i) => {
      const b = button("", () => {
        grid.querySelectorAll("button").forEach((n) => n.setAttribute("aria-pressed", String(n === b)));
        run(
          "orbit",
          { template: i },
          "Carousel Pro · " + layouts[i],
          "A moving layout for your selected layers.",
        );
      });
      place(grid, [layouts[i], ...box], { x: 13, y: 160, w: 391, h: 315 }, b);
    });
    root.append(grid);
  }
  function library(parent, run, media) {
    const video = movie(),
      list = make("div", "kw-list"),
      tabs = make("div", "kw-row kw-cats"),
      display = make("div", "kw-display"),
      prompt = make("span", null, "Hover over a preset to preview");
    display.append(video, prompt);
    video.hidden = true;
    const filter = input("Search presets", "", "search");
    filter.placeholder = "Search presets";
    let category = "TEXT";
    const saved = new Set();
    function preview(type, i, name) {
      const src = "assets/type/" + i + ".mp4";
      video.hidden = type !== "TEXT";
      prompt.hidden = !video.hidden;
      prompt.textContent = name;
      if (video.hidden) {
        video.pause();
        return;
      }
      if (video.getAttribute("src") !== src) video.src = src;
      media(true);
    }
    function show() {
      list.replaceChildren();
      for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.textContent === category));
      for (const [type, presets] of Object.entries(names)) {
        if (category !== type && category !== "CUSTOM") continue;
        presets.forEach((name, i) => {
          const key = type + i;
          if (
            (category === "CUSTOM" && !saved.has(key)) ||
            !name.toLowerCase().includes(filter.value.toLowerCase())
          )
            return;
          const star = button(saved.has(key) ? "★" : "☆", () => {
            if (saved.has(key)) saved.delete(key);
            else saved.add(key);
            star.textContent = saved.has(key) ? "★" : "☆";
            if (category === "CUSTOM") show();
          });
          star.setAttribute("aria-label", "Toggle favourite · " + name);
          const entry = button(name, () => {
            preview(type, i, name);
            if (type === "CC") run("gradient", { palette: i % 4 }, name, "Sample colour study");
            else
              run(
                "text",
                { words: "VELO", effect: type, index: i },
                name,
                type === "TEXT" ? "See the original motion in the panel." : "Illustrative motion sample.",
              );
          });
          entry.onpointerenter = entry.onfocus = () => preview(type, i, name);
          list.append(row(entry, star));
        });
      }
      if (!list.children.length)
        list.append(
          make("p", null, category === "CUSTOM" ? "Star a preset to keep it here." : "No matches"),
        );
    }
    for (const k of [...Object.keys(names), "CUSTOM"])
      tabs.append(
        button(k, () => {
          category = k;
          filter.value = "";
          video.hidden = true;
          video.pause();
          prompt.hidden = false;
          prompt.textContent = "Select a preset";
          show();
        }),
      );
    filter.oninput = show;
    show();
    parent.append(tabs, filter, row(list, display));
  }
  function apple(root, run, media) {
    let prefix = "",
      suffix = "",
      depth = 20;
    const settings = (extrude, trigger) => {
      const dim = make("div", "kw-dim"),
        form = make("div", "kw-settings");
      form.setAttribute("role", "dialog");
      form.setAttribute("aria-label", extrude ? "3D Extruder Settings" : "Value Settings");
      const before = extrude ? input("Depth", depth, "number", 1, 95) : input("Before", prefix),
        after = input("After", suffix);
      const close = () => {
        root.inert = false;
        dim.remove();
        trigger.focus({ preventScroll: true });
      };
      const save = () => {
        if (extrude) {
          if (!before.value || !before.reportValidity()) return;
          depth = +before.value;
        } else {
          prefix = before.value;
          suffix = after.value;
        }
        close();
      };
      before.maxLength = after.maxLength = 12;
      form.append(
        make("b", null, form.ariaLabel || form.getAttribute("aria-label")),
        group(extrude ? "Depth" : "Before", before),
      );
      if (!extrude) form.append(group("After", after));
      form.append(row(button("Cancel", close), button("Save", save, "kw-red")));
      dim.onkeydown = (e) => {
        if (e.key === "Escape") close();
        if (e.key === "Enter" && e.target.tagName === "INPUT") save();
      };
      dim.onclick = (e) => {
        if (e.target === dim) close();
      };
      root.inert = true;
      dim.append(form);
      root.closest(".face").append(dim);
      before.focus({ preventScroll: true });
    };
    function artwork(id, body) {
      const data = slices[id],
        art = make("div", "kw-art"),
        image = make("img");
      image.alt = "";
      image.draggable = false;
      image.src = "assets/tabs/" + id + ".webp";
      art.append(image);
      body.append(art);
      const fields = {};
      const status = make("p", "kw-status");
      status.setAttribute("role", "status");
      body.append(status);
      const hint = (msg) => {
        status.textContent = msg;
      };
      const choices = {
        beatAudioLayer: ["Velo score.wav"],
        beatIntensity: ["Clean", "Balanced", "Detailed", "Max Beats"],
        beatMarkerColor: ["Red", "Yellow", "Aqua", "Pink", "Green"],
      };
      const labels = {
        btnAppleLiquidAep: "Liquid Glass AEP for Mac",
        btnAppleNumberCounter: "Value Counter",
        btnAppleNumberSettings: "Value Settings",
        btnAppleExtrusion: "3D Extruder",
        btnAppleExtrusionSettings: "3D Extruder Settings",
        btnGenerateBeatMarkers: "Generate Beat Markers",
        btnAppleSilenceDetect: "Detect Silence",
        btnAudioNoiseRemove: "Noise Remover",
        btnAudioVocalRemove: "AI Vocal Remover",
        btnMp3Convert: "Convert to MP3",
        btnVideoConvert: "Convert video",
      };
      const dims = () => ({
        width: +fields.appleWidthNumber.value || 500,
        height: +fields.appleHeightNumber.value || 400,
      });
      const refresh = () => {
        const { width, height } = dims();
        info.textContent = "W " + width + " / H " + height;
      };
      const info = make("span", "kw-size");
      if (id === "glass") place(art, ["Size", 284, 395, 98, 14], data, info);
      data.controls.forEach(([key, x, y, w, h], i) => {
        if (y < data.y - 2) return;
        const label =
          labels[key] ||
          (key.startsWith("btnRefresh")
            ? "Refresh sample audio"
            : key.match(/Dropzone|Select/)
              ? "Use demo file"
              : key);
        let el;
        if (choices[key]) {
          el = select(key, choices[key], { beatIntensity: "Balanced", beatMarkerColor: "Green" }[key]);
        } else if (key.endsWith("Number")) {
          const width = key === "appleWidthNumber";
          el = input(width ? "Width" : "Height", width ? 500 : 400, "number", 1, 10000);
          el.oninput = refresh;
        } else if (key.startsWith("silence")) {
          const noise = key === "silenceNoiseInput";
          el = input(
            noise ? "Noise gate in dB" : "Minimum silence in seconds",
            noise ? -35 : 0.4,
            "number",
            noise ? -100 : 0.1,
            noise ? 0 : 10,
          );
          el.step = noise ? 1 : 0.1;
        } else
          el = button("", () => {
            if (id === "glass") {
              if (key.endsWith("Settings")) return settings(key.includes("Extrusion"), el);
              if (key === "btnAppleNumberCounter")
                return run("counter", { prefix, suffix }, label, "Before and after text applied.");
              if (key === "btnAppleExtrusion") return run("depth", { depth }, label, "Depth " + depth);
              const shape = i < 10 ? key : "Liquid Glass AEP",
                size = dims();
              run(
                "glass",
                { shape, ...size },
                "Liquid Glass · " + shape,
                size.width + " × " + size.height + " px · Sample refraction",
              );
            } else if (key === "btnGenerateBeatMarkers") {
              const detail = fields.beatIntensity.value,
                color = fields.beatMarkerColor.value;
              run("beats", { detail, color }, label, detail + " · " + color + " markers on Velo score.wav");
              hint("Markers added to the sample track.");
            } else if (key.startsWith("btnRefresh")) hint("1 audio layer · Velo score.wav");
            else if (key.match(/Dropzone|Select/))
              hint("Sample selected · Velo score." + (id === "audio" ? "wav" : "mp4"));
            else if (id === "silence") {
              const db = +fields.silenceNoiseInput.value,
                duration = +fields.silenceDurationInput.value;
              run("silence", { db, duration }, label, db + " dB · " + duration + " s minimum");
            } else
              run(
                id === "video" ? "download" : id,
                {},
                label,
                "Sample file · Installed tools process local media.",
              );
          });
        fields[key] = place(art, [label, x, y, w, h], data, el);
      });
    }
    const shell = make("div", "kw-box");
    root.append(shell);
    for (const [key, label] of Object.entries({
      preset: "Preset",
      glass: "Apple Liquid Glass",
      beats: "Auto Beat Marker",
      silence: "Silence Detect",
      audio: "Audio Cleaner",
      mp3: "MP4 to MP3 Converter",
      video: "Video Format Converter",
    })) {
      const item = make("div", "kw-fold"),
        header = button(
          label,
          () => {
            const open = header.getAttribute("aria-expanded") === "false";
            header.setAttribute("aria-expanded", String(open));
            item.classList.toggle("opened", open);
            body.inert = !open;
            if (!body.childElementCount && open) {
              if (key === "preset") library(body, run, media);
              else artwork(key, body);
            }
            for (const other of shell.querySelectorAll(".opened"))
              if (other !== item) {
                other.classList.remove("opened");
                other.querySelector(".kw-head").setAttribute("aria-expanded", "false");
                other.querySelector(".kw-inner").inert = true;
              }
            if (open) root.scrollTop = 0;
            media();
          },
          "kw-head",
        );
      header.setAttribute("aria-expanded", "false");
      const wrap = make("div", "kw-fold-body"),
        body = make("div", "kw-inner");
      body.inert = true;
      wrap.append(body);
      item.append(header, wrap);
      shell.append(item);
    }
  }
  function srt(root, run) {
    const notice = make("p", "kw-status");
    notice.setAttribute("role", "status");
    const box = make("div", "kw-box kw-srt");
    root.append(box);
    const controls = make("div", "kw-srt-controls"),
      manual = make("div", "kw-block"),
      auto = make("div", "kw-block");
    const manualTab = button("Manual", () => switchTo(false)),
      autoTab = button("Auto", () => switchTo(true));
    const studio = make("b", null, "SRT Studio");
    const deepgram = make("a", "srt-site", "↗");
    deepgram.href = "https://deepgram.com/";
    deepgram.target = "_blank";
    deepgram.rel = "noopener";
    deepgram.setAttribute("aria-label", "Open Deepgram");
    const tabs = row(manualTab, autoTab);
    tabs.classList.add("srt-modes");
    box.append(row(studio, deepgram, tabs), controls, notice);
    controls.append(manual, auto);
    const manualAnim = select("Entry animation", [
      "No Animation",
      "Pop Up",
      "Fade Up",
      "Fade In + Out",
      "Slide Up",
      "Word by Word Fade",
      "Word by Word Fade In + Out",
    ]);
    const file = input("SRT file", "", "file");
    file.accept = ".srt";
    file.hidden = true;
    manual.append(
      make("b", null, "Import"),
      group("Entry animation", manualAnim),
      file,
      button("Import SRT File", () => file.click(), "kw-red"),
    );
    const lang = select("Language", languages, "Hinglish");
    const sentence = button("Sentence", () => phraseMode(false)),
      phrase = button("Phrase", () => phraseMode(true));
    const words = input("Words per caption", 4, "range", 1, 8);
    const count = make("output", null, 4);
    const range = make("div", "kw-block");
    const ticks = row(...Array.from({ length: 8 }, (_, i) => make("small", null, i + 1)));
    range.append(row(make("span", null, "Words per caption"), count), words, ticks);
    words.oninput = () => {
      count.textContent = words.value;
      words.style.setProperty("--progress", ((words.value - 1) * 100) / 7 + "%");
    };
    words.oninput();
    function phraseMode(on) {
      range.hidden = !on;
      phrase.setAttribute("aria-pressed", String(on));
      sentence.setAttribute("aria-pressed", String(!on));
    }
    phraseMode(true);
    const entrances = [
      "None",
      "Fade",
      "Fade In + Out",
      "Pop In",
      "Slide Up",
      "Slide Down",
      "Word by Word Fade",
      "Word by Word Fade In + Out",
    ];
    const anim = select("Animation", entrances, "Pop In"),
      size = input("Font Size", 60, "number", 10, 180),
      position = select("Position", ["Bottom", "Center", "Top"]);
    const colors = ["#ffffff", "#ff2323", "#ffeb19", "#1bcc78", "#477eff", "#ff5293"],
      palette = make("div", "kw-palette");
    let color = colors[0];
    colors.forEach((hex) => {
      const b = button("", () => {
        color = hex;
        for (const item of palette.children) item.setAttribute("aria-pressed", String(item === b));
      });
      b.style.background = hex;
      b.setAttribute("aria-pressed", String(hex === color));
      b.setAttribute("aria-label", "Text colour " + hex);
      palette.append(b);
    });
    const style = make("div", "kw-block"),
      options = make("div", "kw-options");
    const toggle = button(
      "Off",
      () => {
        options.hidden = !options.hidden;
        toggle.textContent = options.hidden ? "Off" : "On";
        toggle.setAttribute("aria-pressed", String(!options.hidden));
      },
      "kw-toggle",
    );
    toggle.setAttribute("aria-pressed", "false");
    toggle.setAttribute("aria-label", "Keshav Caption Styler");
    options.hidden = true;
    const layout = select("Layout", ["Luxury Stack", "Editorial Offset"]),
      animation = select(
        "Styler animation",
        [
          ...entrances.slice(0, 6),
          "Blur In",
          "Linear Wipe",
          "Word by Word Slide",
          ...entrances.slice(6),
          "Word by Word Appear",
        ],
        "Fade",
      );
    const preset = select("Preset", ["Luxury Gold", "Seagram Script"]);
    const layers = ["#ffffff", "#d9b45a", "#ffffff"].map((val, i) =>
      input("Layer " + (i + 1), val, "color"),
    );
    preset.onchange = () => {
      layers[1].value = preset.selectedIndex ? "#fcbab2" : "#d9b45a";
    };
    options.append(
      row(group("Layout", layout), group("Anim", animation)),
      row(group("Preset", preset), group("Layer colors", row(...layers))),
    );
    style.append(row(make("b", null, "Keshav Caption Styler"), toggle), options);
    const key = button("API Key", () => {
      keyHelp.hidden = !keyHelp.hidden;
    });
    const keyHelp = make(
      "p",
      "kw-status",
      "Connect a transcription key inside After Effects. This demo uses a sample and never asks for your key.",
    );
    keyHelp.hidden = true;
    const remove = button("Delete Subs", () => {
      captions = [];
      renderTranscript();
      notice.textContent = "Captions cleared.";
    });
    const generate = button(
      "Generate Captions",
      () => {
        const sample =
          lang.value === "Hindi"
            ? ["ये है आपका", "अपने आप बना", "कैप्शन"]
            : lang.value === "Hinglish"
              ? ["Yeh hai aapka", "auto generated", "caption"]
              : ["Here is your", "auto generated", "caption"];
        const lines = range.hidden
          ? sample
          : sample.flatMap((line) => {
              const list = line.split(" "),
                arr = [];
              for (let i = 0; i < list.length; i += +words.value)
                arr.push(list.slice(i, i + +words.value).join(" "));
              return arr;
            });
        captions = lines.map((text, i) => ({ start: i * 1600, end: (i + 1) * 1600, text }));
        renderTranscript();
        notice.textContent =
          (["Hindi", "Hinglish", "English"].includes(lang.value) ? lang.value : "English") +
          " sample · Select audio and connect your key in AE for live transcription.";
        reveal();
      },
      "kw-red",
    );
    const captionStyle = make("div", "kw-block");
    captionStyle.append(
      make("b", null, "Caption Style"),
      group("Font size", size),
      group("Position", position),
      group("Text color", palette),
    );
    const modes = make("div", "kw-block srt-phrases");
    modes.append(phrase, sentence);
    const tools = row(key, remove);
    tools.classList.add("srt-tools");
    auto.append(
      make("b", null, "Auto Caption"),
      group("Language", lang),
      modes,
      range,
      group("Anim", anim),
      captionStyle,
      style,
      tools,
      keyHelp,
      generate,
    );
    let captions = [],
      editing = false;
    const add = button("Add to Comp", () => {
      const lines = captions.map((c) => c.text.trim()).filter(Boolean);
      if (!lines.length) {
        notice.textContent = "Add text to a caption first.";
        return;
      }
      const styler = !auto.hidden && !options.hidden;
      run(
        "styled",
        {
          lines: lines.slice(0, 8),
          offset: !!layout.selectedIndex,
          animation: auto.hidden ? manualAnim.value : styler ? animation.value : anim.value,
          size: auto.hidden ? 60 : +size.value,
          styler,
          position: auto.hidden ? "Center" : position.value,
          colors: layers.map((el) => el.value),
          color: auto.hidden ? "#ffffff" : color,
        },
        "SRT Pro · " + (styler ? preset.value : "Captions"),
        "Previewing " +
          Math.min(lines.length, 8) +
          " of " +
          lines.length +
          " captions. Export SRT for the complete transcript.",
      );
    });
    const transcript = make("div", "kw-block kw-transcript"),
      list = make("div", "kw-lines"),
      countLabel = make("small");
    const toggleEdit = button("Edit", () => renderTranscript(!editing));
    const timecode = (ms) => new Date(ms).toISOString().slice(11, 23).replace(".", ",");
    const srtFile = button("SRT", () => {
      const content = captions
        .map(({ start, end, text }, i) =>
          [i + 1, timecode(start) + " --> " + timecode(end), text].join("\r\n"),
        )
        .join("\r\n\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([content], { type: "application/x-subrip;charset=utf-8" }));
      a.download = "Velo captions.srt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    });
    srtFile.setAttribute("aria-description", "Download SRT");
    transcript.append(row(make("b", null, "Transcript"), toggleEdit), list, row(srtFile, countLabel));
    controls.append(add, transcript);
    function switchTo(isAuto) {
      manualTab.setAttribute("aria-pressed", String(!isAuto));
      autoTab.setAttribute("aria-pressed", String(isAuto));
      auto.hidden = !isAuto;
      manual.hidden = isAuto;
      root.scrollTop = 0;
      notice.textContent = isAuto
        ? "Set the API key, select a clip, then generate captions."
        : "Set the API key, select a clip, then generate captions.";
    }
    function reveal() {
      root.scrollTo({
        top: root.scrollHeight,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    }
    function renderTranscript(edit = false) {
      list.replaceChildren();
      editing = edit;
      toggleEdit.textContent = editing ? "Done" : "Edit";
      add.disabled = toggleEdit.disabled = srtFile.disabled = !captions.length;
      countLabel.textContent = captions.length + " captions";
      if (!captions.length)
        list.append(make("p", null, "Import or generate captions to preview transcript here."));
      captions.forEach((entry, i) => {
        const line = editing ? input("Caption " + (i + 1), entry.text) : make("span", null, entry.text);
        if (editing) line.oninput = () => (entry.text = line.value);
        list.append(row(make("small", null, timecode(entry.start).slice(0, 8)), line));
      });
    }
    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return;
      file.value = "";
      if (f.size > 512000) {
        notice.textContent = "Use an SRT under 500 KB for the preview.";
        return;
      }
      const ms = (str) => str.split(/[:,.]/).reduce((a, n, i) => a * (i === 3 ? 1000 : 60) + Number(n), 0);
      const entries = [];
      for (const block of (await f.text())
        .trim()
        .replaceAll("\r", "")
        .split(/\n\s*\n/)) {
        const result = block.match(
          /^(?:\d+\s+)?(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*\n([\s\S]+)/,
        );
        if (result && ms(result[1]) < ms(result[2]) && ms(result[2]) < 86400000)
          entries.push({ start: ms(result[1]), end: ms(result[2]), text: result[3].trim() });
      }
      if (!entries.length || entries.length > 2000) {
        notice.textContent = "Use a valid SRT with up to 2,000 cues.";
        return;
      }
      captions = entries;
      renderTranscript();
      notice.textContent = "Imported locally in this tab.";
      reveal();
    };
    renderTranscript();
    switchTo(false);
  }
  // Some mobile compositors route vertical swipes on a preserve-3d surface
  // to the viewport. Keep list scrolling inside the device and leave the bezel
  // and tab strip available for rotation.
  function trackScroll(panel) {
    let y, area;
    panel.addEventListener(
      "touchstart",
      (e) => {
        area = null;
        if (e.touches.length !== 1 || e.target.closest("input[type=range],[data-adjust],textarea")) return;
        y = e.touches[0].clientY;
        area = e.target.closest(".kw-lines,.kw-list,.kw-page");
      },
      { passive: true },
    );
    panel.addEventListener(
      "touchmove",
      (e) => {
        if (!area || !e.cancelable || e.touches.length !== 1 || panel.closest(".dragging")) return;
        const next = e.touches[0].clientY,
          dy = y - next;
        if (Math.abs(dy) < 2) return;
        y = next;
        const canScroll = (node) =>
          node &&
          node.scrollHeight > node.clientHeight + 1 &&
          (dy > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 0);
        const target = canScroll(area) ? area : panel.firstElementChild;
        if (!canScroll(target)) return;
        e.preventDefault();
        target.scrollTop += dy;
      },
      { passive: false },
    );
  }
  window.createLivePanel = (face, run, closeTool, currentEdit) => {
    const root = make("div", "panel-live"),
      builders = { text: apple, srt, carousel, ...window.sampleBuilders };
    face.append(root);
    trackScroll(root);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    function media(user = false) {
      for (const video of root.querySelectorAll("video")) {
        if (
          visible &&
          !document.hidden &&
          !video.hidden &&
          !video.closest("[inert]") &&
          (!reduced.matches || user)
        )
          video.play().catch(() => {});
        else video.pause();
      }
    }
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      media();
    }).observe(root);
    document.addEventListener("visibilitychange", () => media());
    reduced.addEventListener("change", () => media());
    const cache = new Map();
    return (tab) => {
      root.querySelectorAll("video").forEach((v) => v.pause());
      const outgoing = root.firstElementChild;
      if (outgoing) {
        outgoing.savedScroll = outgoing.scrollTop;
        outgoing.deactivate?.();
      }
      root.replaceChildren();
      root.classList.toggle("sample-mode", Object.hasOwn(window.sampleBuilders, tab));
      root.classList.toggle("full-panel", tab.startsWith("btn"));
      face.querySelector(".kw-dim")?.remove();
      root.hidden = !Object.hasOwn(builders, tab);
      if (root.hidden) return false;
      const page = cache.get(tab) || make("div", "kw-page");
      page.closeTool = closeTool;
      page.currentEdit = currentEdit;
      page.dataset.tab = tab;
      root.append(page);
      page.inert = false;
      page.scrollTop = page.savedScroll || 0;
      if (!cache.has(tab)) {
        cache.set(tab, page);
        builders[tab](page, run, media);
      }
      media();
      if (!reduced.matches)
        page.animate(
          [
            { opacity: 0.25, transform: "translateY(4px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 185 },
        );
      return true;
    };
  };
})();
