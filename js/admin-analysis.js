/* CaratFineLux admin: the Analysis view (admin.html).
   Shows CaratFineLux (jewellers in the Sheet, what the seller agent did, emails waiting, stock) and Style Of Life
   (website, Amazon, Meta ads, Etsy) inside the admin page. Every number comes from public.admin_analysis(), which checks
   the admin session first (supabase/3-analysis.sql). Stock is read live; the rest is copied into the database every
   2 hours by the Dashboard sync task. Values from the database are only ever set as text. */
(function(){
  'use strict';

  function $(id){ return document.getElementById(id); }
  var STOCK = window.CFLStock;
  var section = $('adAnalysis');
  if(!STOCK || !window.supabase || !window.supabase.createClient || !section) return;
  var SB = STOCK.CONFIG.supabase;
  var db = window.supabase.createClient(SB.url, SB.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  var SESSION_KEY = 'cfl-admin-session';
  var REFRESH_MS = 5 * 60 * 1000;
  var data = null, loading = false, timer = null;

  // ---------- small helpers ----------
  function token(){ try{ var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); return s && s.token; }catch(e){ return null; } }
  function el(tag, cls, text){ var e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; }
  function num(v){ return v == null || v === '' ? NaN : +v; }
  function fInt(v){ return Number.isFinite(v) ? Math.round(v).toLocaleString('en-IN') : '—'; }
  function fINR(v){ return Number.isFinite(v) ? '₹' + Math.round(v).toLocaleString('en-IN') : '—'; }
  function fUSD(v, cents){ return Number.isFinite(v) ? '$' + (cents ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(v).toLocaleString('en-US')) : '—'; }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fDay(s){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] : (s ? String(s) : '—'); }
  function fWhen(iso){
    if(!iso) return 'હજી નથી આવ્યા';
    var d = new Date(iso);
    if(isNaN(d)) return String(iso);
    var ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
    var hh = ('0' + ist.getUTCHours()).slice(-2), mm = ('0' + ist.getUTCMinutes()).slice(-2);
    return ist.getUTCDate() + ' ' + MONTHS[ist.getUTCMonth()] + ', ' + hh + ':' + mm;
  }
  function fStamp(s){ var m = /^'?(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(String(s || '')); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ', ' + m[4] : (s ? String(s) : ''); }
  function dayIST(back){ return new Date(Date.now() + 5.5 * 3600 * 1000 - (back || 0) * 864e5).toISOString().slice(0, 10); }
  function setText(id, t){ var e = $(id); if(e) e.textContent = t; }
  function sum(list, k){ var s = 0, seen = false; list.forEach(function(r){ var v = num(r[k]); if(Number.isFinite(v)){ s += v; seen = true; } }); return seen ? s : NaN; }

  // the Sheet's status words, as the owner reads them
  var STATUS_GU = {
    'To send': 'મોકલવાનો બાકી', 'Sent': 'ઈમેલ ગયો', 'Follow-up sent': 'Follow-up ગયો', 'Replied': 'જવાબ આવ્યો',
    'Asked for stones': 'હીરા માંગ્યા', 'Quoted': 'ભાવ આપ્યો', 'Ordered': 'ઓર્ડર આવ્યો', 'Not interested': 'રસ નથી', 'Do not contact': 'સંપર્ક નહીં'
  };
  var FUNNEL = ['To send', 'Sent', 'Follow-up sent', 'Replied', 'Asked for stones', 'Quoted', 'Ordered', 'Not interested', 'Do not contact'];
  var FIRST = ['Ordered', 'Quoted', 'Asked for stones', 'Replied', 'Follow-up sent', 'Sent', 'To send', 'Not interested', 'Do not contact'];
  var HOT = ['Replied', 'Asked for stones', 'Quoted', 'Ordered'];
  var OUT = ['Not interested', 'Do not contact'];
  function stGu(s){ return STATUS_GU[s] || s || '—'; }

  // ---------- switching between Stock and Analysis ----------
  function setMode(analysis){
    analysis = !!analysis;
    document.body.classList.toggle('ad-mode-analysis', analysis);
    section.hidden = !analysis;
    document.querySelectorAll('[data-adview]').forEach(function(b){
      b.setAttribute('aria-pressed', (b.getAttribute('data-adview') === 'analysis') === analysis ? 'true' : 'false');
    });
    clearInterval(timer); timer = null;
    try{
      if(analysis) history.replaceState(null, '', '#analysis');
      else if(location.hash === '#analysis') history.replaceState(null, '', location.pathname + location.search);
    }catch(e){}
    if(analysis){
      if(data) drawCharts();
      load();
      timer = setInterval(function(){ if(document.visibilityState === 'visible') load(); }, REFRESH_MS);
      window.scrollTo(0, 0);
    }
  }
  document.addEventListener('click', function(e){
    var t = e.target && e.target.closest ? e.target : null;
    if(!t) return;
    var b = t.closest('[data-adview]');
    if(b){ setMode(b.getAttribute('data-adview') === 'analysis'); return; }
    if(t.closest('[data-act="signout"]')) setMode(false);
  });
  // signed out (the header's account part hides): back to the stock view
  var who = $('adWho');
  if(who && window.MutationObserver){
    new MutationObserver(function(){ if(who.hidden && section.hidden === false) setMode(false); })
      .observe(who, { attributes: true, attributeFilter: ['hidden'] });
  }
  if(who && location.hash === '#analysis'){
    // reopened on #analysis: wait for the sign-in check, then show it
    var tries = 0, wait = setInterval(function(){
      tries++;
      if(!who.hidden){ clearInterval(wait); setMode(true); }
      else if(tries > 60) clearInterval(wait);
    }, 250);
  }
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState === 'visible' && !section.hidden && data && Date.now() - data._at > REFRESH_MS) load();
  });

  // ---------- the two businesses ----------
  var tabs = Array.prototype.slice.call(section.querySelectorAll('.an-tabs [role="tab"]'));
  function showTab(id){
    tabs.forEach(function(t){
      var on = t.getAttribute('aria-controls') === id;
      t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1;
      var p = $(t.getAttribute('aria-controls')); if(p) p.hidden = !on;
    });
    if(data) drawCharts();
  }
  tabs.forEach(function(t, i){
    t.addEventListener('click', function(){ showTab(t.getAttribute('aria-controls')); });
    t.addEventListener('keydown', function(e){
      if(e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      var n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      showTab(n.getAttribute('aria-controls')); n.focus();
    });
  });
  var refresh = $('anRefresh');
  if(refresh) refresh.addEventListener('click', function(){ load(); });

  // ---------- loading ----------
  function message(t){ var m = $('anMsg'); if(!m) return; m.textContent = t || ''; m.hidden = !t; }
  function busy(on){ if(!refresh) return; refresh.disabled = on; refresh.textContent = on ? 'લાવે છે…' : 'નવા આંકડા લાવો'; }
  function load(){
    if(loading) return;
    var t = token();
    if(!t) return;
    loading = true; busy(true);
    if(!data) message('આંકડા લાવે છે…');
    db.rpc('admin_analysis', { p_token: t }).then(function(r){
      loading = false; busy(false);
      var err = r.error;
      if(err){
        var m = String(err.message || '');
        if(err.code === '28000' || /not signed in/i.test(m)){
          // the session ended: same as the admin page, back to sign in
          setMode(false);
          var so = who && who.querySelector('[data-act="signout"]'); if(so) so.click();
          var sm = $('adSigninMsg'); if(sm) sm.textContent = 'You were signed out. Sign in again.';
          return;
        }
        if(err.code === 'PGRST202' || /could not find the function/i.test(m)) message('Analysis નું database setup હજી બાકી છે.');
        else if(/failed to fetch|network|load failed/i.test(m)) message('Supabase એ જવાબ ન આપ્યો. Internet ચાલુ છે તે જુઓ, પછી "નવા આંકડા લાવો" દબાવો.');
        else message('આંકડા ન આવ્યા: ' + (m || 'error') + '. "નવા આંકડા લાવો" દબાવો.');
        return;
      }
      data = r.data || {}; data._at = Date.now();
      message('');
      render();
    }, function(){
      loading = false; busy(false);
      message('Supabase એ જવાબ ન આપ્યો. Internet ચાલુ છે તે જુઓ, પછી "નવા આંકડા લાવો" દબાવો.');
    });
  }

  // ---------- drawing ----------
  // rows: arrays of [text, class]; each cell also gets its column name for the phone layout
  function rowsInto(tbodyId, rows, empty){
    var tb = $(tbodyId); if(!tb) return;
    var heads = Array.prototype.map.call(tb.closest('table').querySelectorAll('thead th'), function(th){ return th.textContent; });
    tb.replaceChildren();
    if(!rows.length){
      var tr = el('tr', 'an-emptyrow'), td = el('td', 'an-empty', empty); td.colSpan = heads.length; tr.appendChild(td); tb.appendChild(tr); return;
    }
    rows.forEach(function(cells){
      var tr = el('tr');
      cells.forEach(function(c, i){
        var text = c[0] == null || c[0] === '' ? '—' : String(c[0]);
        var td = el('td', (c[1] || '') + (text === '—' ? ' an-none' : ''), text);
        td.setAttribute('data-label', heads[i] || '');
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }
  // a short list of bars, each with its value written beside it
  function bars(boxId, rows, label, value, text, tone){
    var box = $(boxId); if(!box) return;
    box.replaceChildren();
    if(!rows.length){ box.appendChild(el('p', 'an-empty', 'હજી કંઈ નથી.')); return; }
    var max = 0; rows.forEach(function(r){ max = Math.max(max, num(r[value]) || 0); });
    rows.forEach(function(r){
      var v = num(r[value]) || 0, row = el('div', 'an-bar' + (tone ? ' ' + tone(r) : ''));
      row.appendChild(el('span', 'an-bar-k', String(r[label] == null ? '' : r[label])));
      var track = el('span', 'an-bar-t'), fill = el('span', 'an-bar-f');
      fill.style.width = (max > 0 && v > 0 ? Math.max(1.5, v / max * 100) : 0) + '%';
      track.appendChild(fill); row.appendChild(track);
      row.appendChild(el('span', 'an-bar-v', text(r)));
      box.appendChild(row);
    });
  }
  // one bar per day for the last 30 days; tapping a bar writes its value under the chart
  var daily = [];
  function dayChart(boxId, key, fmt, label){
    var box = $(boxId); if(!box || box.closest('[hidden]')) return;
    box.replaceChildren();
    var days = []; for(var i = 29; i >= 0; i--) days.push(dayIST(i));
    var byDay = {}; daily.forEach(function(r){ byDay[String(r.day).slice(0, 10)] = r; });
    var pts = days.map(function(d){ var r = byDay[d]; return { d: d, v: r ? num(r[key]) : NaN }; });
    var max = 0, seen = 0; pts.forEach(function(p){ if(Number.isFinite(p.v)){ seen++; max = Math.max(max, p.v); } });
    var w = Math.max(240, Math.floor(box.clientWidth || 320)), h = 132, top = 18, bottom = 20, gap = w < 360 ? 1.5 : 2.5;
    var bw = (w - gap * 29) / 30, ink = h - top - bottom;
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label);
    var cap = el('p', 'an-cap', seen ? 'બાર પર આંગળી મૂકો: તે દિવસનો આંકડો અહીં લખાશે.' : 'આ દિવસોના આંકડા હજી નથી આવ્યા.');
    cap.setAttribute('aria-live', 'polite');
    function txt(x, y, anchor, s){ var t = document.createElementNS(NS, 'text'); t.setAttribute('x', x); t.setAttribute('y', y); t.setAttribute('text-anchor', anchor); t.setAttribute('class', 'an-tick'); t.textContent = s; svg.appendChild(t); }
    var base = document.createElementNS(NS, 'line');
    base.setAttribute('x1', 0); base.setAttribute('x2', w); base.setAttribute('y1', top + ink + 0.5); base.setAttribute('y2', top + ink + 0.5); base.setAttribute('class', 'an-base');
    svg.appendChild(base);
    var picked = null;
    pts.forEach(function(p, i){
      var x = i * (bw + gap), has = Number.isFinite(p.v), v = has ? p.v : 0;
      var bh = max > 0 && v > 0 ? Math.max(2, v / max * ink) : 0;
      var bar = document.createElementNS(NS, 'rect');
      bar.setAttribute('x', x.toFixed(2)); bar.setAttribute('width', bw.toFixed(2));
      if(has){ bar.setAttribute('y', (top + ink - bh).toFixed(2)); bar.setAttribute('height', bh.toFixed(2)); bar.setAttribute('class', 'an-col'); }
      else { bar.setAttribute('y', top + ink - 2); bar.setAttribute('height', 2); bar.setAttribute('class', 'an-col an-col-none'); }
      var hit = document.createElementNS(NS, 'rect');
      hit.setAttribute('x', (x - gap / 2).toFixed(2)); hit.setAttribute('y', 0); hit.setAttribute('width', (bw + gap).toFixed(2)); hit.setAttribute('height', h);
      hit.setAttribute('class', 'an-hit'); hit.setAttribute('tabindex', '0'); hit.setAttribute('role', 'button');
      hit.setAttribute('aria-label', fDay(p.d) + ': ' + (has ? fmt(p.v) : 'આંકડો નથી'));
      function say(){
        if(picked) picked.classList.remove('is-on');
        bar.classList.add('is-on'); picked = bar;
        cap.textContent = fDay(p.d) + ': ' + (has ? fmt(p.v) : 'આંકડો નથી');
      }
      hit.addEventListener('click', say); hit.addEventListener('focus', say); hit.addEventListener('pointerenter', say);
      svg.appendChild(bar); svg.appendChild(hit);
    });
    txt(0, h - 4, 'start', fDay(days[0]));
    txt(w / 2, h - 4, 'middle', fDay(days[15]));
    txt(w, h - 4, 'end', fDay(days[29]));
    if(seen) txt(0, 11, 'start', 'સૌથી વધુ: ' + fmt(max));
    box.appendChild(svg); box.appendChild(cap);
  }
  function drawCharts(){
    if(!data) return;
    dayChart('anVisitsChart', 'site_visitors', function(v){ return fInt(v) + ' મુલાકાતી'; }, 'Website: રોજના મુલાકાતી, છેલ્લા 30 દિવસ');
    dayChart('anAmzChart', 'amazon_units', function(v){ return fInt(v) + ' નંગ'; }, 'Amazon: રોજ વેચાયેલા નંગ, છેલ્લા 30 દિવસ');
    dayChart('anMetaChart', 'meta_spend', fINR, 'Meta ads: રોજનો ખર્ચ, છેલ્લા 30 દિવસ');
  }

  // ---------- the page ----------
  function render(){
    var cfl = data.cfl || {}, sol = data.sol || {}, synced = data.synced || {};
    var a = synced.cfl && synced.cfl.at, b = synced.sol && synced.sol.at;
    setText('anSynced', (a && b && fWhen(a) === fWhen(b) ? 'આંકડા છેલ્લે આવ્યા: ' + fWhen(a) + '.'
      : 'CaratFineLux ના આંકડા: ' + fWhen(a) + '. Style Of Life ના આંકડા: ' + fWhen(b) + '.') + ' સ્ટોક live છે.');

    // CaratFineLux
    var leads = (cfl.leads || []).filter(function(l){ return l && String(l.business || '').trim(); });
    function st(l){ return String(l.status || '').trim(); }
    setText('anLeads', fInt(leads.length));
    setText('anContacted', fInt(leads.filter(function(l){ return st(l) && st(l) !== 'To send'; }).length));
    setText('anInterested', fInt(leads.filter(function(l){ return HOT.indexOf(st(l)) >= 0; }).length));
    setText('anCflOrders', fInt(leads.filter(function(l){ return st(l) === 'Ordered'; }).length));
    setText('anWaiting', fInt((cfl.drafts || []).length));
    var stock = cfl.stock || {};
    setText('anStones', fInt(num(stock.stones)));
    setText('anStockValue', fUSD(num(stock.value_usd)));

    var counts = {}; leads.forEach(function(l){ var s = st(l) || '(blank)'; counts[s] = (counts[s] || 0) + 1; });
    var funnel = FUNNEL.filter(function(s){ return OUT.indexOf(s) < 0 || counts[s]; }).map(function(s){ return { s: s, name: stGu(s), n: counts[s] || 0 }; });
    Object.keys(counts).forEach(function(s){ if(FUNNEL.indexOf(s) < 0) funnel.push({ s: s, name: stGu(s), n: counts[s] }); });
    bars('anFunnel', funnel, 'name', 'n', function(r){ return fInt(r.n); },
      function(r){ return r.s === 'Ordered' ? 'an-won' : (OUT.indexOf(r.s) >= 0 ? 'an-out' : (r.s === 'To send' ? 'an-wait' : '')); });
    bars('anStockColour', cfl.stock_by_colour || [], 'colour', 'stones', function(r){ return fInt(num(r.stones)) + ' (' + fUSD(num(r.value_usd)) + ')'; });

    var rank = function(l){ var i = FIRST.indexOf(st(l)); return i < 0 ? FIRST.length : i; };
    var sorted = leads.slice().sort(function(x, y){
      return rank(x) - rank(y) || String(x.priority || 'Z').localeCompare(String(y.priority || 'Z')) || String(x.business).localeCompare(String(y.business));
    });
    rowsInto('anCustomers', sorted.map(function(l){
      var s = st(l);
      return [[l.business, 'an-strong'], [stGu(s), 'an-st' + (s === 'Ordered' ? ' an-won' : (HOT.indexOf(s) >= 0 ? ' an-hot' : (OUT.indexOf(s) >= 0 || s === 'To send' ? ' an-quiet' : '')))],
        [l.date_sent ? fDay(l.date_sent) : '', 'an-nowrap'], [l.notes, 'an-wide'], [l.location, 'an-soft']];
    }), 'Sheet માં હજી કોઈ જ્વેલર નથી.');

    rowsInto('anLog', (cfl.agent_log || []).map(function(x){
      return [[fStamp(x.at_ist), 'an-nowrap an-soft'], [x.what, 'an-wide'], [x.run, 'an-soft'],
        [fInt(num(x.replies)), 'an-num'], [fInt(num(x.followups)), 'an-num'], [fInt(num(x.first_emails)), 'an-num'], [fInt(num(x.sent)), 'an-num']];
    }), 'સેલર એજન્ટનો પહેલો run હજી બાકી છે.');

    rowsInto('anDrafts', (cfl.drafts || []).map(function(d){ return [[d.to_domain, 'an-strong'], [d.created ? fDay(d.created) : '', 'an-nowrap an-soft']]; }),
      'હમણાં કોઈ ઈમેલ મોકલવાનો બાકી નથી.');

    // Style Of Life, last 30 days
    daily = (sol.daily || []).filter(function(r){ var d = String(r.day || ''); return d >= dayIST(29) && d <= dayIST(0); });
    setText('anVisitors', fInt(sum(daily, 'site_visitors')));
    setText('anViews', fInt(sum(daily, 'site_views')));
    setText('anAmzUnits', fInt(sum(daily, 'amazon_units')));
    setText('anAmzSales', fINR(sum(daily, 'amazon_sales')));
    setText('anAmzAds', fINR(sum(daily, 'amazon_ad_spend')));
    setText('anAmzClicks', fInt(sum(daily, 'amazon_ad_clicks')));
    var spend = sum(daily, 'meta_spend'), clicks = sum(daily, 'meta_link_clicks');
    setText('anMeta', fINR(spend));
    setText('anMetaClicks', fInt(clicks));
    setText('anMetaCpc', clicks > 0 ? '₹' + (spend / clicks).toFixed(2) : '—');
    var orders = sol.orders || [];
    var etsy = orders.filter(function(o){ return o.channel === 'Etsy' && !/cancel/i.test(String(o.status || '')) && String(o.day || '') >= dayIST(29); });
    setText('anEtsy', fInt(etsy.length));
    setText('anEtsyRev', etsy.length ? fUSD(sum(etsy, 'amount'), true) : '$0');

    bars('anSources', sol.sources || [], 'source', 'visitors', function(r){ return fInt(num(r.visitors)); });
    rowsInto('anSolOrders', orders.slice(0, 20).map(function(o){
      var cancelled = /cancel/i.test(String(o.status || ''));
      var money = o.currency === 'USD' ? fUSD(num(o.amount), true) : fINR(num(o.amount));
      return [[fDay(o.day), 'an-nowrap an-strong'], [o.channel, ''], [o.status, cancelled ? 'an-quiet' : 'an-soft'], [o.product, 'an-wide'],
        [o.qty == null ? '' : fInt(num(o.qty)), 'an-num'], [money, 'an-num' + (cancelled ? ' an-quiet' : '')]];
    }), 'હજી કોઈ ઓર્ડર નથી.');
    drawCharts();
  }
  var resizeT = null, lastW = window.innerWidth;
  window.addEventListener('resize', function(){
    if(window.innerWidth === lastW) return; lastW = window.innerWidth;
    clearTimeout(resizeT); resizeT = setTimeout(drawCharts, 150);
  });
})();
