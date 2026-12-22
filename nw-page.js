// Drawings, tabs, the Centre filter, legends and printing.
(() => {
  const { fmt, color, ready } = NW;
  const DIV = NWC.DIVISIONS;

  // ---------- single numbers and words ----------
  dash.draw('num', (el) => {
    const d = dash.data(el.dataset.source);
    const row = d.status === 'ok' && Array.isArray(d.data) ? d.data[+(el.dataset.row || 0)] : null;
    if (!row) { el.textContent = '—'; if (d.status !== 'loading') el.classList.remove('dash-skeleton'); return; }
    el.classList.remove('dash-skeleton');
    const v = row[el.dataset.field], f = el.dataset.fmt || 'cr';
    el.textContent = f === 'text' ? String(v) : fmt[f](v);
    if (f === 'signed') {
      const goodWhenUp = el.dataset.good !== 'down';
      el.classList.toggle('is-good', v != null && (goodWhenUp ? v > 0 : v < 0));
      el.classList.toggle('is-bad', v != null && (goodWhenUp ? v < 0 : v > 0));
    }
  });

  // ---------- tables: the <table> names its source and key, each <th> its field and format ----------
  dash.draw('tbl', (body) => {
    const table = body.closest('table');
    const id = table.dataset.source, key = table.dataset.rowKey;
    const cols = [...table.querySelectorAll('thead th')].map((th) => ({ field: th.dataset.field, f: th.dataset.fmt || 'text', good: th.dataset.good }));
    const d = dash.data(id);
    if (d.status !== 'ok') {
      body.replaceChildren();
      if (d.status !== 'loading') {
        const tr = body.insertRow(), td = tr.insertCell();
        td.colSpan = cols.length; td.className = 'nw-failed'; td.textContent = 'This data could not be loaded.';
      }
      return;
    }
    body.classList.remove('dash-skeleton');
    body.replaceChildren();
    d.data.forEach((r) => {
      const tr = body.insertRow();
      tr.dataset.key = r[key];
      if (String(r[key]).startsWith('All') || r[key] === 'Total') tr.className = 'nw-total';
      cols.forEach((c) => {
        const td = tr.insertCell(), v = r[c.field];
        if (c.f === 'text') { td.textContent = v ?? '—'; td.className = 'nw-left'; }
        else if (c.f === 'month') { td.textContent = v ? fmt.month(v) : '—'; td.className = 'nw-left'; }
        else td.textContent = fmt[c.f](v);
        if ((c.f === 'signed' || c.f === 'arrow') && v != null && v !== 0) {
          const up = c.good !== 'down';
          td.classList.add((up ? v > 0 : v < 0) ? 'is-good' : 'is-bad');
        }
      });
    });
  });

  // ---------- Overview: filters, year-wise tables and charts ----------
  const OV_ALL = {
    segments: ['Overall', 'Radiology', 'Lab', 'Genetics'], years: ['2023', '2024', '2025', '2026'],
    fys: ['2023-24', '2024-25', '2025-26', '2026-27'], months: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
  };
  const ovParams = () => {
    const p = dash.params() || {};
    const pick = (k) => (Array.isArray(p[k]) && p[k].length ? p[k].map(String) : OV_ALL[k]);
    return { segments: pick('segments'), years: pick('years'), fys: pick('fys'), months: pick('months'), basis: p.basis === 'forecast' ? 'forecast' : 'actual' };
  };
  const ovMoney = (v) => (v == null ? '' : fmt.inr(v));
  const ovPctF = (v) => (v == null ? '' : `${v.toFixed(2)}%`);
  const ovCompact = (v) => {
    if (v == null) return '';
    const a = Math.abs(v);
    if (a >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
    if (a >= 1e5) return `${(v / 1e5).toFixed(1)} L`;
    return `${Math.round(v / 1e3)} K`;
  };
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const root = document.querySelector('.nw');
  root.addEventListener('change', (e) => {
    const sel = e.target.closest('select.ov-basis');
    if (sel) { dash.setParams({ basis: sel.value }); return; }
    const cb = e.target.closest('.ov-dd input[type="checkbox"]');
    if (!cb) return;
    const k = cb.dataset.p, cur = ovParams()[k];
    let next;
    if (cb.hasAttribute('data-all')) next = OV_ALL[k];
    else {
      next = cb.checked ? cur.concat(cb.dataset.v) : cur.filter((x) => x !== cb.dataset.v);
      next = OV_ALL[k].filter((x) => next.includes(x));
    }
    if (!next.length) next = cur; // keep at least one ticked
    dash.setParams({ [k]: next });
    ovSync();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    root.querySelectorAll('.ov-dd[open]').forEach((d) => { d.open = false; d.querySelector('summary')?.focus(); });
  });
  // one dropdown open at a time; a click elsewhere closes it
  document.querySelectorAll('.ov-dd').forEach((d) => d.addEventListener('toggle', () => {
    if (d.open) document.querySelectorAll('.ov-dd[open]').forEach((o) => { if (o !== d) o.open = false; });
  }));
  document.addEventListener('click', (e) => {
    document.querySelectorAll('.ov-dd[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
  });
  document.querySelectorAll('.ov-reset').forEach((b) => b.addEventListener('click', () => dash.resetParams()));

  function ovSync() {
    const p = ovParams();
    document.querySelectorAll('.ov-dd input[type="checkbox"]').forEach((cb) => {
      const k = cb.dataset.p, sel = p[k] || [];
      if (cb.hasAttribute('data-all')) { cb.checked = sel.length === OV_ALL[k].length; cb.indeterminate = sel.length > 0 && sel.length < OV_ALL[k].length; }
      else cb.checked = sel.includes(cb.dataset.v);
    });
    document.querySelectorAll('select.ov-basis').forEach((s) => { s.value = p.basis; });
  }
  // the words on each closed dropdown: "All years", "2025, 2026" or "5 selected"
  const DD_ALL = { segments: 'All segments', years: 'All years', fys: 'All financial years', months: 'All months' };
  dash.draw('ddsum', (el) => {
    const k = el.dataset.dd, sel = ovParams()[k] || [];
    const names = sel.map((v) => (k === 'months' ? MONTH_NAMES[Number(v) - 1] : v));
    el.textContent = sel.length === OV_ALL[k].length ? DD_ALL[k] : names.length <= 3 ? names.join(', ') : `${names.length} selected`;
  });
  dash.onData(() => {
    const p = ovParams();
    ovSync();
    OV_ALL.years.forEach((y) => root.classList.toggle(`ov-hide-y${y}`, !p.years.includes(y)));
    OV_ALL.fys.forEach((f) => root.classList.toggle(`ov-hide-fy${f}`, !p.fys.includes(f)));
    document.querySelectorAll('.ov-seg[data-seg]').forEach((s) => { s.hidden = !p.segments.includes(s.dataset.seg); });
  });

  // tables
  function ovMessage(el, cols, d) {
    const tr = document.createElement('tr'), td = document.createElement('td');
    td.colSpan = cols; td.className = 'ov-msg';
    td.textContent = d.status === 'loading' ? 'Loading…' : 'These figures did not load.';
    tr.appendChild(td); el.replaceChildren(tr);
  }
  function ovHead(el, cols) {
    const head = el.closest('table').tHead;
    if (!head || head.rows.length) return;
    const tr = document.createElement('tr');
    for (const c of cols) {
      const th = document.createElement('th');
      th.textContent = c.h;
      if (c.y) th.dataset.y = c.y;
      if (c.fy) th.dataset.fy = c.fy;
      th.className = [c.sep && 'ov-sep', c.left && 'ov-l'].filter(Boolean).join(' ');
      tr.appendChild(th);
    }
    head.appendChild(tr);
  }
  function ovFill(el, rows, cols, keyCols) {
    const frag = document.createDocumentFragment();
    for (const r of rows) {
      const tr = document.createElement('tr');
      tr.dataset.key = keyCols.map((k) => encodeURIComponent(r[k])).join(',');
      if (r.Month === 'Total' || r.MonthNo === 'Total') tr.className = 'ov-total';
      for (const c of cols) {
        const td = document.createElement('td'), v = r[c.f], cls = [];
        if (c.y) td.dataset.y = c.y;
        if (c.fy) td.dataset.fy = c.fy;
        if (c.sep) cls.push('ov-sep');
        if (c.kind === 'money') td.textContent = ovMoney(v);
        else if (c.kind === 'pct') { td.textContent = ovPctF(v); if (v != null && v > 0) cls.push('ov-pos'); if (v != null && v < 0) cls.push('ov-neg'); }
        else { td.textContent = v == null ? '' : String(v); if (c.left) cls.push('ov-l'); }
        if (c.status && r[c.status] === 'Forecast') cls.push('ov-fc');
        td.className = cls.join(' ');
        tr.appendChild(td);
      }
      frag.appendChild(tr);
    }
    el.replaceChildren(frag);
  }
  const OV_CAL = [
    { f: 'Month', h: 'Month' }, { f: 'S2023', h: 'Sales 2023', kind: 'money', y: '2023' }, { f: 'S2024', h: 'Sales 2024', kind: 'money', y: '2024' }, { f: 'G2324', h: 'Growth 23-24', kind: 'pct', y: '2024' },
    { f: 'S2025', h: 'Sales 2025', kind: 'money', y: '2025' }, { f: 'G2425', h: 'Growth 24-25', kind: 'pct', y: '2025' },
    { f: 'A2026', h: 'A-Sales 2026', kind: 'money', y: '2026', sep: true, status: 'Status2026' }, { f: 'AG2526', h: 'A-Growth 2025-2026', kind: 'pct', y: '2026' },
    { f: 'F2026', h: 'F-Sales 2026', kind: 'money', y: '2026', sep: true, status: 'Status2026' }, { f: 'FG2526', h: 'F-Growth 2025-2026', kind: 'pct', y: '2026' }];
  const OV_FY = [
    { f: 'F_Quarter', h: 'F_Quarter' }, { f: 'MonthNo', h: 'Month Number', left: true }, { f: 'FY2324', h: 'Sales(F) 2023-24', kind: 'money', fy: '2023-24' }, { f: 'FY2425', h: 'Sales(F) 2024-25', kind: 'money', fy: '2024-25' },
    { f: 'G2425', h: 'Growth(F) 24-25', kind: 'pct', fy: '2024-25' }, { f: 'FY2526', h: 'Sales(F) 2025-26', kind: 'money', fy: '2025-26' }, { f: 'G2526', h: 'Growth(F) 25-26', kind: 'pct', fy: '2025-26' },
    { f: 'FY2627', h: 'Sales(F) 2026-27', kind: 'money', fy: '2026-27', status: 'Status2627' }, { f: 'G2627', h: 'Growth(F) 26-27', kind: 'pct', fy: '2026-27' }];
  dash.draw('ovcal', (el) => {
    const d = dash.data('ov_cal');
    ovHead(el, OV_CAL);
    if (d.status !== 'ok') return ovMessage(el, OV_CAL.length, d);
    ovFill(el, d.data.filter((r) => r.Segment === el.dataset.seg), OV_CAL, ['Segment', 'Month']);
  });
  dash.draw('ovfy', (el) => {
    const d = dash.data('ov_fy');
    ovHead(el, OV_FY);
    if (d.status !== 'ok') return ovMessage(el, OV_FY.length, d);
    ovFill(el, d.data.filter((r) => r.Segment === el.dataset.seg), OV_FY, ['Segment', 'MonthNo']);
  });

  // header sentence and data range
  const ovTotal = () => { const d = dash.data('ov_cal'); return d.status === 'ok' ? d.data.find((r) => r.Segment === 'Overall' && r.Month === 'Total') : null; };
  dash.draw('ytd', (el) => { const r = ovTotal(); el.textContent = r && r.A2026 != null ? ovMoney(r.A2026) : '—'; });
  dash.draw('ytdg', (el) => { const r = ovTotal(); el.textContent = r && r.AG2526 != null ? `${r.AG2526 > 0 ? '+' : ''}${ovPctF(r.AG2526)}` : '—'; });
  const salesSpan = () => {
    const d = dash.data('sales');
    if (d.status !== 'ok' || !d.data.length) return null;
    const ms = d.data.map((r) => r.month).sort();
    const [ly, lm] = ms[ms.length - 1].split('-').map(Number);
    return { from: fmt.month(ms[0]), to: d3.utcFormat('%-d %b %Y')(new Date(Date.UTC(ly, lm, 0))) };
  };
  dash.draw('range', (el) => { const s = salesSpan(); el.textContent = s ? `${s.from} – ${s.to}` : '—'; });
  dash.draw('asof', (el) => { const s = salesSpan(); el.textContent = s ? s.to : '—'; });

  // year-wise chart: one line per year, forecast months dashed with hollow points, every point labelled
  const OV_YEARS = ['2023', '2024', '2025', '2026'];
  const OV_PREV = { 2023: null, 2024: 'S2023', 2025: 'S2024', 2026: 'S2025' };
  const OV_GROW = { 2023: null, 2024: 'G2324', 2025: 'G2425' };
  dash.draw('ovchart', (el) => {
    const d = dash.data('ov_cal');
    if (d.status !== 'ok') {
      const p = document.createElement('p'); p.className = 'ov-note';
      p.textContent = d.status === 'loading' ? 'Loading…' : 'This chart did not load.';
      el.replaceChildren(p); return;
    }
    const prm = ovParams(), seg = el.dataset.seg, segName = el.dataset.label || seg;
    const rows = d.data.filter((r) => r.Segment === seg && r.Month !== 'Total');
    const field = (y) => (y === '2026' ? (prm.basis === 'forecast' ? 'F2026' : 'A2026') : `S${y}`);
    const series = OV_YEARS.filter((y) => prm.years.includes(y)).map((y) => ({
      y, color: `var(--ov-y${y})`,
      pts: rows.map((r) => ({ r, m: r.Month, v: r[field(y)], st: y === '2026' ? r.Status2026 : 'Actual' })).filter((p) => p.v != null),
    }));
    const W = Math.max(280, el.clientWidth || 600), H = 320;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', `${segName} monthly sales by year, ${series.map((s) => s.y).join(', ')}`);
    const vals = series.flatMap((s) => s.pts.map((p) => p.v));
    const lo = vals.length ? d3.min(vals) : 0, hi = vals.length ? d3.max(vals) : 1;
    const pad = (hi - lo) * 0.12 || hi * 0.1 || 1;
    const yS = d3.scaleLinear().domain([Math.max(0, lo - pad), hi + pad * 1.6]).nice();
    const ticks = yS.ticks(5);
    const probe = svg.append('text').attr('class', 'ov-axislabel');
    let tw = 0; ticks.forEach((t) => { probe.text(ovCompact(t)); tw = Math.max(tw, probe.node().getComputedTextLength()); });
    probe.remove();
    const M = { t: 14, r: 12, b: 26, l: Math.ceil(tw) + 10 };
    yS.range([H - M.b, M.t]);
    const xS = d3.scalePoint().domain(rows.map((r) => r.Month)).range([M.l, W - M.r]).padding(0.4);
    svg.append('g').attr('transform', `translate(${M.l},0)`)
      .call(d3.axisLeft(yS).tickValues(ticks).tickFormat(ovCompact).tickSize(-(W - M.l - M.r)))
      .call((g) => g.select('.domain').remove());
    svg.append('g').attr('transform', `translate(0,${H - M.b})`).call(d3.axisBottom(xS).tickSizeOuter(0));
    const line = d3.line().x((p) => xS(p.m)).y((p) => yS(p.v));
    for (const s of series) {
      const solid = s.pts.filter((p) => p.st === 'Actual'), lastSolid = solid[solid.length - 1];
      const dashed = s.pts.filter((p) => p.st !== 'Actual');
      svg.append('path').attr('d', line(solid)).style('fill', 'none').style('stroke', s.color).style('stroke-width', 2.2);
      if (dashed.length) {
        svg.append('path').attr('d', line((lastSolid ? [lastSolid] : []).concat(dashed)))
          .style('fill', 'none').style('stroke', s.color).style('stroke-width', 2).style('stroke-dasharray', '4 3');
      }
      svg.append('g').selectAll('circle').data(s.pts).join('circle')
        .attr('cx', (p) => xS(p.m)).attr('cy', (p) => yS(p.v)).attr('r', 3)
        .style('fill', (p) => (p.st === 'Actual' ? s.color : 'var(--color-panel)')).style('stroke', s.color).style('stroke-width', 1.5);
    }
    // labels: every year on wide charts, only the latest year shown on narrow ones; nudged apart when they collide
    const labels = [];
    for (const s of (W >= 700 ? series : series.slice(-1))) for (const p of s.pts) labels.push({ m: p.m, x: xS(p.m), y: yS(p.v) - 7, v: p.v, color: s.color });
    for (const group of d3.group(labels, (l) => l.m).values()) {
      group.sort((a, b) => a.y - b.y);
      for (let i = 1; i < group.length; i++) if (group[i].y - group[i - 1].y < 10) group[i].y = group[i - 1].y + 10;
    }
    svg.append('g').selectAll('text').data(labels).join('text').attr('class', 'ov-dl')
      .attr('x', (l) => l.x).attr('y', (l) => l.y).attr('text-anchor', 'middle').style('fill', (l) => l.color).text((l) => ovCompact(l.v));
    // tooltip
    const tip = document.createElement('div'); tip.className = 'ov-tip'; tip.hidden = true; el.appendChild(tip);
    const row = (k, v) => { const r = document.createElement('div'); r.className = 'r'; const a = document.createElement('span'); a.textContent = k; const b = document.createElement('span'); b.textContent = v; r.append(a, b); return r; };
    const guide = svg.append('line').style('stroke', 'var(--cds-chart-reference)').attr('y1', M.t).attr('y2', H - M.b).style('opacity', 0);
    const step = xS.step();
    svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', (r) => xS(r.Month) - step / 2).attr('y', M.t).attr('width', step).attr('height', H - M.t - M.b).style('fill', 'transparent')
      .on('mousemove', (event, r) => {
        guide.attr('x1', xS(r.Month)).attr('x2', xS(r.Month)).style('opacity', 1);
        tip.replaceChildren();
        const t = document.createElement('div'); t.className = 't'; t.textContent = `${segName} · ${MONTH_NAMES[Number(r.Month) - 1]} (${r.Month})`; tip.appendChild(t);
        for (const s of series) {
          const f = field(s.y), v = r[f];
          if (v == null) continue;
          const prev = OV_PREV[s.y] ? r[OV_PREV[s.y]] : null;
          const g = s.y === '2026' ? (f === 'F2026' ? r.FG2526 : r.AG2526) : (OV_GROW[s.y] ? r[OV_GROW[s.y]] : null);
          const h = document.createElement('div'); h.className = 't'; h.style.marginTop = '6px'; h.style.color = s.color; h.textContent = `Sales ${s.y}`; tip.appendChild(h);
          tip.append(row('Current-year sales', ovMoney(v)), row('Previous-year sales', prev == null ? '—' : ovMoney(prev)),
            row('Growth', g == null ? '—' : ovPctF(g)), row('Status', s.y === '2026' ? r.Status2026 : 'Actual'));
        }
        tip.hidden = false;
        const [mx, my] = d3.pointer(event, el);
        let left = mx + 14; if (left + tip.offsetWidth > el.clientWidth) left = mx - tip.offsetWidth - 14; if (left < 0) left = 0;
        tip.style.left = `${left}px`; tip.style.top = `${Math.max(0, my - tip.offsetHeight / 2)}px`;
      })
      .on('mouseleave', () => { tip.hidden = true; guide.style('opacity', 0); });
  });

  // ---------- Centres & cases ----------
  dash.draw('chart-month-sales', (el) => {
    if (!ready(el, ['monthly_tot'])) return;
    NW.vbars(el, {
      rows: dash.data('monthly_tot').data, x: (r) => r.month, xLabel: fmt.monthShort,
      series: [{ key: 'sales_cr', color: color(0) }], yFmt: (v) => `₹${v}`,
      tip: (r) => [fmt.month(r.month), `Sales: ₹${fmt.cr(r.sales_cr)} Cr`, `Cases: ${fmt.cr(r.cases_lakh)} lakh`, `Avg per case: ₹${fmt.int(r.avg_ticket)}`],
      aria: 'Bars of total monthly sales in crore over the last 24 months.',
    });
  });

  dash.draw('chart-month-cases', (el) => {
    if (!ready(el, ['monthly_tot'])) return;
    NW.vbars(el, {
      rows: dash.data('monthly_tot').data, x: (r) => r.month, xLabel: fmt.monthShort,
      series: [{ key: 'cases_lakh', color: color(1) }], yFmt: (v) => `${v}`,
      tip: (r) => [fmt.month(r.month), `Cases: ${fmt.cr(r.cases_lakh)} lakh`, `Sales: ₹${fmt.cr(r.sales_cr)} Cr`],
      aria: 'Bars of total monthly cases in lakh over the last 24 months.',
    });
  });

  dash.draw('chart-centre-trend', (el) => {
    if (!ready(el, ['centre_month'])) return;
    NW.lines(el, {
      rows: dash.data('centre_month').data, key: 'centre', value: 'sales_cr',
      series: ['Central Hub', 'North Branch', 'South Branch', 'East Branch', 'West Branch'],
      yFmt: (v) => `₹${v}`, tipFmt: (v) => `₹${fmt.cr(v)} Cr`,
      aria: 'Lines of monthly sales in crore for each of the five centres over the last 24 months.',
    });
  });

  // ---------- Departments ----------
  dash.draw('chart-dept', (el) => {
    if (!ready(el, ['dept_tbl'])) return;
    NW.hbars(el, {
      rows: dash.data('dept_tbl').data, y: (r) => r.department,
      series: [{ key: 'sales_cr', color: (r) => color(DIV.indexOf(r.division)) }],
      end: (r) => `₹${fmt.cr(r.sales_cr)} Cr · ${fmt.signed(r.growth_pct)}`,
      tip: (r) => [r.department, r.division, `Sales: ₹${fmt.cr(r.sales_cr)} Cr`, `Growth: ${fmt.signed(r.growth_pct)}`, `Cases: ${fmt.one(r.cases_k)} thousand`, `Avg per case: ₹${fmt.int(r.avg_ticket)}`],
      aria: 'Horizontal bars of sales in crore over the last 12 months for each department, coloured by division, labelled with growth.',
    });
  });

  // ---------- Outstanding ----------
  dash.draw('chart-aging', (el) => {
    if (!ready(el, ['os_aging'])) return;
    NW.vbars(el, {
      rows: dash.data('os_aging').data, x: (r) => r.age_bucket, xLabel: (v) => v.replace(' days', 'd').replace('Over 365d', '365d+'),
      series: [{ key: 'due_cr', color: color(0) }], yFmt: (v) => `₹${v}`,
      topLabel: (r) => `₹${fmt.cr(r.due_cr)} · ${fmt.pct(r.share_pct)}`,
      topLabelShort: (r) => fmt.pct(r.share_pct),
      tip: (r) => [r.age_bucket, `Due: ₹${fmt.cr(r.due_cr)} Cr`, `Share of all dues: ${fmt.pct(r.share_pct)}`],
      aria: 'Bars of outstanding due in crore by age since the visit month, from 0-30 days to over 365 days.',
    });
  });

  dash.draw('chart-os-type', (el) => {
    if (!ready(el, ['os_type'])) return;
    NW.hbars(el, {
      rows: dash.data('os_type').data, y: (r) => r.client_type,
      series: [{ key: 'upto90_cr', color: color(0) }, { key: 'over90_cr', color: 'var(--cds-chart-status-critical)' }],
      end: (r) => `₹${fmt.cr(r.due_cr)} Cr`,
      tip: (r) => [r.client_type, `Total due: ₹${fmt.cr(r.due_cr)} Cr`, `Up to 90 days: ₹${fmt.cr(r.upto90_cr)} Cr`, `Over 90 days: ₹${fmt.cr(r.over90_cr)} Cr`],
      aria: 'Horizontal stacked bars of outstanding due in crore per client type, split into up to 90 days and over 90 days.',
    });
  });

  // ---------- Settlement ----------
  dash.draw('chart-set-month', (el) => {
    if (!ready(el, ['set_month'])) return;
    NW.vbars(el, {
      rows: dash.data('set_month').data, x: (r) => r.month, xLabel: fmt.monthShort,
      series: [{ key: 'received_cr', color: color(0) }, { key: 'tds_cr', color: color(2) }, { key: 'deduction_cr', color: 'var(--cds-chart-status-critical)' }],
      yFmt: (v) => `₹${v}`,
      tip: (r) => [fmt.month(r.month), `Settled: ₹${fmt.cr(r.claimed_cr)} Cr`, `Received: ₹${fmt.cr(r.received_cr)} Cr`, `TDS: ₹${fmt.cr(r.tds_cr)} Cr`, `Deductions: ₹${fmt.cr(r.deduction_cr)} Cr`],
      aria: 'Stacked bars per month of amount received, TDS and deductions in crore.',
    });
  });

  dash.draw('chart-set-mode', (el) => {
    if (!ready(el, ['set_mode'])) return;
    NW.hbars(el, {
      rows: dash.data('set_mode').data, y: (r) => r.payment_mode,
      series: [{ key: 'received_cr', color: color(0) }],
      end: (r) => `₹${fmt.cr(r.received_cr)} Cr · ${fmt.pct(r.share_pct)}`,
      tip: (r) => [r.payment_mode, `Received: ₹${fmt.cr(r.received_cr)} Cr`, `Share: ${fmt.pct(r.share_pct)}`],
      aria: 'Horizontal bars of amount received in crore per payment mode over the last 12 months.',
    });
  });

  // ---------- Sales · Purchase · Consumption ----------
  dash.draw('chart-spc-trend', (el) => {
    if (!ready(el, ['spc_trend'])) return;
    NW.lines(el, {
      rows: dash.data('spc_trend').data, key: 'series', value: 'pct', series: ['Purchase', 'Consumption'],
      yFmt: (v) => `${v}%`, tipFmt: (v) => fmt.pct(v),
      aria: 'Lines of purchase and consumption as a percentage of sales for each month from April 2025.',
    });
  });

  dash.draw('chart-spc-dept', (el) => {
    if (!ready(el, ['spc_dept'])) return;
    NW.hbars(el, {
      rows: dash.data('spc_dept').data, y: (r) => r.department,
      series: [{ key: 'cons_pct', color: (r) => color(DIV.indexOf(r.division)) }],
      end: (r) => fmt.pct(r.cons_pct),
      tip: (r) => [r.department, r.division, `Consumption: ₹${fmt.inrn(r.cons)}`, `Sales: ₹${fmt.inrn(r.sales)}`, `Consumption % of sales: ${fmt.pct(r.cons_pct)}`],
      aria: 'Horizontal bars of consumption as a percentage of sales over the latest two months for each department that records consumption, coloured by division.',
    });
  });

  // Division rows open to show their departments; any column heading sorts.
  const treeState = new WeakMap();
  function drawTree(body) {
    const table = body.closest('table');
    const st = treeState.get(table) || { closed: new Set(), sort: null, dir: -1 };
    treeState.set(table, st);
    const cols = [...table.querySelectorAll('thead th[data-field]')].map((th) => ({ th, field: th.dataset.field, f: th.dataset.fmt || 'text' }));
    if (!ready(body, [table.dataset.source])) return;
    const rows = dash.data(table.dataset.source).data;
    const by = (a, b) => {
      if (!st.sort) return 0;
      const x = a[st.sort], y = b[st.sort];
      if (x == null || y == null) return (x == null) - (y == null);
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * st.dir;
    };
    const groups = rows.filter((r) => r.level === 0 && r.key !== 'Total').map((g) => ({ g, kids: rows.filter((r) => r.level === 1 && r.division === g.division) }));
    if (st.sort) { groups.sort((a, b) => by(a.g, b.g)); groups.forEach((x) => x.kids.sort(by)); }
    const total = rows.find((r) => r.key === 'Total');
    body.replaceChildren();
    const line = (r, cls) => {
      const tr = body.insertRow();
      tr.dataset.key = r.key; tr.className = cls;
      cols.forEach((c, i) => {
        const td = tr.insertCell();
        if (i === 0) {
          td.className = 'nw-left';
          if (cls === 'nw-tree-div') {
            const open = !st.closed.has(r.key);
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'nw-tree-toggle'; b.textContent = open ? '−' : '+';
            b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.setAttribute('aria-label', `${open ? 'Hide' : 'Show'} ${r.name} departments`);
            b.addEventListener('click', () => { if (open) st.closed.add(r.key); else st.closed.delete(r.key); drawTree(body); });
            td.append(b, ` ${r.name}`);
          } else td.textContent = r.name;
        } else td.textContent = c.f === 'pct' ? (r[c.field] == null ? '' : fmt.pct(r[c.field])) : fmt.inrn(r[c.field]);
      });
    };
    groups.forEach(({ g, kids }) => { line(g, 'nw-tree-div'); if (!st.closed.has(g.key)) kids.forEach((k) => line(k, 'nw-tree-dept')); });
    if (total) line(total, 'nw-total');
    cols.forEach((c) => {
      c.th.setAttribute('aria-sort', st.sort === c.field ? (st.dir < 0 ? 'descending' : 'ascending') : 'none');
      if (!c.th.dataset.bound) {
        c.th.dataset.bound = '1'; c.th.tabIndex = 0; c.th.classList.add('nw-sortable');
        const go = () => { if (st.sort === c.field) st.dir = -st.dir; else { st.sort = c.field; st.dir = c.f === 'text' ? 1 : -1; } drawTree(body); };
        c.th.addEventListener('click', go);
        c.th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      }
    });
  }
  dash.draw('tree', drawTree);

  // ---------- Stocks timeline and expiry ----------
  const STK_COLORS = {
    'Unused 6+ months': '#c2185b', 'Unused 3-5 months': '#d64545', 'Unused 2 months': '#ef7d32', 'Unused 1 month': '#d9a21b', 'Used in the month': '#2e9e6a',
    'Already expired': '#b3261e', '0-30 days': '#d64545', '31-90 days': '#d9a21b', '91-180 days': '#2a9db0', '181-365 days': '#3b6ea8', 'Over 1 year': '#5a9e6f', 'No expiry date': '#9a968d',
  };
  document.querySelectorAll('.nw-sw[data-stk]').forEach((s) => { s.style.background = STK_COLORS[s.dataset.stk]; });

  dash.draw('chart-stk-timeline', (el) => {
    if (!ready(el, ['stk_timeline'])) return;
    NW.vbars(el, {
      rows: dash.data('stk_timeline').data, x: (r) => r.month, xLabel: fmt.monthShort, height: 280,
      series: [['used_l', 'Used in the month'], ['u1_l', 'Unused 1 month'], ['u2_l', 'Unused 2 months'], ['d35_l', 'Unused 3-5 months'], ['d6_l', 'Unused 6+ months']].map(([key, s]) => ({ key, color: STK_COLORS[s] })),
      yFmt: (v) => `₹${v}`,
      topLabel: (r) => `Dead ${fmt.pct(r.dead_pct)}`, topLabelShort: (r) => fmt.pct(r.dead_pct),
      tip: (r) => [fmt.month(r.month), `Closing stock: ₹${fmt.one(r.total_l)} lakh`, `Used in the month: ₹${fmt.one(r.used_l)} lakh`, `Unused 1 month: ₹${fmt.one(r.u1_l)} lakh`, `Unused 2 months: ₹${fmt.one(r.u2_l)} lakh`, `Unused 3-5 months: ₹${fmt.one(r.d35_l)} lakh`, `Unused 6+ months: ₹${fmt.one(r.d6_l)} lakh`, `Dead stock: ${fmt.pct(r.dead_pct)} of closing value`],
      aria: 'Stacked bars of month-end closing stock value in lakh from April 2026, split by how long items had gone unused, labelled with dead stock as a share of closing value.',
    });
  });

  // A list of groups, each a bar that opens to the items in it.
  const bkOpen = new Set();
  const ITEM_COLS = [['item', 'Item', 'text'], ['centre', 'Location', 'text'], ['dept', 'Department', 'text'], ['since', 'Unused since', 'text'], ['months_unused', 'Months unused', 'int'], ['expiry_bucket', 'Expiry', 'text'], ['qty', 'Qty', 'int'], ['value', 'Value (₹)', 'inrn']];
  const MAX_ITEMS = 100;
  function drawBuckets(el) {
    if (!ready(el, [el.dataset.source, 'stk_items'])) return;
    const groups = dash.data(el.dataset.source).data;
    const items = dash.data('stk_items').data.filter((r) => el.dataset.only !== 'dead' || r.months_unused >= 3);
    const max = d3.max(groups, (g) => g.value) || 1;
    el.replaceChildren(...groups.map((g) => {
      const id = `${el.id}|${g.key}`, open = bkOpen.has(id) && g.items > 0;
      const box = document.createElement('div');
      box.className = `nw-bk${open ? ' is-open' : ''}`; box.dataset.key = g.key;
      const head = document.createElement('button');
      head.type = 'button'; head.className = 'nw-bk-head'; head.disabled = !g.items;
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
      const name = document.createElement('span'); name.className = 'nw-bk-name'; name.textContent = g.label;
      const bar = document.createElement('span'); bar.className = 'nw-bk-bar';
      const fill = document.createElement('i'); fill.style.width = `${(g.value / max) * 100}%`; fill.style.background = STK_COLORS[g.key];
      const txt = document.createElement('span');
      txt.textContent = `₹${fmt.inrn(g.value)} (${fmt.pct(g.share_pct)}) · ${fmt.int(g.items)} item${g.items === 1 ? '' : 's'} · qty ${fmt.inrn(g.qty)}`;
      bar.append(fill, txt); head.append(name, bar); box.append(head);
      head.addEventListener('click', () => { if (bkOpen.has(id)) bkOpen.delete(id); else bkOpen.add(id); drawBuckets(el); });
      if (open) {
        const list = items.filter((r) => r[el.dataset.match] === g.key);
        const wrap = document.createElement('div'); wrap.className = 'nw-table-wrap nw-bk-items';
        const t = document.createElement('table'); t.className = 'nw-table nw-table--compact';
        t.dataset.source = 'stk_items'; t.dataset.rowKey = 'key';
        const hr = t.createTHead().insertRow();
        ITEM_COLS.forEach(([f, label, kind]) => { const th = document.createElement('th'); th.dataset.field = f; th.textContent = label; if (kind === 'text') th.className = 'nw-left'; hr.append(th); });
        const tb = t.createTBody();
        list.slice(0, MAX_ITEMS).forEach((r) => {
          const tr = tb.insertRow(); tr.dataset.key = r.key;
          ITEM_COLS.forEach(([f, , kind]) => { const td = tr.insertCell(); td.textContent = kind === 'text' ? r[f] : fmt[kind](r[f]); if (kind === 'text') td.className = 'nw-left'; });
        });
        wrap.append(t);
        if (list.length > MAX_ITEMS) { const p = document.createElement('p'); p.className = 'nw-note'; p.textContent = `Showing the ${MAX_ITEMS} highest-value items of ${fmt.int(list.length)}.`; wrap.append(p); }
        box.append(wrap);
      }
      return box;
    }));
  }
  dash.draw('buckets', drawBuckets);
  document.querySelectorAll('[data-bk-all]').forEach((b) => b.addEventListener('click', () => {
    const el = document.getElementById(b.dataset.bkTarget);
    const groups = dash.data(el.dataset.source).data || [];
    groups.forEach((g) => { const id = `${el.id}|${g.key}`; if (b.dataset.bkAll === 'open' && g.items) bkOpen.add(id); else bkOpen.delete(id); });
    drawBuckets(el);
  }));

  // ---------- legend swatches and line highlighting ----------
  document.querySelectorAll('.nw-sw[data-ci]').forEach((s) => { s.style.background = color(+s.dataset.ci); });
  document.querySelectorAll('.nw-sw[data-color]').forEach((s) => { s.style.background = s.dataset.color; });
  document.querySelectorAll('.nw-lg').forEach((b) => {
    const chart = () => b.closest('.nw-card')?.querySelector('.nw-chart');
    const redo = () => { const c = chart(); if (c) NW.highlight(c); };
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { b.classList.add('is-hover'); redo(); } });
    b.addEventListener('pointerleave', () => { b.classList.remove('is-hover'); redo(); });
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) { b.classList.add('is-hover'); redo(); } });
    b.addEventListener('blur', () => { b.classList.remove('is-hover'); redo(); });
    b.addEventListener('click', () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); redo(); });
  });

  // ---------- tabs and links ----------
  const tabs = [...document.querySelectorAll('.nw-tab')];
  const pages = [...document.querySelectorAll('.nw-page')];
  function open(id, link) {
    if (!pages.some((p) => p.id === id)) return;
    pages.forEach((p) => { p.hidden = p.id !== id; });
    // Segment, Year, Financial year, Month and Actual / Forecast belong to the Overview only
    document.querySelectorAll('.ov-only').forEach((f) => { f.hidden = id !== 'overview'; });
    tabs.forEach((t) => {
      const on = t.dataset.page === id;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    if (link) dash.setLink(id);
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => open(t.dataset.page, true));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus(); open(next.dataset.page, true);
    });
  });
  const hash = decodeURIComponent((location.hash || '').slice(1));
  if (hash) {
    const target = document.getElementById(hash);
    const page = target && (target.classList.contains('nw-page') ? target : target.closest('.nw-page'));
    if (page) open(page.id, false);
  }

  // ---------- Centre filter ----------
  document.querySelectorAll('.nw-centre').forEach((sel) => {
    sel.addEventListener('change', () => dash.setParams({ centre: sel.value }));
  });
  document.querySelectorAll('.nw-reset').forEach((b) => b.addEventListener('click', () => dash.resetParams()));
  dash.onData(() => {
    const c = dash.params().centre || '';
    document.querySelectorAll('.nw-centre').forEach((sel) => { if (document.activeElement !== sel) sel.value = c; });
    document.querySelectorAll('.nw-reset').forEach((b) => { b.disabled = !c; });
  });

  // ---------- printing: every tab on a page of its own ----------
  let before = null;
  window.addEventListener('beforeprint', () => {
    if (before) return;
    before = pages.map((p) => p.hidden);
    pages.forEach((p) => { p.hidden = false; });
  });
  window.addEventListener('afterprint', () => {
    if (!before) return;
    pages.forEach((p, i) => { p.hidden = before[i]; });
    before = null;
  });
})();
