// Calculations behind every figure. Each reads the raw sample rows and the Centre filter.
window.NWC = {
  addMonths: (ym, n) => {
    let [y, m] = ym.split('-').map(Number);
    m += n;
    while (m < 1) { m += 12; y--; }
    while (m > 12) { m -= 12; y++; }
    return `${y}-${String(m).padStart(2, '0')}`;
  },
  growth: (now, before) => (before ? Math.round((now / before - 1) * 1000) / 10 : null),
  crore: (rupees) => Math.round(rupees / 1e5) / 100,
  lakh: (rupees) => Math.round(rupees / 1e4) / 10,
  share: (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null),
  OVER_90: ['91-180 days', '181-365 days', 'Over 365 days'],
  BUCKETS: ['0-30 days', '31-60 days', '61-90 days', '91-180 days', '181-365 days', 'Over 365 days'],
  DIVISIONS: ['Radiology', 'Laboratory', 'Genetics'],
};

// ---------- Overview: year-wise and financial-year sales, actual and forecast ----------
// Segments shown on the Overview, and the sales divisions in each.
NWC.SEGMENTS = { Overall: ['Radiology', 'Laboratory', 'Genetics'], Radiology: ['Radiology'], Lab: ['Laboratory'], Genetics: ['Genetics'] };

dash.calc('ov_months', {
  inputs: ['sales'],
  title: 'Sales by segment and month, actual and forecast',
  description: 'Actual and forecast sales in rupees for Overall, Radiology, Lab and Genetics by calendar month, Jan 2023 to Mar of next year, for the chosen centre. Months after the last month of data are forecast as the same month a year earlier × this year\'s growth so far, for each division, then added up.',
  fn: (sales) => {
    const centre = dash.params().centre || '';
    const val = {};
    let last = 0;
    for (const r of sales) {
      if (centre && r.centre !== centre) continue;
      const ym = Number(r.month.slice(0, 4)) * 100 + Number(r.month.slice(5));
      val[`${r.division}|${ym}`] = (val[`${r.division}|${ym}`] || 0) + r.revenue;
    }
    for (const r of sales) { const ym = Number(r.month.slice(0, 4)) * 100 + Number(r.month.slice(5)); if (ym > last) last = ym; }
    const lastY = Math.floor(last / 100), lastM = last % 100;
    const factor = {};
    const growth = (d) => {
      if (d in factor) return factor[d];
      let cur = 0, prev = 0;
      for (let m = 1; m <= lastM; m++) { cur += val[`${d}|${lastY * 100 + m}`] || 0; prev += val[`${d}|${(lastY - 1) * 100 + m}`] || 0; }
      return (factor[d] = prev > 0 ? cur / prev : 1);
    };
    const forecast = (d, y, m) => {
      const ym = y * 100 + m;
      if (ym <= last) return val[`${d}|${ym}`] ?? null;
      const base = forecast(d, y - 1, m);
      return base == null ? null : base * growth(d);
    };
    const sum = (xs) => (xs.some((v) => v != null) ? xs.reduce((s, v) => s + (v || 0), 0) : null);
    const rows = [];
    for (const [seg, divs] of Object.entries(NWC.SEGMENTS)) {
      for (let y = 2023; y <= lastY + 1; y++) {
        for (let m = 1; m <= 12; m++) {
          if (y === lastY + 1 && m > 3) continue;
          const ym = y * 100 + m;
          const actual = ym <= last ? sum(divs.map((d) => val[`${d}|${ym}`] ?? null)) : null;
          const fc = ym <= last ? actual : sum(divs.map((d) => forecast(d, y, m)));
          rows.push({ Segment: seg, Year: y, Month: m, Actual: actual == null ? null : Math.round(actual), Forecast: fc == null ? null : Math.round(fc), Status: ym <= last ? 'Actual' : 'Forecast' });
        }
      }
    }
    return rows;
  },
});

function ovMonthsOf(rows) {
  const idx = {};
  for (const r of rows) idx[`${r.Segment}|${r.Year}|${r.Month}`] = r;
  return idx;
}
const ovPct = (cur, prev) => (cur == null || prev == null || prev === 0 ? null : Math.round(((cur - prev) / prev) * 10000) / 100);
const ovTot = (rows, f) => (rows.some((r) => r[f] != null) ? rows.reduce((s, r) => s + (r[f] || 0), 0) : null);
// total growth compares only the months that have sales in both columns
const ovLike = (rows, cur, prev) => ovPct(ovTot(rows.filter((r) => r[cur] != null && r[prev] != null), cur), ovTot(rows.filter((r) => r[cur] != null && r[prev] != null), prev));
const ovPicked = () => {
  const p = dash.params() || {};
  const all = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  return (Array.isArray(p.months) && p.months.length ? p.months : all).map(Number);
};

