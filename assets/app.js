(() => {
  const DATA = window.BGP_DATA;
  const ALL_SCOPE = "all";
  const PAGE_SIZE = 100;

  // Mesmas cores das páginas dos ASes (rov/code/html/styles.css).
  const COLORS = {
    "drop-invalid": "rgb(107, 209, 107)",
    "ignore-roa": "rgb(252, 192, 80)",
    "prefer-valid": "rgb(240, 240, 88)",
    "prefer-ignore": "rgb(246, 216, 84)",
    "prefer-peer": "rgb(84, 51, 145)",
    "prefer-peer/prefer-valid": "rgb(84, 51, 145)",
    "unknown-protected": "rgb(158, 201, 183)",
    "unknown": "rgb(238, 236, 236)",
  };
  const FALLBACK_COLOR = "#94a3b8";
  const color = (label) => COLORS[label] || FALLBACK_COLOR;
  // Cor de preenchimento (CSS background); prefer-ignore é metade prefer-valid, metade ignore-roa.
  const fill = (label) =>
    label === "prefer-ignore" ? `linear-gradient(to right, ${COLORS["prefer-valid"]} 50%, ${COLORS["ignore-roa"]} 50%)` : color(label);

  const $ = (selector) => document.querySelector(selector);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => n.toLocaleString("pt-BR");
  const pct = (n, total) => (total ? (100 * n) / total : 0);
  const pctText = (n, total) => pct(n, total).toFixed(1).replace(".", ",") + "%";
  const scopeName = (scope) => (scope === ALL_SCOPE ? "Todos" : scope);

  const datasetNames = Object.keys(DATA.datasets);
  const state = { dataset: datasetNames[0], scope: ALL_SCOPE, query: "", status: "all", label: "", limit: PAGE_SIZE, open: new Set() };

  const scopeOf = (dataset, scope) => DATA.datasets[dataset].scopes[scope];
  const current = () => scopeOf(state.dataset, state.scope);

  // Colunas do escopo "all" já vêm como "experimento/cidade".
  const rawDir = (column) => `raw/${state.dataset}/${state.scope === ALL_SCOPE ? column : `${state.scope}/${column}`}/`;
  const asnPage = (column, asn) => `${rawDir(column)}${asn}.html`;

  // Ponto aberto ao clicar no ASN: o que mostra o primeiro conflito, ou o primeiro disponível.
  function primaryPoint(cells, conflicts, pageUrl) {
    const wanted = conflicts.length ? DATA.labels.indexOf(conflicts[0][0]) : -1;
    const conflicting = cells.findIndex((idx, i) => idx === wanted && pageUrl(i));
    return conflicting >= 0 ? conflicting : cells.findIndex((_, i) => pageUrl(i));
  }

  const dotLabel = (label) => `<span class="dot" style="background:${fill(label)}"></span>`;
  const labelChip = (label) => `<span class="chip">${dotLabel(label)}${esc(label)}</span>`;

  function renderControls() {
    $("#datasets").innerHTML = datasetNames
      .map((d) => `<button type="button" role="tab" data-dataset="${esc(d)}" aria-selected="${d === state.dataset}">${esc(d)}</button>`)
      .join("");
    const scopes = Object.keys(DATA.datasets[state.dataset].scopes);
    $("#scopes").innerHTML = scopes
      .map((s) => `<button type="button" role="tab" data-scope="${esc(s)}" aria-selected="${s === state.scope}">${esc(scopeName(s))}</button>`)
      .join("");
  }

  function renderKpis(scope) {
    const s = scope.summary;
    const cards = [
      ["ASNs analisados", fmt(s.total), "", `${scope.columns.length} pontos de observação`],
      ["Consistentes", fmt(s.n_ok), "ok", pctText(s.n_ok, s.total)],
      ["Inconsistentes", fmt(s.n_bad), "bad", pctText(s.n_bad, s.total)],
      ["Tipos de conflito", fmt(s.pairs.length), "", "pares distintos"],
    ];
    $("#kpis").innerHTML = cards
      .map(([label, value, tone, sub]) => `<div class="kpi ${tone}"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`)
      .join("");
  }

  function renderDonut(items) {
    const total = items.reduce((sum, [, n]) => sum + n, 0);
    if (!total) {
      $("#final").innerHTML = '<p class="empty">Sem ASNs consistentes.</p>';
      return;
    }
    let offset = 0;
    const R = 15.9155; // circunferência = 100
    const segments = items
      .map(([label, n]) => {
        const p = pct(n, total);
        const circle = `<circle cx="21" cy="21" r="${R}" fill="none" stroke="${color(label)}" stroke-width="5" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${25 - offset}"/>`;
        offset += p;
        return circle;
      })
      .join("");
    const legend = items
      .map(([label, n]) => `<li>${dotLabel(label)}${esc(label)}<span class="n">${fmt(n)}</span><span class="p">${pctText(n, total)}</span></li>`)
      .join("");
    $("#final").innerHTML = `
      <svg class="donut" viewBox="0 0 42 42" role="img" aria-label="Classificação final">
        <circle cx="21" cy="21" r="${R}" fill="none" stroke="var(--track)" stroke-width="5"/>
        ${segments}
        <text class="big" x="21" y="22.5">${fmt(total)}</text>
        <text class="small" x="21" y="27">ASNs</text>
      </svg>
      <ul class="legend-list">${legend}</ul>`;
  }

  function barList(rows, total) {
    if (!rows.length) return '<p class="empty">Nenhum conflito encontrado.</p>';
    const max = Math.max(...rows.map((r) => r.n));
    return `<div class="bars">${rows
      .map(
        (r) => `<div class="bar-row">
          <div class="bar-head"><span>${r.name}</span><b>${fmt(r.n)}<small>${pctText(r.n, total)}</small></b></div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct(r.n, max)}%;background:${r.color}"></div></div>
        </div>`
      )
      .join("")}</div>`;
  }

  function renderPairs(s) {
    const rows = s.pairs.map(([[a, b], n]) => ({
      name: `<span class="pair-name">${labelChip(a)}<span class="sep">×</span>${labelChip(b)}</span>`,
      n,
      color: `linear-gradient(90deg, ${color(a)}, ${color(b)})`,
    }));
    $("#pairs").innerHTML = barList(rows, s.n_bad);
  }

  function renderLabels(s) {
    const total = s.label_totals.reduce((sum, [, n]) => sum + n, 0);
    const rows = s.label_totals.map(([label, n]) => ({ name: `<span class="pair-name">${labelChip(label)}</span>`, n, color: fill(label) }));
    $("#labels").innerHTML = barList(rows, total);
  }

  function renderCompare() {
    $("#compare").innerHTML = datasetNames
      .map((name) => {
        const scope = scopeOf(name, state.scope) || scopeOf(name, ALL_SCOPE);
        if (!scope) return "";
        const s = scope.summary;
        return `<div class="compare-row">
          <div class="head"><span class="name${name === state.dataset ? " current" : ""}">${esc(name)}</span><b>${pctText(s.n_ok, s.total)} consistentes</b></div>
          <div class="split-bar"><span style="width:${pct(s.n_ok, s.total)}%;background:var(--ok)"></span><span style="width:${pct(s.n_bad, s.total)}%;background:var(--bad)"></span></div>
          <div class="meta"><span>${fmt(s.total)} ASNs</span><span>${fmt(s.n_bad)} inconsistentes</span></div>
        </div>`;
      })
      .join("");
  }

  function filteredRows(scope) {
    const labelIdx = state.label ? DATA.labels.indexOf(state.label) : -1;
    const query = state.query.trim();
    return scope.rows.filter(([asn, conflicts, , cells]) => {
      if (state.status === "ok" && conflicts.length) return false;
      if (state.status === "bad" && !conflicts.length) return false;
      if (labelIdx >= 0 && !cells.includes(labelIdx)) return false;
      return !query || String(asn).includes(query);
    });
  }

  function rowHtml(row, columns) {
    const [asn, conflicts, final, cells, noPage] = row;
    const bad = conflicts.length > 0;
    const summary = bad
      ? `<div class="chips">${conflicts.map(([a, b]) => `<span class="chip">${dotLabel(a)}${esc(a)} × ${dotLabel(b)}${esc(b)}</span>`).join("")}</div>`
      : labelChip(final);
    const pageUrl = (i) => (cells[i] >= 0 && !noPage.includes(i) ? asnPage(columns[i], asn) : null);
    const primary = primaryPoint(cells, conflicts, pageUrl);
    const strip = cells
      .map((idx, i) => {
        const url = pageUrl(i);
        const title = `${esc(columns[i])}: ${idx >= 0 ? esc(DATA.labels[idx]) : "sem classificação"}`;
        const style = idx >= 0 ? ` style="background:${fill(DATA.labels[idx])}"` : "";
        return url ? `<a class="pt" href="${url}" target="_blank" rel="noopener" title="${title}"${style}></a>` : `<i class="pt" title="${title}"${style}></i>`;
      })
      .join("");
    const asnText = primary >= 0
      ? `<a class="asn-link" href="${pageUrl(primary)}" target="_blank" rel="noopener" title="Abrir o resultado em ${esc(columns[primary])}">AS${asn}</a>`
      : `AS${asn}`;
    const open = state.open.has(asn);
    let html = `<tr class="row" data-asn="${asn}" aria-expanded="${open}">
      <td class="asn">${asnText}<a class="ext" href="https://bgp.he.net/AS${asn}" target="_blank" rel="noopener" title="Abrir no bgp.he.net">↗</a></td>
      <td><span class="badge ${bad ? "bad" : "ok"}">${bad ? "Inconsistente" : "Consistente"}</span></td>
      <td>${summary}</td>
      <td class="strip-cell"><div class="strip">${strip}</div></td>
    </tr>`;
    if (open) {
      const missing = cells.filter((idx) => idx < 0).length;
      const items = cells
        .map((idx, i) => {
          if (idx < 0) return "";
          const url = pageUrl(i);
          const inner = `${dotLabel(DATA.labels[idx])}<span class="col">${esc(columns[i])}</span><b>${esc(DATA.labels[idx])}</b>`;
          return url ? `<a class="cell" href="${url}" target="_blank" rel="noopener" title="Abrir o resultado em ${esc(columns[i])}">${inner}</a>` : `<div class="cell">${inner}</div>`;
        })
        .join("");
      html += `<tr class="detail"><td colspan="4"><div class="detail-grid">${items}</div>${missing ? `<p class="detail-note">${missing} ponto(s) de observação sem classificação para este ASN.</p>` : ""}</td></tr>`;
    }
    return html;
  }

  function renderExplorer() {
    const scope = current();
    const rows = filteredRows(scope);
    const shown = rows.slice(0, state.limit);
    $("#count").textContent = `${fmt(rows.length)} de ${fmt(scope.rows.length)} ASNs`;
    $("#rows").innerHTML = shown.length
      ? shown.map((row) => rowHtml(row, scope.columns)).join("")
      : '<tr><td colspan="4" class="empty">Nenhum ASN encontrado.</td></tr>';
    $("#more").hidden = rows.length <= shown.length;
  }

  function renderRaw() {
    const experiments = state.scope === ALL_SCOPE
      ? Object.keys(DATA.datasets[state.dataset].scopes).filter((s) => s !== ALL_SCOPE)
      : [state.scope];
    $("#raw").innerHTML = experiments
      .map((exp) => {
        const scope = scopeOf(state.dataset, exp);
        const tallies = scope.columns.map(() => DATA.labels.map(() => 0));
        scope.rows.forEach((row) => row[3].forEach((idx, i) => { if (idx >= 0) tallies[i][idx] += 1; }));
        const cards = scope.columns
          .map((city, i) => {
            const total = tallies[i].reduce((sum, n) => sum + n, 0);
            const segments = tallies[i]
              .map((n, idx) => (n ? `<span title="${esc(DATA.labels[idx])}: ${fmt(n)}" style="width:${pct(n, total)}%;background:${fill(DATA.labels[idx])}"></span>` : ""))
              .join("");
            return `<a class="raw-card" href="raw/${state.dataset}/${esc(exp)}/${esc(city)}/index.html" target="_blank" rel="noopener">
              <div class="raw-top"><span class="raw-name">${esc(city)}</span><span class="raw-arrow">↗</span></div>
              <div class="raw-count">${fmt(total)} ASNs</div>
              <div class="split-bar thin">${segments}</div>
            </a>`;
          })
          .join("");
        return `<div class="raw-group"><h3>${esc(exp)}<small>${fmt(scope.summary.total)} ASNs · ${scope.columns.length} pontos de observação</small></h3><div class="raw-grid">${cards}</div></div>`;
      })
      .join("");
  }

  function renderAll() {
    const scope = current();
    renderControls();
    renderKpis(scope);
    renderDonut(scope.summary.final_totals);
    renderPairs(scope.summary);
    renderLabels(scope.summary);
    renderCompare();
    renderExplorer();
    renderRaw();
  }

  function resetExplorer() {
    state.limit = PAGE_SIZE;
    state.open.clear();
  }

  function init() {
    $("#generated").textContent = DATA.generated;
    $("#legend").innerHTML = DATA.labels.map((l) => `<span>${dotLabel(l)}${esc(l)}</span>`).join("");
    $("#label").innerHTML = '<option value="">Todas as classificações</option>' + DATA.labels.map((l) => `<option value="${esc(l)}">${esc(l)}</option>`).join("");

    $("#datasets").addEventListener("click", (e) => {
      const button = e.target.closest("[data-dataset]");
      if (!button) return;
      state.dataset = button.dataset.dataset;
      if (!scopeOf(state.dataset, state.scope)) state.scope = ALL_SCOPE;
      resetExplorer();
      renderAll();
    });
    $("#scopes").addEventListener("click", (e) => {
      const button = e.target.closest("[data-scope]");
      if (!button) return;
      state.scope = button.dataset.scope;
      resetExplorer();
      renderAll();
    });
    $("#query").addEventListener("input", (e) => { state.query = e.target.value; state.limit = PAGE_SIZE; renderExplorer(); });
    $("#status").addEventListener("change", (e) => { state.status = e.target.value; state.limit = PAGE_SIZE; renderExplorer(); });
    $("#label").addEventListener("change", (e) => { state.label = e.target.value; state.limit = PAGE_SIZE; renderExplorer(); });
    $("#more").addEventListener("click", () => { state.limit += PAGE_SIZE; renderExplorer(); });
    $("#rows").addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const row = e.target.closest("tr.row");
      if (!row) return;
      const asn = Number(row.dataset.asn);
      state.open.has(asn) ? state.open.delete(asn) : state.open.add(asn);
      renderExplorer();
    });

    const themeButton = $("#theme");
    const syncTheme = () => { themeButton.textContent = document.documentElement.dataset.theme === "light" ? "☾" : "☀"; };
    themeButton.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("theme", next);
      syncTheme();
    });
    syncTheme();

    renderAll();
  }

  init();
})();
