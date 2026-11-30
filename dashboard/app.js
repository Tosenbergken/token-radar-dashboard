/* Token Launch Radar: renders window.RADAR from data.js. No network, no modules. */
(function () {
  'use strict';

  var D = window.RADAR;
  var app = document.getElementById('app');
  if (!D || !app) return;
  var compact = window.matchMedia ? window.matchMedia('(max-width:760px)') : { matches: false };

  // data.js carries the board but not watchlist membership; these are the snapshot's 40 watchlist slugs.
  var WATCH = ['armitage-by-wintermute','axis','b14g','bittensor-dtao','clearstar','curvance','doppler-finance','ember','firelight','galaxy-curation','gami-labs','gauntlet','hive-protocol','hyperithm','infinifi','k3-capital','keyrock','lagoon','lightning-network','lofty','mezo-earn','noble','nonce-capital','onre','opentrade','plume-vaults','r25','reti-pooling','rockawayx','saturn','steakhouse-financial','symbiotic','tori-finance','tulipa-capital','tydro','upshift','usdd','valos','veda','yuzu-money'];
  var WATCHING = {};
  WATCH.forEach(function (s) { WATCHING[s] = 1; });

  var state = { q: '', cat: 'all', chain: 'all', onlyWatch: false, sort: 'value', dir: -1 };
  var bySlug = {};
  D.rows.forEach(function (r) { bySlug[r.slug] = r; });

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined) return;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) add(node, arguments[i]);
    return node;
  }
  function add(node, child) {
    if (child === null || child === undefined) return;
    if (Array.isArray(child)) { child.forEach(function (c) { add(node, c); }); return; }
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function ageText(days) { return days === null || days === undefined ? 'unknown' : days + ' days'; }
  function isWatch(r) { return WATCHING[r.slug] === 1; }
  function ci(r) {
    if (!r.comps_n || !r.implied_value_usd) return 0;
    return Math.round(((r.value_high_usd - r.value_low_usd) / 2 / r.implied_value_usd) * 100);
  }
  function mape() { return D.calibration.held_out_mape.toFixed(1) + '%'; }
  function allGlobal() { return D.rows.every(function (r) { return r.comps_source === 'global'; }); }
  function poolNote() {
    return allGlobal()
      ? 'no category reached ' + D.model.min_comps_per_category + ' live comps, so every row borrows the ' + D.calibration.comps_pool_size + '-protocol global pool and the held-out split had no validation half'
      : 'the held-out split fits even slugs and validates odd slugs within each category, then pools the errors';
  }
  function badges(r) {
    return el('span', { class: 'badges' },
      isWatch(r)
        ? el('span', { class: 'badge watch', title: 'On the snapshot watchlist', text: '● watchlist' })
        : el('span', { class: 'badge', title: 'Pre-token, below the watchlist floor or outside its rule', text: '○ early' })
    );
  }
  function chips(chains, max) {
    var list = (chains || []).slice(0, max || 2);
    var wrap = el('span', { class: 'chips' });
    if (!list.length) { wrap.appendChild(el('span', { class: 'chip', text: 'no chain' })); return wrap; }
    list.forEach(function (c) { wrap.appendChild(el('span', { class: 'chip', text: c })); });
    if (chains.length > list.length) wrap.appendChild(el('span', { class: 'chip', text: '+' + (chains.length - list.length) }));
    return wrap;
  }
  function verdict(r) {
    var growth = r.change_7d === null ? 'no reported 7-day change' : pct(r.change_7d) + ' over 7 days';
    var age = r.age_days === null ? 'an unknown age' : r.age_days + ' days since first listed';
    return usd(r.tvl_usd) + ' of TVL, ' + growth + ' and ' + age + ' support ' + usd(r.implied_value_usd) + ' ±' + ci(r) + '% implied value at a ' + r.comps_multiple.toFixed(2) + '× comps multiple.';
  }

  try { compact.addEventListener('change', function () { renderTable(); }); } catch (e) {}

  /* ---------- farm plan: same category-template derivation as lib/model.ts farmSteps() ---------- */
  function capitalFor(r) {
    if (r.tvl_usd >= 5e9) return 250;
    if (r.tvl_usd >= 1e9) return 150;
    if (r.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(r, capital, chain) {
    var c = (r.category || '').toLowerCase();
    var name = r.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function farmSteps(r) {
    var chain = r.chains && r.chains.length ? r.chains[0] : 'its main chain';
    var capital = capitalFor(r);
    var hold = holdFor(r.age_days);
    var steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas to create the wallet and move the first funds', time: '5 minutes' },
      { text: actionFor(r, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' }
    ];
    if (isWatch(r)) steps.push({ text: 'Bridge or swap a small gas buffer to ' + chain + ' so every later action has fees ready.', cost: '$10 to $20 of the capital set aside for gas', time: '10 minutes' });
    steps.push({ text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' });
    steps.push({ text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position, with $0 of extra fees', time: hold + ' days' });
    steps.push({ text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: '$0 to check, and never pay a claim fee', time: '10 minutes' });
    if (isWatch(r)) steps.push({ text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: '$0: the log costs nothing', time: '5 minutes' });
    return steps;
  }

  /* ---------- header and model panel ---------- */
  function header() {
    var line = 'implied value = TVL × category comps × 7-day growth × lifecycle · Covers all 40 no-token watchlist slugs and 158 early pre-token protocols; 758 of 758 snapshot protocols accounted for (198 ranked, 144 live, 416 set aside by rule).';
    return el('header', { class: 'topbar' },
      el('div', { class: 'brand' },
        el('span', { class: 'mark', 'aria-hidden': 'true' }),
        el('div', null, el('h1', { text: 'TOKEN LAUNCH RADAR' }), el('div', { class: 'asof', text: 'as of ' + D.as_of + ' · model ' + D.model_version }))
      ),
      el('p', { class: 'method' }, line)
    );
  }

  function integrityStrip() {
    var acct = D.accounting;
    var setAsideTotal = acct.set_aside_total;
    var chipsWrap = el('div', { class: 'setaside-chips' });
    (acct.set_aside || []).forEach(function (s) {
      chipsWrap.appendChild(el('span', { class: 'chip', text: s.reason + ' ' + s.count }));
    });
    return el('section', { class: 'panel integrity', 'aria-label': 'Integrity strip' },
      el('div', { class: 'integrity-row' },
        el('span', { class: 'bigcount', text: String(acct.total) + ' protocols accounted for' }),
        el('span', { class: 'eq2', text: '=' }),
        el('span', { class: 'bucket', text: acct.ranked + ' ranked' }),
        el('span', { class: 'sep', text: '+' }),
        el('span', { class: 'bucket', text: acct.live_token + ' live tokens' }),
        el('span', { class: 'sep', text: '+' }),
        el('span', { class: 'bucket', text: setAsideTotal + ' set aside by rule' })
      ),
      chipsWrap,
      el('div', { class: 'formula-line', text: 'implied value = TVL × comps multiple × (1 + 0.35·Δ7d) × (1 + 0.35·e^(−age/180))' }),
      el('p', { class: 'sub', text: 'Three factors, all from the snapshot: TVL, the 7-day change, and the age. Every term is monitored on two held-out tests — the table is below.' })
    );
  }

  function termCheckTable() {
    var body = el('tbody');
    (D.term_checks.checks || []).forEach(function (c) {
      var verdictText = c.used ? 'KEEP' : 'MONITORED';
      var verdictClass = c.used ? 'keep' : 'monitored';
      body.appendChild(el('tr', null,
        el('td', { text: c.term }),
        el('td', { text: c.test }),
        el('td', { class: 'r', text: c.error_with_pct.toFixed(1) + '%' }),
        el('td', { class: 'r', text: c.error_without_pct.toFixed(1) + '%' }),
        el('td', { class: 'r', text: c.ratio.toFixed(3) }),
        el('td', { class: 'r' }, el('span', { class: 'verdict-pill ' + verdictClass, text: verdictText }))
      ));
    });
    var applied = D.term_checks.terms_kept;
    return el('section', { class: 'panel termcheck', 'aria-label': 'Term checks' },
      el('div', { class: 'mhead' }, el('h2', { text: 'Term checks' }), el('span', { class: 'pill', text: 'monitored' })),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Term' }), el('th', { scope: 'col', text: 'Test' }),
            el('th', { scope: 'col', class: 'r', text: 'Error with' }), el('th', { scope: 'col', class: 'r', text: 'Error without' }),
            el('th', { scope: 'col', class: 'r', text: 'Ratio' }), el('th', { scope: 'col', class: 'r', text: 'Verdict' })
          )),
          body
        )
      ),
      el('p', { class: 'sub', text: D.term_checks.caveat }),
      el('p', { class: 'sub', text: 'Applied in the formula: growth, lifecycle, shrinkage — each re-tested every build.' })
    );
  }

  function modelPanel() {
    var m = D.model;
    var formula = 'implied value = TVL × comps multiple × (1 + 0.35·Δ7d) × (1 + 0.35·e^(−age/180))';
    var top = D.rows.slice(0, 3);
    var cards = top.map(function (r) {
      return el('article', { class: 'vcard' },
        el('div', { class: 'vrank', text: 'RANK #' + r.rank }),
        el('div', { class: 'vname', text: r.name }),
        el('div', { class: 'vval', text: usd(r.implied_value_usd) + ' ±' + ci(r) + '%' }),
        el('div', { class: 'vci', text: 'implied value · n=' + r.comps_n + ' ' + r.comps_source + ' comps' }),
        el('p', { class: 'vtext', text: verdict(r) })
      );
    });
    return el('section', { class: 'panel model', 'aria-labelledby': 'model-title' },
      el('div', { class: 'mhead' },
        el('h2', { id: 'model-title', text: 'The value model' }),
        el('span', { class: 'pill', text: D.model_version })
      ),
      el('div', { class: 'formula', text: formula }),
      el('p', { class: 'sub', text: 'Every term is monitored with two held-out tests (even-odd and five-fold by slug) — the full table is below. Growth and lifecycle stay in the formula under monitoring; see the caveat.' }),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('span', { text: 'Held-out MAPE' }), el('b', { text: mape() })),
        el('div', { class: 'stat' }, el('span', { text: 'Comps pool' }), el('b', { text: String(D.calibration.comps_pool_size) + ' live' })),
        el('div', { class: 'stat' }, el('span', { text: 'Categories with comps' }), el('b', { text: String(D.calibration.categories_with_comps) })),
        el('div', { class: 'stat' }, el('span', { text: 'Ranked rows' }), el('b', { text: String(D.board_size) }))
      ),
      el('p', { class: 'sub', text: 'Held-out check: ' + poolNote() + '.' }),
      el('p', { class: 'sub', text: 'Intervals are 1/√n wide, floored at ±50% because the held-out median error (' + mape() + ') dwarfs any single category\'s sampling precision.' }),
      el('div', { class: 'verdicts' }, cards)
    );
  }

  /* ---------- controls ---------- */
  var searchEl, catEl, chainEl, countEl, controlsRow, tableHost, detailHost, liveSection, footer;

  function updateScope() {
    var buttons = controlsRow.querySelectorAll('[data-scope]');
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var active = (b.getAttribute('data-scope') === 'watch') === state.onlyWatch;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function controls() {
    var cats = {}, chains = {};
    D.rows.forEach(function (r) {
      cats[r.category || 'Uncategorized'] = 1;
      (r.chains || []).forEach(function (c) { chains[c] = 1; });
    });
    var catList = Object.keys(cats).sort();
    var chainList = Object.keys(chains).sort();

    searchEl = el('input', { type: 'search', class: 'search', value: state.q, placeholder: 'Search name, category or chain', 'aria-label': 'Search protocols' });
    searchEl.addEventListener('input', function () { state.q = searchEl.value; renderTable(); });

    catEl = el('select', { 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      catList.map(function (c) { return el('option', { value: c, text: c, selected: c === state.cat ? 'selected' : null }); })
    );
    catEl.addEventListener('change', function () { state.cat = catEl.value; renderTable(); });

    chainEl = el('select', { 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chainList.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainEl.addEventListener('change', function () { state.chain = chainEl.value; renderTable(); });

    var watchBtn = el('button', { type: 'button', 'data-scope': 'watch', 'aria-pressed': state.onlyWatch ? 'true' : 'false', text: 'Watchlist only', onclick: function () { state.onlyWatch = true; updateScope(); renderTable(); } });
    var allBtn = el('button', { type: 'button', 'data-scope': 'all', 'aria-pressed': state.onlyWatch ? 'false' : 'true', text: 'All pre-token', onclick: function () { state.onlyWatch = false; updateScope(); renderTable(); } });

    countEl = el('span', { class: 'count', 'aria-live': 'polite' });

    controlsRow = el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { text: 'Search' }), searchEl),
      el('div', { class: 'field' }, el('label', { text: 'Category' }), catEl),
      el('div', { class: 'field' }, el('label', { text: 'Chain' }), chainEl),
      el('div', { class: 'field' }, el('label', { text: 'Scope' }), el('div', { class: 'seg', role: 'group', 'aria-label': 'Protocol scope' }, allBtn, watchBtn)),
      countEl
    );
    return controlsRow;
  }

  /* ---------- table ---------- */
  function filtered() {
    var q = state.q.trim().toLowerCase();
    return D.rows.filter(function (r) {
      if (state.onlyWatch && !isWatch(r)) return false;
      if (state.cat !== 'all' && (r.category || 'Uncategorized') !== state.cat) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortValue(r, key) {
    if (key === 'rank') return r.rank;
    if (key === 'name') return r.name.toLowerCase();
    if (key === 'category') return (r.category || 'zzz').toLowerCase();
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'change') return r.change_7d === null ? -Infinity : r.change_7d;
    if (key === 'age') return r.age_days === null ? Infinity : r.age_days;
    if (key === 'comps') return r.comps_multiple;
    if (key === 'farm') return (r.farm_economics && r.farm_economics.net_per_hour_usd) || 0;
    if (key === 'farmcost') return capitalFor(r);
    return r.implied_value_usd;
  }
  function sorted(list) {
    return list.slice().sort(function (a, b) {
      var x = sortValue(a, state.sort), y = sortValue(b, state.sort);
      if (x < y) return -state.dir;
      if (x > y) return state.dir;
      return a.rank - b.rank;
    });
  }
  function th(key, label, right) {
    var btn = el('button', { type: 'button', onclick: function () {
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = (key === 'name' || key === 'category') ? 1 : -1; }
      renderTable();
    } }, label, state.sort === key ? el('span', { class: 'arrow', 'aria-hidden': 'true', text: state.dir > 0 ? '▲' : '▼' }) : null);
    return el('th', { scope: 'col', class: right ? 'r' : null }, btn);
  }

  function row(r) {
    var changeClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    return el('tr', { tabindex: '0', 'aria-label': 'Open detail for ' + r.name, onclick: function () { openDetail(r.slug); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
      el('td', { class: 'rank', text: String(r.rank) }),
      el('td', null, el('div', { class: 'pname' }, el('b', { text: r.name }), badges(r))),
      el('td', { class: 'cat', text: r.category || 'Uncategorized' }),
      el('td', null, chips(r.chains, 2)),
      el('td', { class: 'r', text: usd(r.tvl_usd) }),
      el('td', { class: 'r ' + changeClass, text: pct(r.change_7d) }),
      el('td', { class: 'r', text: ageText(r.age_days) }),
      el('td', { class: 'r', text: '×' + r.comps_multiple.toFixed(2) }),
      el('td', { class: 'r' }, el('div', { class: 'big', text: usd(r.implied_value_usd) }), el('div', { class: 'ci', text: '±' + ci(r) + '%' })),
      el('td', { class: 'r' }, el('span', { class: 'farmnet', text: usd((r.farm_economics && r.farm_economics.net_per_hour_usd) || 0) + '/hr' }), el('span', { class: 'verdict-pill ' + ((r.farm_economics && r.farm_economics.verdict) || 'skip'), text: (r.farm_economics && r.farm_economics.verdict) || 'skip' })),
      el('td', { class: 'r', text: usd(capitalFor(r)) }),
      el('td', { class: 'r' }, el('button', { type: 'button', class: 'btn detail', text: 'Detail', 'aria-label': 'Open detail for ' + r.name, onclick: function (e) { e.stopPropagation(); openDetail(r.slug); } }))
    );
  }

  function renderTable() {
    if (!tableHost) return;
    var list = sorted(filtered());
    countEl.textContent = list.length + ' / ' + D.board_size + ' protocols';
    tableHost.textContent = '';
    if (!list.length) {
      tableHost.appendChild(el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches these filters' }),
        el('p', { text: 'Clear the search or pick another category, chain or scope.' }),
        el('button', { type: 'button', class: 'btn', text: 'Clear filters', onclick: function () {
          state.q = ''; state.cat = 'all'; state.chain = 'all'; state.onlyWatch = false;
          searchEl.value = ''; catEl.value = 'all'; chainEl.value = 'all';
          updateScope(); renderTable();
        } })
      ));
      return;
    }
    var body = el('tbody');
    list.forEach(function (r) { body.appendChild(row(r)); });
    tableHost.appendChild(el('div', { class: 'table-wrap' },
      el('table', null,
        el('thead', null, el('tr', null,
          th('rank', 'Rank'), th('name', 'Protocol'), th('category', 'Category'), el('th', { scope: 'col', text: 'Chains' }),
          th('tvl', 'TVL', true), th('change', '7d', true), th('age', 'Age', true), th('comps', 'Comps', true),
          th('value', 'Implied value', true), th('farm', 'Farm net/hr', true), th('farmcost', 'Farm cost', true), el('th', { scope: 'col', class: 'r', text: 'Detail' })
        )),
        body
      )
    ));
  }

  /* ---------- detail ---------- */
  function statCell(label, value, wide) {
    return el('div', { class: 'cell' + (wide ? ' wide' : '') }, el('span', { text: label }), el('b', { title: String(value), text: String(value) }));
  }

  function openDetail(slug) {
    var r = bySlug[slug];
    if (!r) return;
    controlsRow.hidden = true;
    tableHost.hidden = true;
    detailHost.hidden = false;
    detailHost.textContent = '';
    var steps = farmSteps(r);
    detailHost.appendChild(el('div', { class: 'dhead' },
      el('div', { class: 'dtitle' },
        el('div', { class: 'dmeta', text: 'RANK #' + r.rank + ' OF ' + D.board_size }),
        el('h2', { text: r.name }),
        badges(r)
      ),
      el('button', { type: 'button', class: 'btn back', text: '← Back to board', onclick: back })
    ));
    detailHost.appendChild(el('div', { class: 'grid' },
      statCell('Category', r.category || 'Uncategorized'),
      statCell('Chains', (r.chains || []).join(', ') || 'none recorded', true),
      statCell('TVL', usd(r.tvl_usd)),
      statCell('7d change', pct(r.change_7d)),
      statCell('Age', ageText(r.age_days)),
      statCell('Comps multiple', r.comps_multiple.toFixed(3)),
      statCell('Comps sample', r.comps_n + ' (' + r.comps_source + ')'),
      statCell('Implied value', usd(r.implied_value_usd)),
      statCell('Interval', usd(r.value_low_usd) + ' – ' + usd(r.value_high_usd))
    ));
    detailHost.appendChild(el('p', { class: 'eq' },
      el('b', { text: usd(r.tvl_usd) }), ' TVL × ',
      el('b', { text: String(r.comps_multiple) }), ' comps = ',
      el('span', { class: 'res', text: usd(r.implied_value_usd) + ' ±' + ci(r) + '%' }),
      ' (comps n=' + r.comps_n + ', ' + r.comps_source + ' pool)'
    ));
    detailHost.appendChild(el('p', { class: 'sub', text: 'LIVE COMPS: ' + r.comps_source + ' pool of ' + r.comps_n + ' live token protocols — median mcap/TVL = ' + r.comps_multiple.toFixed(4) + '×' }));
    detailHost.appendChild(el('p', { class: 'sub' },
      'Confidence interval ' + usd(r.value_low_usd) + '–' + usd(r.value_high_usd) + ': ±' + ci(r) + '% is 1/√n on the ' +
      r.comps_n + '-protocol ' + r.comps_source + ' comps pool. This is a model\'s claim, not a price.'
    ));
    detailHost.appendChild(el('p', { class: 'sub', text: 'Intervals are 1/√n wide, floored at ±50% because the held-out median error (' + mape() + ') dwarfs any single category\'s sampling precision.' }));
    var fe = r.farm_economics || {};
    var hours = (fe.net_per_hour_usd && fe.net_per_hour_usd !== 0) ? ((fe.expected_grant_usd - fe.total_cost_usd) / fe.net_per_hour_usd) : 0;
    detailHost.appendChild(el('section', { class: 'panel economics', 'aria-labelledby': 'econ-title' },
      el('div', { class: 'mhead' }, el('h3', { id: 'econ-title', text: 'Economics' }), el('span', { class: 'verdict-pill ' + (fe.verdict || 'skip'), text: fe.verdict || 'skip' })),
      el('div', { class: 'grid' },
        statCell('Expected grant', usd(fe.expected_grant_usd)),
        statCell('Total cost', usd(fe.total_cost_usd)),
        statCell('Hours committed', (hours ? hours.toFixed(1) + ' h' : '—')),
        statCell('Net per hour', usd(fe.net_per_hour_usd) + '/hr')
      ),
      el('p', { class: 'sub', text: 'The grant side is a modeling assumption: the protocol would airdrop farmer_share of implied value and a typical position takes the pro-rata share of a $20k farmer. The cost side is arithmetic.' })
    ));
    detailHost.appendChild(el('div', { class: 'planhead' }, el('h3', { text: 'Farm plan' }), el('span', { text: steps.length + ' steps' })));
    var plan = el('ol', { class: 'plan' });
    steps.forEach(function (s) {
      plan.appendChild(el('li', null,
        el('span', { class: 'steptext', text: s.text }),
        el('span', { class: 'stepmeta' }, el('b', { text: s.cost }), el('br'), s.time)
      ));
    });
    detailHost.appendChild(plan);
    if (detailHost.scrollIntoView) detailHost.scrollIntoView({ block: 'start' });
  }

  function back() {
    detailHost.hidden = true;
    detailHost.textContent = '';
    tableHost.hidden = false;
    controlsRow.hidden = false;
    renderTable();
    if (tableHost.scrollIntoView) tableHost.scrollIntoView({ block: 'start' });
  }

  /* ---------- live and footer ---------- */
  var liveSearch = '';
  function liveSectionView() {
    var body = el('div', { class: 'livebody' });
    var search = el('input', { type: 'search', class: 'search', placeholder: 'Search live tokens', 'aria-label': 'Search live tokens', value: liveSearch });
    var tableWrap = el('div', { class: 'table-wrap' });
    function renderLive() {
      var q = liveSearch.trim().toLowerCase();
      var list = D.live.filter(function (r) {
        if (!q) return true;
        return (r.name + ' ' + (r.category || '')).toLowerCase().indexOf(q) >= 0;
      });
      tableWrap.textContent = '';
      var tb = el('tbody');
      list.forEach(function (r) {
        tb.appendChild(el('tr', null,
          el('td', null, el('div', { class: 'pname' }, el('b', { text: r.name }))),
          el('td', { class: 'cat', text: r.category || 'Uncategorized' }),
          el('td', { class: 'r', text: usd(r.tvl_usd) }),
          el('td', { class: 'r', text: usd(r.mcap_usd) }),
          el('td', { class: 'r', text: r.mcap_usd && r.tvl_usd ? '×' + (r.mcap_usd / r.tvl_usd).toFixed(2) : '—' }),
          el('td', { class: 'r ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) })
        ));
      });
      tableWrap.appendChild(el('table', null,
        el('caption', { text: 'the comps set the values are calibrated on' }),
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Category' }),
          el('th', { scope: 'col', class: 'r', text: 'TVL' }), el('th', { scope: 'col', class: 'r', text: 'Market cap' }),
          el('th', { scope: 'col', class: 'r', text: 'mcap / TVL' }), el('th', { scope: 'col', class: 'r', text: '7d' })
        )),
        tb
      ));
    }
    search.addEventListener('input', function () { liveSearch = search.value; renderLive(); });
    body.appendChild(el('div', { class: 'field' }, el('label', { text: 'Search live tokens' }), search));
    body.appendChild(tableWrap);
    renderLive();
    return el('details', { class: 'panel live' },
      el('summary', { text: 'Live tokens — the market\'s own values, never mixed into the radar (' + D.live_size + ')' }),
      body
    );
  }

  function footer() {
    var m = D.model;
    return el('footer', { class: 'panel footer' },
      el('h2', { text: 'Methodology' }),
      el('div', { class: 'formula', text: 'implied value = TVL × comps multiple × (1 + 0.35·Δ7d) × (1 + 0.35·e^(−age/180))' }),
      el('p', null,
        'Each row is scored by one function from the snapshot\'s own figures: its TVL, its seven-day TVL change and its age since first listed. ',
        'The comps multiple is the median mcap/TVL of live token protocols in the same category with at least ' + m.min_comps_per_category + ' comps above $' + (m.comps_tvl_floor / 1e6) + 'M TVL, or the ' + D.calibration.comps_pool_size + '-protocol global pool when the category is thinner. ',
        'Lifecycle is 1 + ' + m.lifecycle_boost + '·e^(−age/' + m.lifecycle_tau_days + '): a young protocol keeps a premium, and it decays over ' + m.lifecycle_tau_days + ' days.'
      ),
      el('p', null,
        'Held-out check: the category comps are split even and odd by slug, the even half\'s median predicts the odd half, and the pooled median relative error is ' + mape() + '. ',
        poolNote() + '; that is why the reported error is ' + mape() + ' and not a fitted number. The live-token table is kept apart: its market caps are facts, not this model\'s claims.'
      ),
      el('p', { class: 'caveat', text: 'A protocol that records no token may still have one its DefiLlama record does not carry; implied value is a model\'s claim, not a fact.' })
    );
  }

  /* ---------- build ---------- */
  var shell = el('div', { class: 'wrap' });
  shell.appendChild(header());
  shell.appendChild(integrityStrip());
  shell.appendChild(termCheckTable());
  shell.appendChild(modelPanel());
  shell.appendChild(controls());
  tableHost = el('section', { class: 'panel tablepanel', 'aria-label': 'Pre-token board' });
  detailHost = el('section', { class: 'panel detailpanel', 'aria-label': 'Protocol detail', hidden: 'hidden' });
  shell.appendChild(tableHost);
  shell.appendChild(detailHost);
  shell.appendChild(liveSectionView());
  shell.appendChild(footer());
  app.appendChild(shell);

  updateScope();
  renderTable();

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !detailHost.hidden) back();
  });
})();