dash.calc('ov_cal', {
  inputs: ['ov_months'],
  title: 'Year-wise sales and growth',
  description: 'Calendar-month sales for 2023 to 2026 with growth on the same month a year earlier, actual and forecast 2026, and a total row for the selected months, for each segment and the chosen centre.',
  fn: (months) => {
    const picked = ovPicked().sort((a, b) => a - b);
    const idx = ovMonthsOf(months);
    const get = (s, y, m, k) => (idx[`${s}|${y}|${m}`] || {})[k] ?? null;
    const out = [];
    for (const seg of Object.keys(NWC.SEGMENTS)) {
      const rows = picked.map((m) => {
        const r = {
          Segment: seg, Month: String(m).padStart(2, '0'),
          S2023: get(seg, 2023, m, 'Actual'), S2024: get(seg, 2024, m, 'Actual'), S2025: get(seg, 2025, m, 'Actual'),
          A2026: get(seg, 2026, m, 'Actual'), F2026: get(seg, 2026, m, 'Forecast'), Status2026: get(seg, 2026, m, 'Status'),
        };
        r.G2324 = ovPct(r.S2024, r.S2023); r.G2425 = ovPct(r.S2025, r.S2024);
        r.AG2526 = ovPct(r.A2026, r.S2025); r.FG2526 = ovPct(r.F2026, r.S2025);
        return r;
      });
      out.push(...rows, {
        Segment: seg, Month: 'Total', S2023: ovTot(rows, 'S2023'), S2024: ovTot(rows, 'S2024'), S2025: ovTot(rows, 'S2025'),
        A2026: ovTot(rows, 'A2026'), F2026: ovTot(rows, 'F2026'), Status2026: null,
        G2324: ovLike(rows, 'S2024', 'S2023'), G2425: ovLike(rows, 'S2025', 'S2024'), AG2526: ovLike(rows, 'A2026', 'S2025'), FG2526: ovLike(rows, 'F2026', 'S2025'),
      });
    }
    return out;
  },
});

dash.calc('ov_fy', {
  inputs: ['ov_months'],
  title: 'Financial-year sales and growth',
  description: 'April-to-March financial-year sales for 2023-24 to 2026-27 with growth on the same month a year earlier, and a total row for the selected months, for each segment and the chosen centre. 2026-27 follows the Actual / Forecast switch.',
  fn: (months) => {
    const picked = ovPicked();
    const order = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3].filter((m) => picked.includes(m));
    const fc = (dash.params() || {}).basis === 'forecast';
    const idx = ovMonthsOf(months);
    const cell = (s, start, m, useFc) => {
      const r = idx[`${s}|${m >= 4 ? start : start + 1}|${m}`] || {};
      return { v: (useFc ? r.Forecast : r.Actual) ?? null, st: r.Status ?? null };
    };
    const out = [];
    for (const seg of Object.keys(NWC.SEGMENTS)) {
      const rows = order.map((m) => {
        const c27 = cell(seg, 2026, m, fc);
        const r = {
          Segment: seg, F_Quarter: `Q${m >= 4 ? Math.ceil((m - 3) / 3) : 4}`, MonthNo: String(m).padStart(2, '0'),
          FY2324: cell(seg, 2023, m, false).v, FY2425: cell(seg, 2024, m, false).v, FY2526: cell(seg, 2025, m, false).v,
          FY2627: c27.v, Status2627: c27.v == null ? null : c27.st,
        };
        r.G2425 = ovPct(r.FY2425, r.FY2324); r.G2526 = ovPct(r.FY2526, r.FY2425); r.G2627 = ovPct(r.FY2627, r.FY2526);
        return r;
      });
      out.push(...rows, {
        Segment: seg, F_Quarter: '', MonthNo: 'Total', FY2324: ovTot(rows, 'FY2324'), FY2425: ovTot(rows, 'FY2425'), FY2526: ovTot(rows, 'FY2526'), FY2627: ovTot(rows, 'FY2627'), Status2627: null,
        G2425: ovLike(rows, 'FY2425', 'FY2324'), G2526: ovLike(rows, 'FY2526', 'FY2425'), G2627: ovLike(rows, 'FY2627', 'FY2526'),
      });
    }
    return out;
  },
});

