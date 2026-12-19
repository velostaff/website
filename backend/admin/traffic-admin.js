// Dashboard-only controls. Reports use the existing admin session.
window.createTrafficPanel = ({ api, icon, safe }) => {
  const format = new Intl.NumberFormat("en-IN").format;
  const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format;
  const regions = typeof Intl.DisplayNames === "function" && new Intl.DisplayNames("en", { type: "region" });
  const regionName = code => code === "XX" || code === "ZZ" ? "Unknown" : regions?.of?.(code) || code;
  const ranges = { "24h": "24 hours", "7d": "7 days", "30d": "30 days", "12m": "12 months", "5y": "5 years" };
  const palette = ["#ff4966", "#9e89ff", "#52ceac", "#ffb25c", "#64adff", "#ec86d7", "#81818e"];
  const stamp = (label, short = false) => {
    if (label.length === 16) {
      if (short) return label.slice(11);
      const date = new Date(label.slice(0,10) + "T00:00Z");
      return date.toLocaleDateString("en-GB", { day:"numeric", month:"short", timeZone:"UTC" }) + ", " + label.slice(11);
    }
    const monthly = label.length === 7;
    return new Date(label + (monthly ? "-01" : "") + "T00:00Z").toLocaleDateString("en-GB", {
      timeZone: "UTC", day: monthly ? undefined : "numeric", month: "short",
      year: short ? (monthly ? "2-digit" : undefined) : "numeric",
    });
  };
  let current, root, feed, last, controller, liveTimer, dirty, liveRequest = 0, reportRequest = 0;
  let range = "5y", metric = "visits", useSample = false, data;
  const badge = document.createElement("div");
  badge.id = "liveTraffic";
  badge.hidden = true;
  document.getElementById("title").parentElement.after(badge);

  function stop() {
    pause();
    current = root = data = feed = last = null;
    dirty = false;
    reportRequest++;
    badge.hidden = true;
    badge.replaceChildren();
  }
  function start(page) {
    stop();
    if (page !== "Overview" && page !== "Traffic") return;
    current = page;
    badge.hidden = false;
    const inner = `<i></i><b aria-live="polite">—</b><span>Live visitors<small>Last 60 seconds</small></span>`;
    badge.innerHTML = page === "Overview"
      ? `<button data-action="go" data-route="Traffic" title="Open worldwide traffic">${inner}${icon("next")}</button>`
      : `<div>${inner}</div>`;
    badge.dataset.status = "pending";
    poll();
  }
  const pages = {
    store: "Store", contact: "Contact", terms: "Terms", privacy: "Privacy",
    shipping: "Shipping", refund: "Refunds", "not-found": "Page not found",
  };
  const clock = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata",
  });
  function showActivity(result) {
    if (!feed) return;
    feed.querySelector("time").textContent = result ? `Updated ${clock.format(result.updated)} IST` : "Reconnecting…";
    const list = feed.querySelector(".recentList");
    const entries = result?.recent || [];
    if (list.dataset.content === JSON.stringify(entries)) return;
    list.dataset.content = JSON.stringify(entries);
    list.innerHTML = entries.map(({visitor, page, country, time, fresh}) =>
      `<div><b>Visitor ${format(visitor)}</b><span>${safe(pages[page] || "Store")}</span>
        <span>${country === "XX" ? "Unknown region" : safe(regionName(country))}</span>
        <small class="${fresh ? "arrival" : ""}">${fresh ? "New visit" : "Page view"}</small>
        <time>${clock.format(time)}</time></div>`).join("") ||
      `<p>${result ? "No pages opened in the last minute." : "Waiting for live traffic…"}</p>`;
  }

  function pause() {
    clearTimeout(liveTimer);
    liveRequest++;
    controller?.abort();
    controller = null;
  }
  async function poll(immediate = false) {
    if (document.hidden || !current) return;
    const ticket = ++liveRequest;
    const started = performance.now();
    const after = immediate ? null : last?.version;
    let next = 5000;
    const request = new AbortController();
    controller = request;
    const timeout = setTimeout(() => request.abort(), 6000);
    try {
      const result = await api("traffic/live" + (after ? "?after=" + encodeURIComponent(after) + "&updated=" + last.updated : ""),
        undefined, "GET", undefined, request.signal);
      if (ticket !== liveRequest) return;
      const { active } = result;
      badge.querySelector("b").textContent = format(active);
      badge.querySelector("span").firstChild.nodeValue = active === 1 ? "Live visitor" : "Live visitors";
      badge.querySelector("small").textContent = "Last 60s · Updates every 5s";
      badge.dataset.status = "ready";
      showActivity(result);
      // History changes on page opens or a reporting period boundary. Pulses
      // update the live count without rebuilding the charts.
      const changed = last?.version !== result.version;
      const minuteChanged = Math.floor(last?.updated / 60000) !== Math.floor(result.updated / 60000);
      last = result;
      if (root && ((!useSample && changed) || (range === "24h" && minuteChanged) || root.querySelector(".trafficStale"))) {
        if (root.hasAttribute("aria-busy")) dirty = true;
        else refresh(true);
      }
      // Subscribe immediately after the first snapshot. Coalesce bursts so
      // even a constantly busy store stays below the admin polling budget.
      next = !after && result.version ? 0 : changed ? 2500 : 4750;
    } catch {
      if (ticket !== liveRequest) return;
      badge.dataset.status = "offline";
      badge.querySelector("b").textContent = "—";
      badge.querySelector("small").textContent = "Reconnecting…";
      last = null;
      showActivity(null);
    } finally {
      clearTimeout(timeout);
      if (ticket === liveRequest && !document.hidden) {
        controller = null;
        liveTimer = setTimeout(poll, Math.max(0, next - (performance.now() - started)));
      }
    }
  }

  function recorded(point, since) {
    if (!since) return false;
    if ("until" in point) return !point.until || point.until > since;
    return point.label >= since.slice(0, point.label.length);
  }

  function hourlyTable(points, since, peak) {
    const latest = [...points].reverse();
    const split = Math.ceil(latest.length / 2);
    const columns = [latest.slice(0, split), latest.slice(split)];
    return `<article class="hourlyBreakdown">
      <div><h2>Hour by hour</h2>
      <p>Last 24 hours · IST · Newest first. The first and last hours may be partial. A dash means tracking hadn’t started.</p></div>
      <div class="hourColumns">
        ${columns.map((column,i) => `<div role="table" aria-label="${i ? "Earlier" : "Recent"} hours in IST">
          <div role="row" class="hourHead"><span role="columnheader">Time</span><span role="columnheader">Visits</span><span role="columnheader">Views</span></div>
          ${column.map(p => {
            const known = recorded(p, since);
            const start = known && p.label < since ? since : p.label;
            const day = stamp(start).split(",")[0];
            const end = p.until?.slice(11) || "now";
            const width = peak.visits ? 100 * p.visits / peak.visits : 0;
            return `<div role="row" class="hourRow${p === peak && p.visits ? " peakHour" : ""}">
              <span role="rowheader"><small>${day}</small>${start.slice(11)} – ${end}</span>
              <span role="cell"><i aria-hidden="true" style="--share:${width}%"></i>${known ? format(p.visits) : "—"}</span>
              <span role="cell">${known ? format(p.views) : "—"}</span>
            </div>`;
          }).join("")}
        </div>`).join("")}
      </div>
    </article>`;
  }

  function graph(points, since) {
    if (!since) return `<div class="trafficBlank"><strong>Waiting for your first visit</strong><a href="${safe(document.getElementById("site").href)}" target="_blank" rel="noopener">Open the store ↗</a></div>`;
    const start = points.findIndex(point => recorded(point, since));
    if (start < 0) return '<p class="trafficBlank">No data in this period.</p>';
    const max = Math.max(1, ...points.map(p => p[metric]));
    const unit = 10 ** Math.max(0, Math.floor(Math.log10(max / 4)));
    const top = Math.ceil(max / (4 * unit)) * unit * 4;
    const x = i => 100 * i / (points.length - 1);
    const y = p => 100 * (1 - p[metric] / top);
    const visible = points.slice(start);
    const path = visible.map((p, i) => `${i ? "L" : "M"}${x(i + start)},${y(p)}`).join(" ");
    const ticks = points.length === 7 ? 7 : 6;
    return `<div class="plot">
      ${Array.from({ length: 5 }, (_, i) => `<span class="gridLine" style="top:${i*25}%"><small>${compact(top*(4-i)/4)}</small></span>`).join("")}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="visitFill" x2="0" y2="1">
          <stop stop-color="#ff375f" stop-opacity=".32"/><stop offset="1" stop-color="#ff375f" stop-opacity=".015"/>
        </linearGradient></defs>
        <path d="${path} L100,100 L${x(start)},100 Z" fill="url(#visitFill)"/>
        <path d="${path}" fill="none" stroke="#ff4966" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>
      <i class="endDot" style="top:${y(points.at(-1))}%"></i>
      <div class="axis">${Array.from({length:ticks},(_,i)=>{
        const index = Math.round(i*(points.length-1)/(ticks-1));
        return `<small style="left:${x(index)}%">${stamp(points[index].label,true)}</small>`;
      }).join("")}</div>
      <div class="pointCursor" hidden><span></span></div>
      <input type="range" aria-label="Explore traffic by ${range === "24h" ? "hour" : range.endsWith("d") ? "day" : "month"}"
        min="0" max="${points.length-1}" step="1" value="${points.length-1}">
    </div>`;
  }

  function bindGraph() {
    const line = root.querySelector(".pointCursor");
    if (!line) return;
    const slider = root.querySelector(".plot input");
    const { points, since } = data;
    function display(index) {
      const point = points[index];
      const known = recorded(point, since);
      const stats = known ? format(point.visits) + " visits · " + format(point.views) + " views" : "Before tracking began";
      const label = stamp(point.label) + (range === "24h" ? " – " + (point.until?.slice(11) || "now") : "");
      slider.value = index;
      slider.setAttribute("aria-valuetext", label + ", " + stats);
      line.hidden = false;
      line.style.left = (index / (points.length - 1) * 100) + "%";
      line.querySelector("span").innerHTML = `<b>${label}</b>${stats}`;
      line.dataset.side = index * 2 > points.length - 1 ? "left" : "right";
    }
    function hover(e) {
      const rect = slider.getBoundingClientRect();
      display(Math.round(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * (points.length-1)));
    }
    slider.onpointerdown = slider.onpointermove = hover;
    slider.oninput = slider.onfocus = () => display(slider.valueAsNumber);
    slider.onblur = slider.onpointerleave = () => { line.hidden = true; };
    slider.setAttribute("aria-valuetext", stamp(points.at(-1).label) + ", " + format(points.at(-1)[metric]));
  }

  function geography(rows, total) {
    if (!total) return '<p class="trafficBlank">No visits in this period.</p>';
    let offset = 0;
    const slices = rows.slice(0,6).map(({visits},i) => {
      const start = offset;
      offset += visits / total * 100;
      return `${palette[i]} ${start}% ${offset}%`;
    });
    if (rows.length > 6) slices.push(`${palette[6]} ${offset}% 100%`);
    const tracked = rows.filter(r=>!["XX","ZZ"].includes(r.country)).length;
    return `<div class="countryRing" aria-hidden="true" style="background:conic-gradient(${slices.join(",")})">
      <div><b>${tracked || "—"}</b><small>${tracked ? (tracked===1 ? "Country" : "Countries") : "Unknown"}</small></div>
    </div>
    <div class="countryList" tabindex="0" aria-label="Visits and share by country">
      ${rows.map(({ country, visits },i) => {
        const share = visits / total * 100;
        return `<div><i style="background:${palette[Math.min(i,6)]}"></i>
          <span>${safe(regionName(country))}</span><b>${format(visits)}</b>
          <small>${share < .1 ? "&lt;0.1" : Number(share.toFixed(1))}%</small></div>`;
      }).join("")}
    </div>`;
  }

  function render() {
    const { points, countries, since, today, sample, demo } = data;
    const visits = points.reduce((sum, p) => sum + p.visits, 0);
    const views = points.reduce((sum, p) => sum + p.views, 0);
    const hourly = range === "24h";
    const peak = points.reduce((a,b) => a.visits > b.visits ? a : b);
    const daily = range.endsWith("d");
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset : null;
    root.innerHTML = `
      <div class="trafficOptions">
        <div class="periods" role="group" aria-label="Reporting period">
          ${Object.entries(ranges).map(([id,label]) =>
            `<button data-period="${id}" aria-pressed="${id===range}">${label}</button>`).join("")}
        </div>
        ${demo ? `<button class="sampleToggle" data-history="toggle">${sample ? "Sample history · Show local data" : "Local data · Show sample history"}</button>` : ""}
      </div>
      <div class="trafficMetrics">
        ${[["Visits",format(visits)],["Page views",format(views)],["Views per visit",visits ? (views/visits).toFixed(2) : "—"],
          [hourly ? "Busiest hour (IST)" : daily ? "Busiest day" : "Busiest month", visits ? stamp(peak.label) : "—"]].map(([key,value]) =>
          `<div><small>${key}</small><b>${value}</b></div>`).join("")}
      </div>
      <div class="trafficCharts">
        <article>
          <div class="trafficOptions"><h2>${hourly ? "Hourly" : daily ? "Daily" : "Monthly"} traffic</h2>
          <div class="periods" role="group" aria-label="Graph metric">
            <button data-metric="visits" aria-pressed="${metric==="visits"}">Visits</button>
            <button data-metric="views" aria-pressed="${metric==="views"}">Page views</button>
          </div></div>
          <p>${stamp(points[0].label)} – ${stamp(hourly ? data.end : today)} · IST</p>
          ${graph(points,since)}
          <p>${sample ? "Sample history for this preview only." : since ? "Recorded since " + stamp(since) + ". Earlier dates are blank." : "History starts with your first recorded visit."}</p>
        </article>
        <article><h2>Visits by country</h2><p>${demo && !sample ? "Local visits have no country estimate" : "Estimated location · " + ranges[range]}</p>
          ${geography(countries,visits)}
        </article>
      </div>
      ${hourly ? hourlyTable(points, since, peak) : ""}
      <p class="trafficHelp">A new visit starts after 30 minutes of inactivity. Each page load counts as a view.
        The live count refreshes every 5 seconds and counts active browsers once, even with multiple tabs.
        ${demo ? "Live visitors are counted on this local store only." : ""}</p>`;
    bindGraph();
    for (const key of ["period","metric","history"]) {
      if (focused?.[key]) root.querySelector(`[data-${key}="${focused[key]}"]`)?.focus({preventScroll:true});
    }
  }
  async function refresh(background = false) {
    dirty = false;
    const ticket = ++reportRequest;
    if (!background) root.setAttribute("aria-busy","true");
    try {
      const next = await api(`traffic?range=${range}${useSample ? "&sample=1" : ""}`);
      if (ticket !== reportRequest) return;
      root.querySelector(".trafficStale")?.remove();
      if (!background || JSON.stringify(next) !== JSON.stringify(data)) {
        data = next;
        render();
      }
    } catch {
      if (ticket !== reportRequest) return;
      if (!background) {
        data = null;
        root.replaceChildren();
      }
      if (!root.querySelector(".trafficStale"))
        root.insertAdjacentHTML("afterbegin", '<p class="trafficStale">Traffic report unavailable. Use Refresh to retry.</p>');
    } finally {
      if (ticket === reportRequest) {
        root.removeAttribute("aria-busy");
        if (dirty && !document.hidden && !useSample) refresh(true);
      }
    }
  }
  function open(container) {
    root = container;
    feed = document.createElement("details");
    feed.open = true;
    feed.className = "wide trafficFeed";
    feed.innerHTML = '<summary><strong>Recent visits</strong><span>Latest 30 page opens · Last 60s</span><time></time></summary><div class="recentList"></div>';
    root.before(feed);
    showActivity(last);
    root.innerHTML = '<p>Loading traffic…</p>';
    root.onclick = e => {
      const btn = e.target.closest("button");
      if (!btn || root.hasAttribute("aria-busy")) return;
      if (btn.dataset.period) range = btn.dataset.period;
      if (btn.dataset.history) useSample = !useSample;
      if (btn.dataset.metric) {
        metric = btn.dataset.metric;
        render();
      } else refresh();
    };
    refresh();
  }
  document.addEventListener("visibilitychange", () => {
    pause();
    if (!document.hidden && current) poll(true);
  });
  return { start, open, stop };
};
