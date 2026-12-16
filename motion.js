// The store sandbox and the render master use the same timed motion studies.
(function (scope) {
  const chapters = [
    [
      "align",
      "Quick Tools",
      "Snap into place.",
      "Align layers and set the anchor in one tap.",
      "quick",
      103,
      236,
    ],
    [
      "split",
      "Quick Split",
      "Jump to the cut.",
      "Split a layer at the playhead. Sequence the cuts.",
      "quick",
      104,
      419,
    ],
    [
      "adj",
      "Adjustment layer",
      "One look. Every layer.",
      "Add an adjustment above the entire stack.",
      "quick",
      79,
      566,
    ],
    [
      "layers",
      "Layer creation",
      "Build a scene.",
      "Create text, cameras, nulls and solids.",
      "quick",
      324,
      566,
    ],
    ["graph", "Graph Editor", "Shape the speed.", "Ease into a move with custom curves.", "quick", 33, 55],
    [
      "caption",
      "SRT Pro",
      "Give every word a beat.",
      "Set up Auto, style the words and edit a sample transcript.",
      "srt",
      330,
      190,
    ],
    [
      "text",
      "Text animation",
      "Make type move.",
      "Animate a headline with a text preset.",
      "text",
      206,
      185,
    ],
    [
      "glass",
      "Liquid Glass",
      "Catch the light.",
      "Explore ten shapes, size controls, Value Counter and 3D Extruder.",
      "text",
      206,
      231,
    ],
    [
      "beats",
      "Beat markers",
      "Find the downbeat.",
      "Place markers on the strong beats of a track.",
      "text",
      206,
      279,
    ],
    [
      "silence",
      "Silence Detect",
      "Cut the quiet.",
      "Detect gaps and tighten the dialogue.",
      "text",
      206,
      329,
    ],
    [
      "audio",
      "Audio Cleaner",
      "Clear the noise.",
      "Reduce background noise around the voice.",
      "text",
      206,
      376,
    ],
    ["mp3", "MP4 to MP3", "Just the audio.", "Extract a soundtrack from a video.", "text", 206, 427],
    [
      "carousel",
      "Carousel Pro",
      "Put shots in orbit.",
      "Watch all ten layouts, from Cylinder to Along Path.",
      "carousel",
      198,
      173,
    ],
    [
      "overlay",
      "Overlays",
      "Light up a cut.",
      "Scroll through video overlays, animated icons and still images.",
      "overlays",
      64,
      184,
    ],
    [
      "sfx",
      "Sound effects",
      "Hear the transition.",
      "Choose a sound and time it to a cut.",
      "overlays",
      143,
      182,
    ],
    [
      "save",
      "Comp Saver",
      "Keep the good takes.",
      "Store compositions and reuse effects.",
      "beat",
      201,
      320,
    ],
    [
      "project",
      "AE Projects",
      "Keep projects together.",
      "Add an AEP or an entire folder to your library.",
      "beat",
      199,
      269,
    ],
    [
      "gradient",
      "Gradient tools",
      "Colour in motion.",
      "Select a palette and build a custom gradient.",
      "color",
      115,
      206,
    ],
    [
      "download",
      "Downloader",
      "Bring media in.",
      "Import media you own from a supported link.",
      "quick",
      59,
      57,
    ],
    [
      "remove",
      "BG Remover",
      "Isolate the subject.",
      "Remove the background from a still photo.",
      "quick",
      70,
      55,
    ],
    [
      "enhance",
      "Quality Enhancer",
      "Bring out detail.",
      "Enhance photos and footage with sharper edges.",
      "quick",
      80,
      55,
    ],
  ];
  const red = "#ff3047",
    white = "#fafafa",
    muted = "#a1a1ac",
    tau = Math.PI * 2;
  const clamp = (x) => Math.min(1, Math.max(0, x)),
    ease = (x) => 1 - (1 - clamp(x)) ** 3;
  function paint(c, type, progress, options = {}) {
    if (scope.PanelMotion?.types.includes(type)) return scope.PanelMotion.draw(c, type, progress, options);
    const w = 720,
      h = 405,
      t = progress,
      p = ease((t - 0.16) * 2.25);
    c.save();
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    function box(x, y, a, b, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(x, y, a, b, r);
      c.fill();
    }
    function text(s, x, y, size, colour = white, weight = 760, align = "center") {
      c.fillStyle = colour;
      c.textAlign = align;
      c.textBaseline = "middle";
      c.font = weight + " " + size + "px Arial";
      c.fillText(s, x, y);
    }
    function line(x, y, X, Y, col, width = 2) {
      c.strokeStyle = col;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(X, Y);
      c.stroke();
    }
    function ball(x, y, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      c.fill();
    }
    function grad(a, b) {
      const g = c.createLinearGradient(30, 30, 650, 368);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      return g;
    }
    function ribbons() {
      for (let i = 0; i < 35; i++) {
        let f = i / 35;
        c.strokeStyle = "rgba(255,30,54," + (0.1 + f * 0.75) + ")";
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(-10, 380 * f + 55);
        c.bezierCurveTo(
          170,
          650 - 500 * f,
          340 + 70 * Math.sin(t * tau),
          -270 + 702 * f,
          750,
          338 - 370 * f,
        );
        c.stroke();
      }
    }
    function wave(x, y, l, amp, noise, colour) {
      for (let i = 0; i < l; i += 4) {
        const a =
          amp *
          (0.12 +
            Math.abs(Math.sin(i * 0.066) * Math.cos(i * 0.027) * Math.cos(i * 31.342)) +
            noise * Math.abs(Math.sin(i * 5.962)));
        line(x + i, y - a, x + i, y + a, colour, 2.5);
      }
    }
    const palettes = [
      ["#fe2a45", "#390715"],
      ["#6350ff", "#fe426c"],
      ["#02c497", "#075dd5"],
      ["#fa4078", "#fec45a"],
    ];
    const colors = options.swatches || palettes[options.palette || 0];
    box(0, 0, w, h, 0, "#0b0b11");
    if (type === "graph" || type === "align" || type === "layers" || type === "split") {
      for (let x = 0; x < 720; x += 36) line(x, 0, x, 405, "#ffffff0d", 1);
      for (let y = 0; y < 405; y += 36) line(0, y, 720, y, "#ffffff0d", 1);
    }
    if (type === "utility") {
      const id = options.id;
      if (
        [
          "btnFrameAlignLeft",
          "btnFrameAlignRight",
          "btnSequence",
          "btnFrameStackBackward",
          "btnFrameStackForward",
          "btnKeys",
        ].includes(id)
      ) {
        const delta = id === "btnFrameAlignLeft" ? -1 : id === "btnFrameAlignRight" ? 1 : 0;
        const stack = id === "btnFrameStackBackward" ? 1 : id === "btnFrameStackForward" ? -1 : 0;
        for (let j = 0; j < 3; j++) {
          const shift = j === 1 ? stack : j === 1 + stack ? -stack : 0;
          const y = 92 + (j + shift * p) * 83;
          const sequence = id === "btnSequence";
          const x = sequence ? 57 + (2 - j) * 201 * p : 155 + delta * p * 100;
          box(24, y, 672, 68, 8, "#17171e");
          box(x, y + 6, sequence ? 201 : 340, 56, sequence ? 1 : 6, [red, "#6c5bff", "#04787f"][j]);
          text("0" + (j + 1), x + 36, y + 34, 23);
          if (id === "btnKeys")
            for (let k = 0; k <= 4 * p; k++) {
              c.save();
              c.translate(x + 88 + k * 54, y + 34);
              c.rotate(Math.PI / 4);
              box(-8, -8, 16, 16, 1, white);
              c.restore();
            }
        }
        line(155 + 360 * t, 57, 155 + 360 * t, 364, white, 2);
      } else if (id === "btnBounce") {
        const y = 273 - 183 * Math.abs(Math.cos(t * 15)) * Math.max(0, 1 - t * 1.15);
        line(140, 323, 580, 323, "#fff6");
        ball(360, y, 48, red);
      } else if (id === "btnCamera" || id === "btnQuickPasteImage") {
        c.save();
        c.translate(360, 202);
        const scale = id === "btnCamera" ? 0.5 + p * 1.2 : 0.25 + 0.55 * p;
        c.scale(scale, scale);
        box(-330, -176, 660, 352, 10, grad("#fd1447", "#290718"));
        text("400X", 0, 0, 157);
        c.restore();
      } else if (id === "btnMaskLayerSplitter") {
        for (let i = 0; i < 2; i++) {
          c.save();
          c.translate(360 + (i ? 1 : -1) * 100 * p, 202);
          c.beginPath();
          c.arc(0, 0, 146, i * Math.PI + Math.PI / 2, i * Math.PI + Math.PI * 1.5);
          c.fillStyle = i ? red : white;
          c.fill();
          c.restore();
        }
      } else if (id === "btnAePurge") {
        text("CACHE", 360, 110, 25);
        text(Math.round(512 * (1 - p)) + " MB", 360, 199, 96);
        box(88, 301, 542, 12, 6, "#222228");
        box(88, 301, 542 * (1 - p), 12, 6, red);
      } else if (id === "btnDuplicator") {
        for (let i = 4; i >= 0; i--) {
          box(271 + (i - 2) * 115 * p, 92, 178, 222, 15, grad(...palettes[i % 4]));
          text(String(i + 1), 360 + (i - 2) * 115 * p, 204, 70);
        }
      } else if (id === "btnSmartNull") {
        const x = 190 + 340 * p;
        for (let j = -1; j <= 1; j++) {
          line(x, 95, x + j * 130, 278, white);
          ball(x + j * 130, 278, 47, red);
        }
        box(x - 47, 50, 94, 70, 12, white);
        text("NULL", x, 85, 18, "#0f0f12");
      } else {
        const f = id === "btnPreComp" ? 1 - p : p;
        for (let j = 0; j < 3; j++) {
          const x = 360 + (j - 1) * 207 * f;
          box(x - 98, 103, 196, 190, 10, grad(...palettes[j]));
          text(
            id === "btnOrganize"
              ? ["Footage", "Audio", "Comps"][j]
              : f < 0.04
                ? "Precomp"
                : "Layer " + (j + 1),
            x,
            200,
            30,
          );
        }
      }
    } else if (type === "graph" && options.curve) {
      const points = options.curve.match(/[-.\d]+/g).map(Number);
      c.beginPath();
      let marker;
      for (let i = 0; i < points.length; i += 2) {
        const xy = [86 + (points[i] - 18) * 2.25, 50 + (points[i + 1] - 18) * 1.22];
        c.lineTo(...xy);
        if (i <= points.length * t) marker = xy;
      }
      c.strokeStyle = red;
      c.lineWidth = 4;
      c.stroke();
      ball(...marker, 8, white);
    } else if (type === "graph") {
      const a = options.ease ?? 0.9,
        v = clamp((t - 0.13) * 1.4);
      const point = (r) => [
        92 + 536 * (3 * (1 - r) ** 2 * r * a + 3 * (1 - r) * r * r * (1 - a) + r ** 3),
        325 - 239 * (3 * r * r - 2 * r ** 3),
      ];
      line(92, 325, 92 + a * 536, 325, red);
      line(628, 86, 628 - a * 536, 86, red);
      c.strokeStyle = red;
      c.lineWidth = 5;
      c.beginPath();
      for (let j = 0; j <= 120; j++) c.lineTo(...point(j / 120));
      c.stroke();
      for (const xy of [
        [92, 325],
        [628, 86],
        [92 + a * 536, 325],
        [628 - a * 536, 86],
      ])
        ball(...xy, 7, white);
      c.shadowColor = red;
      c.shadowBlur = 25;
      ball(...point(v), 13, white);
    } else if (type === "caption" || type === "text" || type === "intro") {
      ribbons();
      box(0, 0, 720, 405, 0, "#0008");
      if (type === "caption") {
        const words = (options.words || "Make every frame count").trim().split(/\s+/).slice(0, 6);
        const n = Math.min(words.length - 1, Math.floor(t * words.length));
        text(
          words[n].slice(0, 12),
          360,
          181,
          Math.min(105, 830 / words[n].length) * (1 + 0.08 * Math.sin(t * words.length * tau)),
          white,
          900,
        );
        text(words.join(" ").slice(0, 43), 360, 289, 26, "#ff798a", 600);
      } else {
        const word = (options.words?.trim() || "MOTION").toUpperCase().slice(0, 9);
        const letters = Array.from(word);
        // Keep proportional advances and pair kerning while each glyph rises.
        // A fixed grid left a full-width slot on either side of the narrow I.
        const font = (size) => "900 " + size + "px Inter, Arial, sans-serif";
        c.font = font(128);
        const size = Math.min(128, (128 * 624) / c.measureText(word).width);
        c.font = font(size);
        c.textAlign = "left";
        c.textBaseline = "alphabetic";
        const tracking = -size * 0.035;
        const metrics = c.measureText(word);
        const width = metrics.width + (letters.length - 1) * tracking;
        const baseline = (405 + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
        for (let i = 0; i < letters.length; i++) {
          const f = type === "intro" ? 1 : ease((t * 1.8 - i * 0.086) * 2.2);
          const advance = metrics.width - c.measureText(letters.slice(i).join("")).width;
          c.globalAlpha = f;
          c.fillStyle = i === letters.length - 1 ? red : white;
          c.fillText(letters[i], (720 - width) / 2 + advance + i * tracking, baseline + (1 - f) * 140);
        }
      }
    } else if (type === "split" || type === "silence") {
      const gap = type === "split" ? 154 * Math.sin(Math.PI * p) : 154 * (1 - p);
      for (let j = 0; j < 2; j++) {
        let x = 136 - gap / 2 + j * (225 + gap);
        box(x, 108, 221, 150, 12, grad("#fb4c61", "#8a1532"));
        text("0" + (j + 1), x + 109, 180, 63);
        wave(x, 304, 218, 25, 0.1, white);
      }
      line(360, 78, 360, 355, white);
      if (gap > 70) text(type === "split" ? "SPLIT" : "SILENCE", 360, 57, 16, muted);
    } else if (["audio", "beats", "mp3", "sfx"].includes(type)) {
      const col = type === "audio" ? white : red;
      if (type === "mp3") text(t < 0.42 ? "MP4" : "MP3", 360, 108, 83, white, 900);
      const y = type === "mp3" ? 265 : 208;
      wave(56, y, 610, 70, type === "audio" ? 1 - p : 0.05, col);
      if (type === "beats" || type === "sfx") {
        const markers = { Clean: 4, Balanced: 6, Detailed: 9, "Max Beats": 12 }[options.detail] || 6;
        const tint =
          { Green: "#42e59c", Yellow: "#ffe55a", Pink: "#ff6ede", Aqua: "#32eeff" }[options.color] || red;
        for (let i = 0; i < markers * t; i++) {
          let x = 56 + (i * 610) / markers;
          line(x, 74, x, 335, white, 1.3);
          box(x - 6, 70, 12, 12, 3, tint);
        }
      }
      line(56 + t * 610, y - 112, 56 + t * 610, y + 112, white, 3);
      if (type === "audio") text(t < 0.4 ? "ORIGINAL" : "CLEANED", 360, 345, 18, red);
    } else if (type === "carousel" || type === "layers" || type === "adj" || type === "save") {
      const list = [];
      for (let j = 0; j < 5; j++) {
        const a = (j / 5 + t * (options.direction || 1)) * tau,
          z = Math.cos(a),
          s = type === "carousel" ? 0.72 + 0.32 * z : 0.88;
        const x = type === "carousel" ? 360 + Math.sin(a) * 206 : 360 + (j - 2) * 57 * p;
        const y = type === "carousel" ? 200 + 36 * z : 202 + (j - 2) * 34 * p;
        list.push({ x, y, s, j, z: type === "carousel" ? z : j });
      }
      list
        .sort((a, b) => a.z - b.z)
        .forEach(({ x, y, s, j }) => {
          c.save();
          c.translate(x, y);
          c.scale(s, s);
          c.rotate((j - 2) * 0.07);
          c.shadowColor = "#0007";
          c.shadowBlur = 22;
          box(
            -136,
            -92,
            272,
            184,
            15,
            type === "adj"
              ? grad("#ff" + Math.round(155 - 111 * p).toString(16) + "61", "#44091d")
              : grad(...palettes[j % 4]),
          );
          c.shadowBlur = 0;
          text(["01", "02", "03", "04", "05"][j], 0, 0, 93);
          c.restore();
        });
      if (type !== "carousel") {
        box(195, 306, 330, 52, 26, "#181820");
        text(
          options.label ||
            (type === "save"
              ? p > 0.95
                ? "✓   Composition saved"
                : "Saving…"
              : type === "adj"
                ? "Adjustment Layer 1"
                : "Text   /   Camera   /   Null"),
          360,
          333,
          19,
        );
      }
    } else if (type === "solid") {
      box(0, 0, 720, 405, 0, options.color);
    } else if (type === "gradient") {
      if (options.swatches) {
        const g = c.createLinearGradient(0, 0, 0, 405);
        colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
        box(0, 0, 720, 405, 0, g);
        c.restore();
        return;
      }
      const g = c.createLinearGradient(0, 35, 720, 380);
      g.addColorStop(0, colors[0]);
      g.addColorStop(0.52 + 0.4 * Math.sin(t * tau), colors[1]);
      g.addColorStop(1, "#090718");
      box(0, 0, 720, 405, 0, g);
      for (let i = 0; i < 6; i++)
        ball(176 + 74 * i, 202, 28, "rgba(255,255,255," + (0.15 + i * 0.15) + ")");
    } else if (type === "project" || type === "download") {
      box(282, 50, 156, 178, 18, "#272331");
      text(type === "project" ? "AEP" : "MOV", 360, 137, 47);
      box(115, 288, 490, 7, 4, "#38383e");
      box(115, 288, 490 * p, 7, 4, red);
      text(
        type === "project"
          ? t < 0.55
            ? "Source project"
            : "Compatible copy"
          : "Media  /  " + Math.round(p * 100) + "%",
        360,
        340,
        21,
      );
    } else if (type === "remove" || type === "enhance") {
      if (type === "remove") {
        for (let i = 0; i < 30; i++)
          for (let j = 0; j < 17; j++) box(24 * i, 24 * j, 24, 24, 0, (i + j) % 2 ? "#252529" : "#333336");
        box(720 * p, 0, 720, 405, 0, "#902444");
      } else ribbons();
      let g = c.createRadialGradient(328, 141, 3, 370, 204, 146);
      g.addColorStop(0, "#ffe9ef");
      g.addColorStop(0.32, "#ff4663");
      g.addColorStop(0.8, "#910421");
      g.addColorStop(1, "#39051a");
      ball(360, 201, 135, g);
      text("400X", 360, 203, 73);
      if (type === "enhance") {
        c.save();
        c.beginPath();
        c.rect(p * 720, 0, 720, 405);
        c.clip();
        box(0, 0, 720, 405, 0, "#9999a66b");
        c.restore();
      }
      line(p * 720, 0, p * 720, 405, white);
    } else {
      if (type !== "align") ribbons();
      const x = 360 + (options.x || 0) * p,
        y = 202 + (options.y || 0) * p;
      const value = options.words || "400X";
      text(value, x, y, (options.scale || 1) * Math.min(124, 850 / value.length), white, 900);
      if (type === "align") {
        line(x, 0, x, 405, red, 1);
        line(0, y, 720, y, red, 1);
        const a = options.anchor || "MC";
        ball(x + { L: -221, C: 0, R: 221 }[a[1]], y + { T: -67, M: 0, B: 67 }[a[0]], 11, red);
        c.strokeStyle = "#ff8292";
        c.lineWidth = 1.6;
        c.strokeRect(x - 221, y - 67, 442, 134);
      }
      if (type === "glass") {
        const xx = 82 + 238 * p;
        box(xx, 64, 287, 268, 48, grad("#ffffff77", "#ffffff0d"));
        c.strokeStyle = "#ffffffaa";
        c.lineWidth = 3;
        c.stroke();
        box(xx + 20, 77, 170, 4, 2, "#fff9");
        text("GLASS", xx + 146, 286, 23);
      }
      if (type === "overlay") {
        const g = c.createRadialGradient(1000 * t - 135, 165, 8, 1000 * t - 135, 165, 388);
        g.addColorStop(0, "#fff");
        g.addColorStop(0.3, "#ff043d");
        g.addColorStop(1, "#fe0b2d00");
        box(0, 0, 720, 405, 0, g);
      }
    }
    c.restore();
  }
  // Seconds on the film timeline, keyed by the tool rather than the tab order.
  const starts = {
    align: 5,
    split: 10,
    adj: 13,
    layers: 16,
    graph: 19,
    caption: 25,
    text: 52,
    glass: 61,
    carousel: 82,
    beats: 96,
    silence: 101,
    audio: 105,
    mp3: 109,
    overlay: 112,
    sfx: 156,
    save: 181,
    project: 185,
    gradient: 189,
    download: 196,
    remove: 204,
    enhance: 209,
  };
  chapters.sort(([a], [b]) => starts[a] - starts[b]);
  scope.VeloMotion = { paint, chapters, starts, outro: 213, duration: 218 };
})(globalThis);