// ---------- Centres & departments ----------
dash.calc('monthly_tot', {
  inputs: ['sales'],
  title: 'Monthly sales and cases, last 24 months',
  description: 'Total sales in crore, cases in lakh and average revenue per case for each of the 24 months to the latest month.',
  fn: (sales) => {
    const centre = dash.params().centre || '';
    const rows = centre ? sales.filter((r) => r.centre === centre) : sales;
    const last = d3.max(rows, (r) => r.month), from = NWC.addMonths(last, -23);
    return d3.rollups(rows.filter((r) => r.month >= from), (v) => {
      const s = d3.sum(v, (r) => r.revenue), c = d3.sum(v, (r) => r.cases);
      return { sales_cr: NWC.crore(s), cases_lakh: Math.round(c / 1e3) / 100, avg_ticket: Math.round(s / c) };
    }, (r) => r.month).map(([month, o]) => ({ month, ...o })).sort((a, b) => d3.ascending(a.month, b.month));
  },
});

dash.calc('centre_month', {
  inputs: ['sales'],
  title: 'Monthly sales by centre, last 24 months',
  description: 'Sales in crore per month and centre for the 24 months to the latest month, for all centres.',
  fn: (sales) => {
    const last = d3.max(sales, (r) => r.month), from = NWC.addMonths(last, -23);
    return d3.rollups(sales.filter((r) => r.month >= from), (v) => NWC.crore(d3.sum(v, (r) => r.revenue)), (r) => r.month, (r) => r.centre)
      .flatMap(([month, cs]) => cs.map(([centre, sales_cr]) => ({ month, centre, sales_cr })))
      .sort((a, b) => d3.ascending(a.month, b.month));
  },
});

dash.calc('centre_tbl', {
  inputs: ['sales'],
  title: 'Centre performance, last 12 months',
  description: 'Sales, cases and average revenue per case per centre over the last 12 months, with growth on the 12 months before, for all centres.',
  fn: (sales) => {
    const { addMonths, growth, crore, share } = NWC;
    const last = d3.max(sales, (r) => r.month), from = addMonths(last, -11), prevFrom = addMonths(last, -23), prevTo = addMonths(last, -12);
    const cur = sales.filter((r) => r.month >= from), prev = sales.filter((r) => r.month >= prevFrom && r.month <= prevTo);
    const total = d3.sum(cur, (r) => r.revenue);
    return d3.groups(cur, (r) => r.centre).map(([centre, list]) => {
      const s = d3.sum(list, (r) => r.revenue), c = d3.sum(list, (r) => r.cases);
      const p = d3.sum(prev.filter((r) => r.centre === centre), (r) => r.revenue);
      return { centre, sales_cr: crore(s), prev_cr: crore(p), growth_pct: growth(s, p), cases_lakh: Math.round(c / 1e3) / 100, avg_ticket: Math.round(s / c), share_pct: share(s, total) };
    }).sort((a, b) => b.sales_cr - a.sales_cr);
  },
});

dash.calc('dept_tbl', {
  inputs: ['sales'],
  title: 'Department performance, last 12 months',
  description: 'Sales, cases and average revenue per case per department over the last 12 months, with growth on the 12 months before, for the chosen centre.',
  fn: (sales) => {
    const { addMonths, growth, crore, share } = NWC;
    const centre = dash.params().centre || '';
    const rows = centre ? sales.filter((r) => r.centre === centre) : sales;
    const last = d3.max(rows, (r) => r.month), from = addMonths(last, -11), prevFrom = addMonths(last, -23), prevTo = addMonths(last, -12);
    const cur = rows.filter((r) => r.month >= from), prev = rows.filter((r) => r.month >= prevFrom && r.month <= prevTo);
    const total = d3.sum(cur, (r) => r.revenue);
    return d3.groups(cur, (r) => r.department).map(([department, list]) => {
      const s = d3.sum(list, (r) => r.revenue), c = d3.sum(list, (r) => r.cases);
      const p = d3.sum(prev.filter((r) => r.department === department), (r) => r.revenue);
      return { department, division: list[0].division, sales_cr: crore(s), growth_pct: growth(s, p), cases_k: Math.round(c / 100) / 10, avg_ticket: Math.round(s / c), share_pct: share(s, total) };
    }).sort((a, b) => b.sales_cr - a.sales_cr);
  },
});

