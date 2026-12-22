// Chart and formatting helpers shared by the page's drawings.
window.NW = (() => {
  const loc = d3.formatLocale({ decimal: '.', thousands: ',', grouping: [3], currency: ['₹', ''], minus: '-' });
  const f2 = loc.format(',.2f'), f1 = loc.format(',.1f'), f0 = loc.format(',.0f');
  const fmt = {
    cr: (v) => (v == null ? '—' : f2(v)),
    one: (v) => (v == null ? '—' : f1(v)),
    int: (v) => (v == null ? '—' : f0(v)),
    pct: (v) => (v == null ? '—' : `${f1(v)}%`),
    signed: (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${f1(v)}%`),
    inr: (v) => (v == null ? '—' : `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v)}`),
    inrn: (v) => (v == null ? '' : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v)),
    arrow: (v) => (v == null ? '—' : `${v >= 0 ? '▲' : '▼'} ${v.toFixed(2)}%`),
    month: (ym) => d3.utcFormat('%b %Y')(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1, 1))),
    monthShort: (ym) => d3.utcFormat("%b '%y")(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1, 1))),
  };
  const color = (i) => dash.colors[i % dash.colors.length];

  // Returns true when every source is ready; otherwise puts a placeholder or an error note in el.
  function ready(el, ids) {
    const st = ids.map((id) => dash.data(id).status);
    if (st.every((s) => s === 'ok')) { el.classList.remove('dash-skeleton'); return true; }
    if (st.includes('loading')) { el.replaceChildren(); return false; }
    el.classList.remove('dash-skeleton');
    const p = document.createElement('p');
    p.className = 'nw-failed';
    p.textContent = st.some((s) => s === 'error' || s === 'missing') ? 'This data could not be loaded.' : '—';
    el.replaceChildren(p);
    return false;
  }

  function tip(el) {
    const t = document.createElement('div');
    t.className = 'nw-tip';
    t.hidden = true;
    el.appendChild(t);
    return {
      show(ev, lines) {
        t.replaceChildren(...lines.map((l, i) => { const d = document.createElement('div'); if (i === 0) d.className = 'nw-tip-h'; d.textContent = l; return d; }));
        t.hidden = false;
        const r = el.getBoundingClientRect();
        let x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 14;
        if (x + t.offsetWidth > r.width) x = Math.max(0, ev.clientX - r.left - t.offsetWidth - 14);
        if (y + t.offsetHeight > r.height + 40) y = Math.max(0, ev.clientY - r.top - t.offsetHeight - 10);
        t.style.left = `${x}px`; t.style.top = `${y}px`;
      },
      hide() { t.hidden = true; },
    };
  }

  function widest(svg, labels, cls) {
    const g = svg.append('g').attr('class', cls);
    let w = 0;
    labels.forEach((l) => { const n = g.append('text').text(l); w = Math.max(w, n.node().getComputedTextLength()); });
    g.remove();
    return w;
  }

  // Vertical bars, stacked when there are several series.
  function vbars(el, o) {
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth), H = o.height || 260;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
    const stacks = o.rows.map((r) => { let acc = 0; return o.series.map((s, i) => { const v = +r[s.key] || 0; const seg = { s, i, r, y0: acc, y1: acc + v }; acc += v; return seg; }); });
    const max = d3.max(stacks, (segs) => segs[segs.length - 1].y1) || 1;
    const ys = d3.scaleLinear().domain([0, max]).nice().range([H - 26, o.topLabel ? 24 : 8]);
    const ticks = ys.ticks(4);
    const left = widest(svg, ticks.map(o.yFmt), 'nw-axis') + 10;
    const xs = d3.scaleBand().domain(o.rows.map(o.x)).range([left, W - 4]).padding(o.rows.length > 12 ? 0.18 : 0.3);
    svg.append('g').attr('class', 'nw-axis nw-grid').attr('transform', `translate(${left},0)`)
      .call(d3.axisLeft(ys).tickValues(ticks).tickFormat(o.yFmt).tickSize(-(W - left - 4)))
      .call((g) => g.select('.domain').remove());
    const labelW = widest(svg, o.rows.map((r) => o.xLabel(o.x(r))), 'nw-axis') + 8;
    const every = Math.max(1, Math.ceil(labelW / xs.step()));
    const n = o.rows.length;
    svg.append('g').attr('class', 'nw-axis').attr('transform', `translate(0,${H - 26})`)
      .call(d3.axisBottom(xs).tickSizeOuter(0).tickFormat((d) => o.xLabel(d))
        .tickValues(o.rows.map(o.x).filter((_, i) => (n - 1 - i) % every === 0)));
    const t = tip(el);
    svg.append('g').selectAll('rect').data(stacks.flat()).join('rect')
      .attr('x', (d) => xs(o.x(d.r))).attr('width', xs.bandwidth())
      .attr('y', (d) => ys(d.y1)).attr('height', (d) => Math.max(0, ys(d.y0) - ys(d.y1)))
      .attr('rx', 2).style('fill', (d) => d.s.color)
      .on('pointermove', (ev, d) => t.show(ev, o.tip(d.r)))
      .on('pointerleave', () => t.hide());
    if (o.topLabel) {
      // use the short label when the full one is wider than a bar's slot, and none if even that is
      const room = xs.step() - 4;
      let label = o.topLabel;
      if (widest(svg, o.rows.map(label), 'nw-barlabel') > room) label = o.topLabelShort || (() => '');
      if (widest(svg, o.rows.map(label), 'nw-barlabel') > room) label = () => '';
      svg.append('g').selectAll('text').data(o.rows).join('text').attr('class', 'nw-barlabel')
        .attr('x', (r) => xs(o.x(r)) + xs.bandwidth() / 2)
        .attr('y', (r) => ys(d3.sum(o.series, (s) => +r[s.key] || 0)) - 6)
        .attr('text-anchor', 'middle').text(label);
    }
  }

  // Horizontal bars, stacked when there are several series, with a value label at the end.
  function hbars(el, o) {
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth), row = 30, H = o.rows.length * row + 8;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
    const maxLabel = Math.min(W * 0.42, widest(svg, o.rows.map(o.y), 'nw-axis nw-ylabel') + 10);
    const endW = widest(svg, o.rows.map(o.end), 'nw-barlabel') + 8;
    const total = (r) => d3.sum(o.series, (s) => +r[s.key] || 0);
    const xs = d3.scaleLinear().domain([0, d3.max(o.rows, total) || 1]).range([maxLabel, W - endW]);
    const ys = d3.scaleBand().domain(o.rows.map(o.y)).range([4, H - 4]).padding(0.28);
    const t = tip(el);
    const g = svg.append('g');
    o.rows.forEach((r) => {
      let acc = 0;
      o.series.forEach((s) => {
        const v = +r[s.key] || 0;
        g.append('rect').attr('x', xs(acc)).attr('y', ys(o.y(r))).attr('height', ys.bandwidth())
          .attr('width', Math.max(0, xs(acc + v) - xs(acc))).attr('rx', 2)
          .style('fill', typeof s.color === 'function' ? s.color(r) : s.color)
          .on('pointermove', (ev) => t.show(ev, o.tip(r))).on('pointerleave', () => t.hide());
        acc += v;
      });
      svg.append('text').attr('class', 'nw-axis nw-ylabel').attr('x', maxLabel - 8).attr('y', ys(o.y(r)) + ys.bandwidth() / 2)
        .attr('dy', '0.35em').attr('text-anchor', 'end').text(o.y(r))
        .each(function () { // shorten a label that is too long for its room
          let s = o.y(r);
          while (this.getComputedTextLength() > maxLabel - 8 && s.length > 4) { s = s.slice(0, -2); d3.select(this).text(`${s}…`); }
        });
      svg.append('text').attr('class', 'nw-barlabel').attr('x', xs(total(r)) + 6).attr('y', ys(o.y(r)) + ys.bandwidth() / 2)
        .attr('dy', '0.35em').text(o.end(r));
    });
  }

  // Lines over months. Legend buttons (in the HTML, inside the same card) highlight a line.
  function lines(el, o) {
    el.replaceChildren();
    const W = Math.max(260, el.clientWidth), H = o.height || 260;
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
    const months = [...new Set(o.rows.map((r) => r.month))].sort();
    const ys = d3.scaleLinear().domain([0, d3.max(o.rows, (r) => r[o.value]) || 1]).nice().range([H - 26, 10]);
    const ticks = ys.ticks(4);
    const left = widest(svg, ticks.map(o.yFmt), 'nw-axis') + 10;
    const xs = d3.scalePoint().domain(months).range([left + 6, W - 10]);
    svg.append('g').attr('class', 'nw-axis nw-grid').attr('transform', `translate(${left},0)`)
      .call(d3.axisLeft(ys).tickValues(ticks).tickFormat(o.yFmt).tickSize(-(W - left - 4)))
      .call((g) => g.select('.domain').remove());
    const labelW = widest(svg, months.map(fmt.monthShort), 'nw-axis') + 10;
    const every = Math.max(1, Math.ceil(labelW / (xs.step() || 1)));
    svg.append('g').attr('class', 'nw-axis').attr('transform', `translate(0,${H - 26})`)
      .call(d3.axisBottom(xs).tickSizeOuter(0).tickFormat(fmt.monthShort)
        .tickValues(months.filter((_, i) => (months.length - 1 - i) % every === 0)));
    const line = d3.line().x((r) => xs(r.month)).y((r) => ys(r[o.value]));
    o.series.forEach((name, i) => {
      const pts = o.rows.filter((r) => r[o.key] === name);
      svg.append('path').datum(pts).attr('class', 'nw-line').attr('data-series', name)
        .attr('d', line).style('stroke', color(i));
    });
    const t = tip(el);
    const guide = svg.append('line').attr('class', 'nw-guide').attr('y1', 10).attr('y2', H - 26).style('opacity', 0);
    svg.append('rect').attr('x', left).attr('y', 0).attr('width', W - left).attr('height', H - 26).style('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [mx] = d3.pointer(ev);
        const m = months[Math.max(0, Math.min(months.length - 1, Math.round((mx - xs(months[0])) / (xs.step() || 1))))];
        guide.attr('x1', xs(m)).attr('x2', xs(m)).style('opacity', 1);
        const rows = o.series.map((s) => o.rows.find((r) => r.month === m && r[o.key] === s)).filter(Boolean);
        t.show(ev, [fmt.month(m), ...rows.sort((a, b) => b[o.value] - a[o.value]).map((r) => `${r[o.key]}: ${o.tipFmt(r[o.value])}`)]);
      })
      .on('pointerleave', () => { guide.style('opacity', 0); t.hide(); });
    highlight(el);
  }

  // Thicken the hovered or pressed lines and fade the rest.
  function highlight(chart) {
    const card = chart.closest('.nw-card');
    if (!card) return;
    const btns = [...card.querySelectorAll('.nw-lg')];
    const on = new Set(btns.filter((b) => b.getAttribute('aria-pressed') === 'true' || b.classList.contains('is-hover')).map((b) => b.dataset.series));
    chart.querySelectorAll('.nw-line').forEach((p) => {
      const lit = on.size === 0 || on.has(p.dataset.series);
      if (!p.closest('.nw-yl')) p.style.opacity = lit ? 1 : 0.2;
      p.style.strokeWidth = on.size && lit ? 3 : 2;
    });
    chart.querySelectorAll('.nw-yl').forEach((g) => { // points and labels of the year lines
      g.style.opacity = on.size === 0 || on.has(g.dataset.series) ? 1 : 0.2;
    });
  }

  return { fmt, color, ready, vbars, hbars, lines, highlight };
})();
