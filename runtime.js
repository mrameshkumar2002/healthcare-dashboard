
// Stand-in for the dashboard runtime: data, calculations, drawings and the Centre filter.
(() => {
  const calcs = {}, draws = {}, onData = [];
  let params = { centre: '' };
  const cache = {};
  function run() {
    Object.keys(cache).forEach((k) => delete cache[k]);
    onData.forEach((fn) => fn());
    for (const [name, fn] of Object.entries(draws)) {
      document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
        if (el.closest('[hidden]')) return;
        try { fn(el); } catch (e) { console.error(name, e); }
      });
    }
  }
  window.dash = {
    colors: ['#3b6ea8', '#d08c3a', '#5a9e6f', '#8e6bb8', '#c4577a'],
    calc: (id, o) => { calcs[id] = o; },
    data: (id) => {
      if (window.NW_DATA[id]) return { status: 'ok', data: window.NW_DATA[id] };
      const c = calcs[id];
      if (!c) return { status: 'missing', data: [] };
      if (!(id in cache)) cache[id] = c.fn(...c.inputs.map((i) => window.NW_DATA[i] || window.dash.data(i).data));
      return { status: 'ok', data: cache[id] };
    },
    draw: (name, fn) => { draws[name] = fn; },
    onData: (fn) => { onData.push(fn); },
    params: () => params,
    setParams: (p) => { params = { ...params, ...p }; run(); },
    resetParams: () => { params = { centre: '' }; run(); },
    setLink: (id) => { history.replaceState(null, '', '#' + id); },
  };
  window.addEventListener('load', run);
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(run, 150); });
  document.addEventListener('click', (e) => { if (e.target.closest('.nw-tab')) setTimeout(run, 0); });
  window.addEventListener('beforeprint', () => setTimeout(run, 0));
})();