// ---------- Outstanding ----------
dash.calc('os_sum', {
  inputs: ['outstanding'],
  title: 'Outstanding headline figures',
  description: 'Total due, due older than 90 days, disputed due, clients and open bills as of the data date, for the chosen centre.',
  fn: (outstanding) => {
    const centre = dash.params().centre || '';
    const rows = centre ? outstanding.filter((r) => r.centre === centre) : outstanding;
    const due = d3.sum(rows, (r) => r.due);
    const over = d3.sum(rows.filter((r) => NWC.OVER_90.includes(r.age_bucket)), (r) => r.due);
    return [{
      due_cr: NWC.crore(due), over90_cr: NWC.crore(over), over90_pct: NWC.share(over, due),
      disputed_cr: NWC.crore(d3.sum(rows.filter((r) => r.status === 'Disputed'), (r) => r.due)),
      clients: new Set(rows.map((r) => r.client)).size, open_bills: d3.sum(rows, (r) => r.open_bills),
    }];
  },
});

dash.calc('os_aging', {
  inputs: ['outstanding'],
  title: 'Outstanding by age',
  description: 'Due in crore and share of all dues by days since the visit month, for the chosen centre.',
  fn: (outstanding) => {
    const centre = dash.params().centre || '';
    const rows = centre ? outstanding.filter((r) => r.centre === centre) : outstanding;
    const total = d3.sum(rows, (r) => r.due);
    return NWC.BUCKETS.map((age_bucket) => {
      const v = d3.sum(rows.filter((r) => r.age_bucket === age_bucket), (r) => r.due);
      return { age_bucket, due_cr: NWC.crore(v), share_pct: NWC.share(v, total) };
    });
  },
});

dash.calc('os_type', {
  inputs: ['outstanding'],
  title: 'Outstanding by client type',
  description: 'Due in crore per client type, split into up to 90 days and over 90 days, for the chosen centre.',
  fn: (outstanding) => {
    const centre = dash.params().centre || '';
    const rows = centre ? outstanding.filter((r) => r.centre === centre) : outstanding;
    return d3.groups(rows, (r) => r.client_type).map(([client_type, list]) => {
      const over = d3.sum(list.filter((r) => NWC.OVER_90.includes(r.age_bucket)), (r) => r.due), all = d3.sum(list, (r) => r.due);
      return { client_type, upto90_cr: NWC.crore(all - over), over90_cr: NWC.crore(over), due_cr: NWC.crore(all) };
    }).sort((a, b) => b.due_cr - a.due_cr);
  },
});

dash.calc('os_pro', {
  inputs: ['outstanding'],
  title: 'Outstanding by PRO',
  description: 'Clients with dues, due in crore and due older than 90 days per PRO (relationship officer), for the chosen centre.',
  fn: (outstanding) => {
    const centre = dash.params().centre || '';
    const rows = centre ? outstanding.filter((r) => r.centre === centre) : outstanding;
    return d3.groups(rows, (r) => r.pro).map(([pro, list]) => {
      const over = d3.sum(list.filter((r) => NWC.OVER_90.includes(r.age_bucket)), (r) => r.due), all = d3.sum(list, (r) => r.due);
      return { pro, clients: new Set(list.map((r) => r.client)).size, due_cr: NWC.crore(all), over90_cr: NWC.crore(over), over90_pct: NWC.share(over, all) };
    }).sort((a, b) => b.due_cr - a.due_cr);
  },
});

dash.calc('os_clients', {
  inputs: ['outstanding'],
  title: 'Top 15 clients by outstanding',
  description: 'The 15 clients with the largest due, in lakh, with the part over 90 days, the disputed part and their oldest unpaid visit month, for the chosen centre.',
  fn: (outstanding) => {
    const centre = dash.params().centre || '';
    const rows = centre ? outstanding.filter((r) => r.centre === centre) : outstanding;
    return d3.groups(rows, (r) => r.client).map(([client, list]) => ({
      client, client_type: list[0].client_type, pro: list[0].pro,
      due_lakh: NWC.lakh(d3.sum(list, (r) => r.due)),
      over90_lakh: NWC.lakh(d3.sum(list.filter((r) => NWC.OVER_90.includes(r.age_bucket)), (r) => r.due)),
      disputed_lakh: NWC.lakh(d3.sum(list.filter((r) => r.status === 'Disputed'), (r) => r.due)),
      oldest_month: d3.min(list, (r) => r.visit_month),
    })).sort((a, b) => b.due_lakh - a.due_lakh).slice(0, 15);
  },
});

// ---------- Settlement ----------
const lastTwelve = (rows) => {
  const last = d3.max(rows, (r) => r.settle_month);
  return rows.filter((r) => r.settle_month >= NWC.addMonths(last, -11));
};
window.NWC.lastTwelve = lastTwelve;

