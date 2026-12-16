// Visual studies shared by the interactive panels and film. All coordinates refer to 720 x 405.
(function (scope) {
  const TAU = Math.PI * 2,
    clamp = (t) => Math.max(0, Math.min(1, t)),
    ease = (t) => 1 - (1 - clamp(t)) ** 3;
  const names = [
    "Cylinder",
    "Fan",
    "Ring",
    "Polaroid",
    "Helix",
    "Slide",
    "Radial",
    "Wave Wall",
    "Snap Stack",
    "Along Path",
  ];
  function draw(c, type, t, o = {}) {
    c.save();
    c.beginPath();
    c.rect(0, 0, 720, 405);
    c.clip();
    const gradient = (x, y, x1, y1, ...colors) => {
      const g = c.createLinearGradient(x, y, x1, y1);
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
      return g;
    };
    const box = (x, y, w, h, r, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fill();
    };
    function text(s, x, y, size, color = "#fff", font = "Arial", weight = 800, width = 670) {
      c.font = weight + " " + size + "px " + font;
      c.fillStyle = color;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(s, x, y, width);
    }
    const red = "#ff2448",
      white = "#fafafa";
    box(0, 0, 720, 405, 0, gradient(50, 0, 670, 390, "#13141c", "#09090b", "#1d0c14"));
    if (type === "glass") {
      const shape = o.shape || "Rectangle";
      const w = clamp((o.width || 500) / 1000) * 425 + 65,
        h = clamp((o.height || 400) / 1000) * 245 + 45;
      const x = 360 - 60 * Math.sin(t * TAU),
        y = 202 - 14 * Math.cos(t * TAU);
      function field() {
        box(0, 0, 720, 405, 0, gradient(120, 0, 530, 405, "#13131a", "#280619", "#080809"));
        for (let i = 0; i < 68; i++) {
          const f = i / 68;
          c.beginPath();
          c.moveTo(-5, 72 + f * 410);
          c.bezierCurveTo(
            193,
            450 - f * 350,
            487,
            43 + Math.sin(TAU * t + f * 2) * 165,
            760,
            340 - 355 * f,
          );
          c.strokeStyle = gradient(0, 0, 720, 0, "#f1226d33", "#ff174a", "#ff2d3a55");
          c.lineWidth = 2;
          c.stroke();
        }
        text("VELO", 360, 213, 161, "#f5f5f6", "Arial", 900);
      }
      function form() {
        c.beginPath();
        if (["Rectangle", "Square", "Liquid Glass AEP"].includes(shape)) {
          const a = shape === "Square" ? h : w;
          c.roundRect(-a / 2, -h / 2, a, h, Math.min(42, h * 0.23));
        } else if (["Circle", "Oval"].includes(shape))
          c.ellipse(0, 0, shape === "Circle" ? h * 0.57 : w / 2, h * 0.57, 0, 0, TAU);
        else if (shape === "Cylinder") {
          c.moveTo(-w * 0.34, -h * 0.45);
          c.bezierCurveTo(-w * 0.34, -h * 0.69, w * 0.34, -h * 0.69, w * 0.34, -h * 0.45);
          c.lineTo(w * 0.34, h * 0.45);
          c.bezierCurveTo(w * 0.34, h * 0.69, -w * 0.34, h * 0.69, -w * 0.34, h * 0.45);
          c.closePath();
        } else {
          const n = { Star: 10, Hexagon: 6, Diamond: 4, Pentagon: 5, Triangle: 3 }[shape] || 6;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU - Math.PI / 2,
              r = shape === "Star" && i % 2 ? 0.5 : 1;
            const radius = shape === "Star" ? Math.min(175, Math.max(127, w * 0.49)) : 0;
            c.lineTo(Math.cos(a) * (radius || w * 0.44) * r, Math.sin(a) * (radius || h * 0.65) * r);
          }
          c.closePath();
        }
      }
      field();
      c.translate(x, y);
      let s = 0.5 + ease(t * 4) * 0.5;
      c.scale(s, s);
      form();
      c.shadowColor = "#0009";
      c.shadowBlur = 22;
      c.shadowOffsetY = 12;
      c.fillStyle = "#100b19";
      c.fill();
      c.shadowBlur = 0;
      c.shadowOffsetY = 0;
      c.save();
      c.clip();
      c.save();
      c.scale(1.16, 1.19);
      c.translate(-x + 12, -y + 5);
      field();
      c.restore();
      box(
        -400,
        -200,
        800,
        400,
        0,
        gradient(-w / 2, -h / 2, w / 2, h / 2, "#ffffff88", "#a3a5c528", "#ffffff18", "#fffbff5c"),
      );
      const shine = (t * 2 - 1) * w;
      box(-410, -210, 820, 420, 0, gradient(shine - 60, 0, shine + 56, 60, "#fff0", "#fff4", "#fff0"));
      form();
      c.lineWidth = 22;
      c.strokeStyle = "#ffffff22";
      c.stroke();
      c.restore();
      form();
      c.lineWidth = 3;
      c.strokeStyle = gradient(-w * 0.4, -h / 2, w * 0.4, h / 2, white, "#fff2", "#fff7", white);
      c.stroke();
    } else if (type === "counter" || type === "depth") {
      if (type === "counter")
        text(
          (o.prefix || "") + Math.round(100 * ease(t * 1.2)) + (o.suffix || ""),
          360,
          207,
          154,
          white,
          "Arial",
          850,
          630,
        );
      else {
        const d = Math.min(95, Math.max(1, (o.depth || 20) * ease(2 * t)));
        c.translate(360, 202);
        c.rotate(-0.18);
        for (let i = d; i > 0; i -= 1.5)
          text(
            "400X",
            -i * 0.73,
            i * 0.75,
            151,
            gradient(0, -120, 80, 120, "#fe507a", "#a3002c", "#3a0010"),
          );
        text("400X", 0, 0, 151, white);
      }
    } else if (type === "orbit") {
      const k = o.template || 0,
        list = [],
        n = [12, 7, 12, 8, 12, 8, 8, 15, 6, 9][k] || 9;
      for (let j = 0; j < n; j++) {
        const a = (j / n + t) * TAU,
          d = j - (n - 1) / 2,
          f = (j / n + t) % 1,
          r = Math.sin(a),
          z = Math.cos(a);
        let x = 0,
          y = 0,
          depth = z,
          tilt = 0,
          ratio = 1,
          sz = 0.8,
          skew = 0;
        switch (k) {
          case 0:
            x = 229 * r;
            y = 47 * z;
            ratio = Math.max(0.14, Math.abs(z));
            skew = -0.22 * r;
            sz = 0.83;
            break;
          case 1:
            tilt = d * 0.23 + 0.15 * Math.sin(t * TAU);
            x = 350 * Math.sin(tilt);
            y = 340 * (1 - Math.cos(tilt)) - 50;
            depth = j / n;
            sz = 0.97;
            break;
          case 2:
            x = 223 * r;
            y = 100 * z;
            sz = 0.73;
            break;
          case 3:
            x = Math.cos(a) * 187;
            y = Math.sin(a) * 77;
            tilt = a + 0.6;
            depth = j / n;
            sz = 1;
            break;
          case 4:
            x = 162 * Math.sin(a * 2);
            y = (j / (n - 1) - 0.5) * 270;
            depth = Math.cos(a * 2);
            sz = 0.62;
            break;
          case 5:
            x = (f - 0.5) * 940;
            depth = Math.cos((f - 0.5) * TAU);
            sz = 1;
            break;
          case 6:
            x = 208 * r;
            y = 110 * z;
            tilt = -a;
            sz = 0.69;
            break;
          case 7:
            x = ((j % 5) - 2) * 107;
            y = (Math.floor(j / 5) - 1) * 110 + 18 * Math.sin(t * TAU + j);
            depth = 0.6 * Math.sin(t * TAU + j);
            sz = 0.64;
            break;
          case 8:
            x = (f - 0.5) * 267;
            y = (0.5 - f) * 152;
            tilt = f * 0.18;
            depth = f;
            sz = 1.04;
            break;
          case 9:
            x = (f - 0.5) * 600;
            y = 80 * Math.sin(f * TAU);
            tilt = 0.48 * Math.cos(f * TAU);
            sz = 0.61;
            break;
        }
        list.push({ j, x, y, depth, tilt, ratio, skew, s: sz * (1 + 0.24 * depth) });
      }
      list
        .sort((a, b) => a.depth - b.depth)
        .forEach(({ j, x, y, depth, tilt, ratio, skew, s }) => {
          c.save();
          c.translate(360 + x, 202 + y);
          c.rotate(tilt);
          c.transform(s * ratio, skew * s, 0, s, 0, 0);
          const tone =
            j % 3 === 0
              ? ["#ffbcc9", "#ff0c34", "#870e2c"]
              : j % 3 === 1
                ? ["#ffe6dd", "#f36878", "#c51226"]
                : ["#ff4455", "#aa001a", "#460008"];
          c.globalAlpha = clamp(0.78 + 0.32 * depth);
          if (k === 3) box(-65, -79, 130, 173, 6, white);
          box(-58, -73, 116, 146, 14, gradient(-58, -75, 50, 72, ...tone));
          c.lineWidth = 1.5;
          c.strokeStyle = "#ffffff77";
          c.stroke();
          text(String(j + 1).padStart(2, "0"), 0, 6, 43, white);
          c.restore();
        });
    } else if (type === "styled") {
      const rows = o.lines || ["Here is your", "auto generated", "caption"];
      const g = gradient(0, 0, 720, 405, "#0c1121", "#241a29", "#090912");
      box(0, 0, 720, 405, 0, g);
      for (let j = 0; j < 24; j++)
        box(j * 34, 365, 1, -Math.abs(Math.sin(j * 0.5 + t * TAU) * 146), 0, "#ffffff13");
      const index = Math.min(rows.length - 1, Math.floor(t * rows.length)),
        f = t * rows.length - index,
        words = rows[index].split(" ");
      let y = o.position === "Top" ? 120 : o.position === "Bottom" ? 280 : 202;
      const styler = o.styler,
        fs = Math.min(styler ? 80 : 110, Math.max(19, +o.size || 60)),
        colors = o.colors || ["#fff", "#d9b45a", "#fff"];
      const entry = o.animation || "Word by Word Fade",
        byWord = entry.includes("Word");
      function reveal(line, i, x, y, fontSize, tint, family, weight) {
        if (!line) return;
        const e = entry === "None" ? 1 : ease((f - (byWord ? i * 0.075 : 0)) * 5);
        c.save();
        c.globalAlpha =
          (entry.includes("Appear") ? Number(e > 0) : e) *
          (entry.includes("Out") ? 1 - ease((f - 0.87) * 8) : 1);
        const delta =
          (1 - e) *
          (entry === "Slide Down" ? -44 : entry.includes("Up") || entry.includes("Slide") ? 48 : 0);
        if (entry === "Blur In") c.filter = "blur(" + (1 - e) * 12 + "px)";
        if (entry === "Linear Wipe") {
          c.beginPath();
          c.rect(0, 0, 720 * e, 405);
          c.clip();
        }
        const scale = entry.includes("Pop") ? 0.68 + 0.32 * e : 1;
        text(line, x, y + delta, fontSize * scale, tint, family, weight, 612);
        c.restore();
      }
      if (styler) {
        const pieces =
          words.length > 2
            ? [words.slice(0, -2).join(" "), words.at(-2), words.at(-1)]
            : words.length === 2
              ? ["", ...words]
              : ["", words[0], ""];
        for (let i = 0; i < 3; i++) {
          reveal(
            pieces[i],
            i,
            360 + (o.offset ? (i - 1) * 51 : 0),
            y + (i - 1) * fs * 0.97,
            fs * [0.58, 1.2, 0.96][i],
            colors[i],
            i === 1 ? "Georgia" : "Arial",
            i === 1 ? 500 : 790,
          );
        }
      } else {
        reveal(
          byWord ? words.slice(0, Math.ceil(f * words.length)).join(" ") : rows[index],
          0,
          360,
          y,
          fs,
          o.color || white,
          "Arial",
          800,
        );
      }
    }
    c.restore();
  }
  scope.PanelMotion = { draw, names, types: ["orbit", "glass", "counter", "depth", "styled"] };
})(globalThis);