dash.calc('set_sum', {
  inputs: ['settlements'],
  title: 'Settlement headline figures',
  description: 'Amount settled, received, TDS and deductions over the last 12 months, with the deduction rate and amount-weighted days to settle, for the chosen centre.',
  fn: (settlements) => {
    const centre = dash.params().centre || '';
    const rows = NWC.lastTwelve(centre ? settlements.filter((r) => r.centre === centre) : settlements);
    const claimed = d3.sum(rows, (r) => r.claimed), deduction = d3.sum(rows, (r) => r.deduction);
    return [{
      claimed_cr: NWC.crore(claimed), received_cr: NWC.crore(d3.sum(rows, (r) => r.received)),
      tds_cr: NWC.crore(d3.sum(rows, (r) => r.tds)), deduction_cr: NWC.crore(deduction),
      deduction_pct: NWC.share(deduction, claimed),
      avg_days: Math.round(d3.sum(rows, (r) => r.days_to_settle * r.claimed) / claimed),
    }];
  },
});

dash.calc('set_month', {
  inputs: ['settlements'],
  title: 'Settlements by month',
  description: 'Received, TDS and deductions in crore per settlement month, for the chosen centre.',
  fn: (settlements) => {
    const centre = dash.params().centre || '';
    const rows = centre ? settlements.filter((r) => r.centre === centre) : settlements;
    return d3.rollups(rows, (v) => ({
      received_cr: NWC.crore(d3.sum(v, (r) => r.received)), tds_cr: NWC.crore(d3.sum(v, (r) => r.tds)),
      deduction_cr: NWC.crore(d3.sum(v, (r) => r.deduction)), claimed_cr: NWC.crore(d3.sum(v, (r) => r.claimed)),
    }), (r) => r.settle_month).map(([month, o]) => ({ month, ...o })).sort((a, b) => d3.ascending(a.month, b.month));
  },
});

dash.calc('set_type', {
  inputs: ['settlements'],
  title: 'Settlements by client type, last 12 months',
  description: 'Amount settled, received and TDS in crore, deduction rate and amount-weighted days to settle per client type over the last 12 months, for the chosen centre.',
  fn: (settlements) => {
    const centre = dash.params().centre || '';
    const rows = NWC.lastTwelve(centre ? settlements.filter((r) => r.centre === centre) : settlements);
    return d3.groups(rows, (r) => r.client_type).map(([client_type, list]) => {
      const claimed = d3.sum(list, (r) => r.claimed);
      return {
        client_type, claimed_cr: NWC.crore(claimed), received_cr: NWC.crore(d3.sum(list, (r) => r.received)),
        tds_cr: NWC.crore(d3.sum(list, (r) => r.tds)), deduction_pct: NWC.share(d3.sum(list, (r) => r.deduction), claimed),
        avg_days: Math.round(d3.sum(list, (r) => r.days_to_settle * r.claimed) / claimed),
      };
    }).sort((a, b) => b.received_cr - a.received_cr);
  },
});

dash.calc('set_mode', {
  inputs: ['settlements'],
  title: 'Received by payment mode, last 12 months',
  description: 'Amount received in crore and its share per payment mode over the last 12 months, for the chosen centre.',
  fn: (settlements) => {
    const centre = dash.params().centre || '';
    const rows = NWC.lastTwelve(centre ? settlements.filter((r) => r.centre === centre) : settlements);
    const total = d3.sum(rows, (r) => r.received);
    return d3.rollups(rows, (v) => d3.sum(v, (r) => r.received), (r) => r.payment_mode)
      .map(([payment_mode, v]) => ({ payment_mode, received_cr: NWC.crore(v), share_pct: NWC.share(v, total) }))
      .sort((a, b) => b.received_cr - a.received_cr);
  },
});

dash.calc('set_clients', {
  inputs: ['settlements'],
  title: 'Top 10 clients by amount received, last 12 months',
  description: 'Amount received in lakh, deduction rate and amount-weighted days to settle for the 10 clients that paid most over the last 12 months, for the chosen centre.',
  fn: (settlements) => {
    const centre = dash.params().centre || '';
    const rows = NWC.lastTwelve(centre ? settlements.filter((r) => r.centre === centre) : settlements);
    return d3.groups(rows, (r) => r.client).map(([client, list]) => {
      const claimed = d3.sum(list, (r) => r.claimed);
      return {
        client, client_type: list[0].client_type, received_lakh: NWC.lakh(d3.sum(list, (r) => r.received)),
        deduction_pct: NWC.share(d3.sum(list, (r) => r.deduction), claimed),
        avg_days: Math.round(d3.sum(list, (r) => r.days_to_settle * r.claimed) / claimed),
      };
    }).sort((a, b) => b.received_lakh - a.received_lakh).slice(0, 10);
  },
});

// ---------- Sales · Purchase · Consumption ----------
// The table and cards cover the latest two months that have purchase data.
function spcWindow(spc) {
  const last = d3.max(spc, (r) => r.month);
  return [NWC.addMonths(last, -1), last];
}
dash.calc('spc_kpi', {
  inputs: ['sales', 'spc'],
  title: 'Sales, purchase and consumption headline figures',
  description: 'Sales, purchase (GRN) and consumption in rupees for the latest two months with purchase data, and purchase and consumption as a share of sales, for the chosen centre.',
  fn: (sales, spc) => {
    const centre = dash.params().centre || '';
    const [m1, m2] = spcWindow(spc);
    const inWin = (r) => (r.month === m1 || r.month === m2) && (!centre || r.centre === centre);
    const s = d3.sum(sales.filter(inWin), (r) => r.revenue);
    const p = d3.sum(spc.filter(inWin), (r) => r.purchase);
    const c = d3.sum(spc.filter(inWin), (r) => r.consumption ?? 0);
    const label = (m) => d3.utcFormat('%b %Y')(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1, 1)));
    return [{
      sales: s, purchase: p, consumption: c, sales_cr: NWC.crore(s), purchase_cr: NWC.crore(p), consumption_cr: NWC.crore(c),
      purchase_pct: NWC.share(p, s), consumption_pct: NWC.share(c, s),
      m1_label: label(m1), m2_label: label(m2), period: `${label(m1).slice(0, 3)}–${label(m2)}`,
    }];
  },
});

function spcTree(sales, spc) {
    const centre = dash.params().centre || '';
    const [m1, m2] = spcWindow(spc);
    const ok = (r) => (r.month === m1 || r.month === m2) && (!centre || r.centre === centre);
    const acc = new Map();
    const get = (division, department) => {
      const k = `${division}|${department}`;
      if (!acc.has(k)) acc.set(k, { division, department, m1_sales: null, m1_purchase: null, m1_cons: null, m2_sales: null, m2_purchase: null, m2_cons: null });
      return acc.get(k);
    };
    const add = (o, f, v) => { if (v != null) o[f] = (o[f] ?? 0) + v; };
    sales.filter(ok).forEach((r) => add(get(r.division, r.department), `${r.month === m1 ? 'm1' : 'm2'}_sales`, r.revenue));
    spc.filter(ok).forEach((r) => {
      const o = get(r.division, r.department), p = r.month === m1 ? 'm1' : 'm2';
      add(o, `${p}_purchase`, r.purchase); add(o, `${p}_cons`, r.consumption);
    });
    const finish = (o) => {
      const sum = (a, b) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
      o.t_sales = sum(o.m1_sales, o.m2_sales); o.t_purchase = sum(o.m1_purchase, o.m2_purchase); o.t_cons = sum(o.m1_cons, o.m2_cons);
      o.t_ppct = o.t_purchase != null && o.t_sales ? NWC.share(o.t_purchase, o.t_sales) : null;
      o.t_cpct = o.t_cons != null && o.t_sales ? NWC.share(o.t_cons, o.t_sales) : null;
      return o;
    };
    const FIELDS = ['m1_sales', 'm1_purchase', 'm1_cons', 'm2_sales', 'm2_purchase', 'm2_cons'];
    const roll = (list, base) => { FIELDS.forEach((f) => list.forEach((r) => add(base, f, r[f]))); return finish(base); };
    const depts = [...acc.values()].map(finish);
    const out = [];
    NWC.DIVISIONS.forEach((division) => {
      const kids = depts.filter((r) => r.division === division).sort((a, b) => (b.t_sales ?? -1) - (a.t_sales ?? -1));
      if (!kids.length) return;
      out.push(roll(kids, { key: division, level: 0, name: division, division, department: null }));
      kids.forEach((r) => out.push({ key: `${division} › ${r.department}`, level: 1, name: r.department, ...r }));
    });
    out.push(roll(out.filter((r) => r.level === 0), { key: 'Total', level: 0, name: 'Total', division: null, department: null }));
    return out;
}
dash.calc('spc_tree', {
  inputs: ['sales', 'spc'],
  title: 'Sales, purchase and consumption by division and department',
  description: 'For each division and its departments: sales, purchase (GRN) and consumption in rupees for each of the latest two months and in total, with purchase and consumption as a share of sales. Blank where a department records no purchase, consumption or sales. For the chosen centre.',
  fn: spcTree,
});

dash.calc('spc_trend', {
  inputs: ['sales', 'spc'],
  title: 'Purchase and consumption as a share of sales by month',
  description: 'Each month from April 2025: purchase (GRN) and consumption as a percentage of that month\'s sales, for the chosen centre.',
  fn: (sales, spc) => {
    const centre = dash.params().centre || '';
    const ok = (r) => !centre || r.centre === centre;
    const s = d3.rollup(sales.filter(ok), (v) => d3.sum(v, (r) => r.revenue), (r) => r.month);
    const out = [];
    d3.groups(spc.filter(ok), (r) => r.month).sort((a, b) => d3.ascending(a[0], b[0])).forEach(([month, rows]) => {
      out.push({ month, series: 'Purchase', pct: NWC.share(d3.sum(rows, (r) => r.purchase), s.get(month)) });
      out.push({ month, series: 'Consumption', pct: NWC.share(d3.sum(rows, (r) => r.consumption ?? 0), s.get(month)) });
    });
    return out;
  },
});

dash.calc('spc_dept', {
  inputs: ['sales', 'spc'],
  title: 'Consumption as a share of sales by department',
  description: 'Consumption as a percentage of sales over the latest two months, for each department that records consumption, highest first. For the chosen centre.',
  fn: (sales, spc) => spcTree(sales, spc)
    .filter((r) => r.level === 1 && r.t_cpct != null)
    .map((r) => ({ department: r.department, division: r.division, cons_pct: r.t_cpct, cons: r.t_cons, sales: r.t_sales }))
    .sort((a, b) => b.cons_pct - a.cons_pct),
});

// ---------- Stocks timeline and expiry ----------
NWC.UNUSED = [
  ['Unused 6+ months', 'Unused for 6+ months · dead stock'], ['Unused 3-5 months', 'Unused for 3-5 months · dead stock'],
  ['Unused 2 months', 'Unused for 2 months'], ['Unused 1 month', 'Unused for 1 month'], ['Used in the month', 'Used in the month'],
];
NWC.EXPIRY = ['Already expired', '0-30 days', '31-90 days', '91-180 days', '181-365 days', 'Over 1 year', 'No expiry date'];
const AS_OF_STOCK = '2026-11-30';
function stockStatus(n) { return n === 0 ? 'Used in the month' : n === 1 ? 'Unused 1 month' : n === 2 ? 'Unused 2 months' : n <= 5 ? 'Unused 3-5 months' : 'Unused 6+ months'; }
function expiryBucket(date) {
  if (!date) return 'No expiry date';
  const days = Math.round((new Date(date) - new Date(AS_OF_STOCK)) / 86400000);
  return days < 0 ? 'Already expired' : days <= 30 ? '0-30 days' : days <= 90 ? '31-90 days' : days <= 180 ? '91-180 days' : days <= 365 ? '181-365 days' : 'Over 1 year';
}

function stockRows(items) {
    const centre = dash.params().centre || '';
    return items.filter((r) => !centre || r.centre === centre).map((r) => ({
      key: `${r.item} @ ${r.centre}`, item: r.item, centre: r.centre, division: r.division, dept: `${r.division} › ${r.department}`,
      status: stockStatus(r.months_unused), months_unused: r.months_unused,
      since: r.unused_since ? (r.unused_since === '2026-04' ? 'Apr 2026 or earlier' : d3.utcFormat('%b %Y')(new Date(r.unused_since + '-01'))) : '—',
      expiry_bucket: expiryBucket(r.expiry), expiry: r.expiry, qty: r.qty, value: r.value,
    })).sort((a, b) => b.value - a.value);
}
dash.calc('stk_items', {
  inputs: ['stock_items'],
  title: 'Stock items on 30 Nov 2026',
  description: 'Each item at each centre with closing stock on 30 Nov 2026: department, months in a row with stock but no consumption, the month it became unused, expiry group, qty and value in rupees. For the chosen centre.',
  fn: stockRows,
});

dash.calc('stk_kpi', {
  inputs: ['stock_items'],
  title: 'Stock headline figures',
  description: 'Closing stock value and items on 30 Nov 2026 split into dead stock (3 or more months unused), slow moving (1 or 2 months unused) and used in the month, with the share of closing value; and dead stock already expired or expiring within 90 days. For the chosen centre.',
  fn: (items) => {
    const rows = stockRows(items);
    const total = d3.sum(rows, (r) => r.value);
    const part = (f) => { const p = rows.filter(f); const v = d3.sum(p, (r) => r.value); return [v, p.length, NWC.share(v, total)]; };
    const [dead, deadN, deadPct] = part((r) => r.months_unused >= 3);
    const [slow, slowN, slowPct] = part((r) => r.months_unused === 1 || r.months_unused === 2);
    const [used, usedN, usedPct] = part((r) => r.months_unused === 0);
    const exp = d3.sum(rows.filter((r) => r.months_unused >= 3 && ['Already expired', '0-30 days', '31-90 days'].includes(r.expiry_bucket)), (r) => r.value);
    return [{
      closing: total, items: rows.length, dead, dead_items: deadN, dead_pct: deadPct, slow, slow_items: slowN, slow_pct: slowPct,
      used, used_items: usedN, used_pct: usedPct, exp90: exp, exp90_pct: NWC.share(exp, dead),
    }];
  },
});

dash.calc('stk_unused', {
  inputs: ['stock_items'],
  title: 'Closing stock by time unused',
  description: 'Closing value in rupees, share of all closing value, items and qty on 30 Nov 2026, grouped by how many months in a row each item had stock but no consumption. For the chosen centre.',
  fn: (items) => {
    const rows = stockRows(items), total = d3.sum(rows, (r) => r.value);
    return NWC.UNUSED.map(([key, label]) => {
      const p = rows.filter((r) => r.status === key);
      return { key, label, value: d3.sum(p, (r) => r.value), share_pct: NWC.share(d3.sum(p, (r) => r.value), total), items: p.length, qty: d3.sum(p, (r) => r.qty) };
    });
  },
});

dash.calc('stk_expiry', {
  inputs: ['stock_items'],
  title: 'Dead stock by expiry',
  description: 'Dead stock (3 or more months unused) on 30 Nov 2026 grouped by days from 30 Nov 2026 to the expiry date on the sheet: value in rupees, share of dead stock, items and qty. For the chosen centre.',
  fn: (items) => {
    const rows = stockRows(items).filter((r) => r.months_unused >= 3), total = d3.sum(rows, (r) => r.value);
    return NWC.EXPIRY.map((key) => {
      const p = rows.filter((r) => r.expiry_bucket === key);
      return { key, label: key === 'Already expired' || key === 'No expiry date' ? key : key === 'Over 1 year' ? 'Expires after more than 1 year' : `Expires in ${key}`, value: d3.sum(p, (r) => r.value), share_pct: NWC.share(d3.sum(p, (r) => r.value), total), items: p.length, qty: d3.sum(p, (r) => r.qty) };
    });
  },
});

dash.calc('stk_timeline', {
  inputs: ['stock_monthly'],
  title: 'Month-end closing stock by time unused',
  description: 'Month-end closing stock value in lakh from April 2026, split by how many months in a row items had gone unused, with dead stock (3 or more months) as a share of closing value. For the chosen centre.',
  fn: (monthly) => {
    const centre = dash.params().centre || '';
    const rows = monthly.filter((r) => !centre || r.centre === centre);
    return d3.groups(rows, (r) => r.month).sort((a, b) => d3.ascending(a[0], b[0])).map(([month, list]) => {
      const v = (s) => d3.sum(list.filter((r) => r.status === s), (r) => r.value);
      const total = d3.sum(list, (r) => r.value), dead = v('Unused 3-5 months') + v('Unused 6+ months');
      return {
        month, used_l: NWC.lakh(v('Used in the month')), u1_l: NWC.lakh(v('Unused 1 month')), u2_l: NWC.lakh(v('Unused 2 months')),
        d35_l: NWC.lakh(v('Unused 3-5 months')), d6_l: NWC.lakh(v('Unused 6+ months')), total_l: NWC.lakh(total), dead_pct: NWC.share(dead, total),
      };
    });
  },
});

dash.calc('stk_dept', {
  inputs: ['stock_items'],
  title: 'Dead and slow-moving stock by department',
  description: 'For each department on 30 Nov 2026: closing stock value, dead stock value (3 or more months unused) and its share, slow-moving value (1 or 2 months unused) and dead items, in rupees, most dead stock first. For the chosen centre.',
  fn: (items) => {
    const rows = stockRows(items);
    const one = (dept, list) => {
      const closing = d3.sum(list, (r) => r.value), dead = d3.sum(list.filter((r) => r.months_unused >= 3), (r) => r.value);
      return {
        dept, closing, dead, dead_pct: NWC.share(dead, closing), slow: d3.sum(list.filter((r) => r.months_unused === 1 || r.months_unused === 2), (r) => r.value),
        dead_items: list.filter((r) => r.months_unused >= 3).length,
      };
    };
    const out = d3.groups(rows, (r) => r.dept).map(([dept, list]) => one(dept, list)).sort((a, b) => b.dead - a.dead || b.closing - a.closing);
    return [...out, one('All departments', rows)];
  },
});
