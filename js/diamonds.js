/* CaratFineLux diamond portal.
   Reads the stock list from data/diamonds.xlsx (or data/diamonds.csv), shows it as a table (like Excel) or as a
   grid of photos, with filters, sorting, a detail view and a WhatsApp enquiry for the stones a buyer selects.
   Open diamonds.html?demo=1 to preview the layout with the sample stones in data/sample-diamonds.csv. */
(function(){
  'use strict';

  var CONFIG = {
    brand: 'CaratFineLux',
    whatsapp: '916352925472',
    email: 'caratfinelux@gmail.com',
    igiCheck: 'https://www.igi.org/verify-your-report/', // IGI's own page for checking a report number
    currency: 'USD',          // currency of the price columns in the stock file
    showPrices: true,         // false hides every price column and the price filter
    files: ['data/diamonds.xlsx', 'data/diamonds.csv'],
    sampleFile: 'data/sample-diamonds.csv',
    photoFolder: 'images/diamonds/', // photos named by stock number, e.g. images/diamonds/A1234.jpg
    pageSize: 60,
    xlsxLib: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
    ringViewer: 'js/ring-viewer.js', // 3D view of a stone set in a ring (built from tools/ring-viewer)
    // stock in Supabase (table "diamonds"). This is the public "anon" key: it can only read what the table's rules allow.
    supabase: {
      url: 'https://mipngqdpapqbwjrdowpp.supabase.co',
      key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1pcG5ncWRwYXBxYndqcmRvd3BwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgyMDA5MTAsImV4cCI6MjExMzc3NjkxMH0.jZVVBI9RoHhs_pzr7OXLv7hyfNEyARcjQJeCjko2m_0',
      table: 'diamonds',
      bucket: 'diamonds' // public photo bucket; a plain file name in image_url points here
    }
  };

  // ---------- columns: the stock file's own header names are matched to these fields (first match wins) ----------
  var FIELDS = [
    ['pricect', 'Price/ct', /(\$|usd|price|rate).*(\/|per)\s*(ct|cts|carat)|^(ppc|\$\/ct|per ?ct|per ?carat|price ?per ?carat)$/],
    ['discount', 'Discount', /disc|^back$|^back ?%$/],
    ['rap', 'Rap price', /^rap|rapaport/],
    ['price', 'Price', /total|amount|^amt|^price$|^net ?price|^final ?price|^value$|^price ?\(?(usd|\$)\)?$/],
    ['certurl', 'Report link', /(cert|report).*(link|url)|^cert(ificate)? ?pdf$/],
    ['certno', 'Report no', /(cert|report).*(no|num|#)|^report$|^certificate$|^cert$|^lab ?no$/],
    ['lab', 'Lab', /^lab$|laboratory|grading ?lab|^cert ?lab$|^lab ?name$/],
    ['image', 'Photo', /image|photo|^img|picture|^pic/],
    ['video', 'Video', /video|360|^v ?360/],
    ['stock', 'Stock no', /stock|stone ?(id|no)|^id$|packet|^pkt|^lot|^ref|sku|item ?(no|code|id)/],
    ['shape', 'Shape', /shape|^shp$/],
    ['carat', 'Carat', /carat|^cts?\.?$|weight|^wt\.?$|^size$|^crt$/],
    ['color', 'Color', /colou?r|^col\.?$/],
    ['clarity', 'Clarity', /clarity|purity|^cla/],
    ['cut', 'Cut', /^cut/],
    ['polish', 'Polish', /polish|^pol\.?$/],
    ['symmetry', 'Symmetry', /^sym/],
    ['fluor', 'Fluorescence', /fluor|flour|^fluo|^flr$|^fl\.?$/],
    ['measurements', 'Measurements', /measure|^mm$|dimension|^meas|^l ?[x*] ?w/],
    ['depth', 'Depth %', /depth|^dep\.?/],
    ['table', 'Table %', /^table|^tbl/],
    ['ratio', 'Ratio', /ratio|^l\/w/],
    ['type', 'Type', /^type$|growth|^origin$|diamond ?type/],
    ['location', 'Location', /location|^loc\.?$|^city$|^country$/],
    ['status', 'Status', /status|avail/],
    ['comments', 'Comments', /comment|remark|note|key ?to ?sym/]
  ];
  var LABEL = {}; FIELDS.forEach(function(f){ LABEL[f[0]] = f[1]; });
  var NUMERIC = { carat: 1, price: 1, pricect: 1, rap: 1, discount: 1, depth: 1, table: 1, ratio: 1 };
  var MONEY = { price: 1, pricect: 1, rap: 1 };
  var TABLE_ORDER = ['stock', 'shape', 'carat', 'color', 'clarity', 'cut', 'polish', 'symmetry', 'fluor', 'lab', 'certno',
    'measurements', 'depth', 'table', 'ratio', 'rap', 'discount', 'pricect', 'price', 'type', 'location', 'status', 'comments'];

  var SHAPE_CODES = {
    ROUND: 'Round', RD: 'Round', RB: 'Round', BR: 'Round', RBC: 'Round', BRILLIANT: 'Round',
    OVAL: 'Oval', OV: 'Oval', OL: 'Oval', PEAR: 'Pear', PS: 'Pear', PE: 'Pear', PR: 'Princess',
    EMERALD: 'Emerald', EM: 'Emerald', EC: 'Emerald', CUSHION: 'Cushion', CU: 'Cushion', CUS: 'Cushion', CB: 'Cushion',
    CMB: 'Cushion', 'CUSHION MODIFIED': 'Cushion', 'CUSHION BRILLIANT': 'Cushion', PRINCESS: 'Princess', PRN: 'Princess',
    RADIANT: 'Radiant', RA: 'Radiant', RAD: 'Radiant', 'SQ RADIANT': 'Radiant', 'SQUARE RADIANT': 'Radiant',
    MARQUISE: 'Marquise', MQ: 'Marquise', MAR: 'Marquise', HEART: 'Heart', HS: 'Heart', HT: 'Heart', HRT: 'Heart',
    ASSCHER: 'Asscher', AS: 'Asscher', ASH: 'Asscher', 'SQ EMERALD': 'Asscher', 'SQUARE EMERALD': 'Asscher'
  };
  var GRADE_CODES = { EXCELLENT: 'EX', EXC: 'EX', 'VERY GOOD': 'VG', GOOD: 'G', GD: 'G', IDEAL: 'ID', FAIR: 'F', POOR: 'P', '3EX': 'EX' };
  var FLUOR_CODES = { NONE: 'None', NON: 'None', N: 'None', NIL: 'None', FAINT: 'Faint', FNT: 'Faint', FA: 'Faint',
    'VERY SLIGHT': 'Very slight', VSL: 'Very slight', SLIGHT: 'Slight', SL: 'Slight', MEDIUM: 'Medium', MED: 'Medium',
    M: 'Medium', STRONG: 'Strong', STG: 'Strong', ST: 'Strong', S: 'Strong', 'VERY STRONG': 'Very strong', VST: 'Very strong', VSTG: 'Very strong' };
  var RANK = {
    color: 'D E F G H I J K L M N O P Q R S T U V W X Y Z'.split(' '),
    clarity: 'FL IF VVS1 VVS2 VS1 VS2 SI1 SI2 SI3 I1 I2 I3'.split(' '),
    cut: 'ID EX VG G F P'.split(' '), polish: 'ID EX VG G F P'.split(' '), symmetry: 'ID EX VG G F P'.split(' '),
    fluor: ['None', 'Faint', 'Very slight', 'Slight', 'Medium', 'Strong', 'Very strong']
  };
  var CHIP_FIELDS = [['color', 'Color'], ['clarity', 'Clarity'], ['cut', 'Cut'], ['lab', 'Lab'], ['polish', 'Polish'],
    ['symmetry', 'Symmetry'], ['fluor', 'Fluorescence'], ['type', 'Type']];
  var MORE_FIELDS = { polish: 1, symmetry: 1, fluor: 1, type: 1 };

  // ---------- small helpers ----------
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v){
    if(typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).replace(/[^0-9.\-]/g, '');
    if(!s || s === '-' || s === '.') return null;
    var n = parseFloat(s); return isFinite(n) ? n : null;
  }
  function isUrl(s){ return /^https?:\/\//i.test(String(s || '').trim()); }
  function store(k, v){ try{ if(v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); }catch(e){ return null; } }
  var money = null;
  function fmtMoney(n){
    if(n == null) return '';
    try{ money = money || new Intl.NumberFormat('en-US', { style: 'currency', currency: CONFIG.currency, maximumFractionDigits: 0 }); return money.format(n); }
    catch(e){ return CONFIG.currency + ' ' + Math.round(n).toLocaleString('en-US'); }
  }
  // photo links from Google Drive and Dropbox are turned into direct picture links
  function directPhoto(u){
    u = String(u || '').trim(); if(!isUrl(u)) return '';
    var m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/);
    if(m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1200';
    if(/dropbox\.com/.test(u)) return u.replace(/([?&])dl=0/, '$1raw=1');
    return u;
  }

  // ---------- reading the stock file ----------
  function parseCSV(text){
    text = text.replace(/^\uFEFF/, '');
    var first = text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : text.length);
    var delim = [',', ';', '\t'].sort(function(a, b){ return first.split(b).length - first.split(a).length; })[0];
    var rows = [], row = [], cell = '', q = false;
    for(var i = 0; i < text.length; i++){
      var ch = text[i];
      if(q){
        if(ch === '"'){ if(text[i + 1] === '"'){ cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if(ch === '"') q = true;
      else if(ch === delim){ row.push(cell); cell = ''; }
      else if(ch === '\n' || ch === '\r'){
        if(ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if(cell !== '' || row.length){ row.push(cell); rows.push(row); }
    return rows.map(function(r){ return r.map(function(c){ return { t: c.trim(), l: '' }; }); });
  }

  // ---------- stock from Supabase (table "diamonds"; columns such as stock_no, carat, image_url) ----------
  var DB_SKIP = { id: 1, created_at: 1, updated_at: 1, is_active: 1, extra: 1 };
  function fetchSupabase(){
    var sb = CONFIG.supabase;
    if(!sb || !sb.url || !sb.key || !window.fetch) return Promise.resolve(null);
    var all = [], size = 1000, total = -1;
    var base = sb.url.replace(/\/$/, '') + '/rest/v1/' + encodeURIComponent(sb.table) + '?select=*&order=id.asc';
    function page(){
      return fetch(base + '&limit=' + size + '&offset=' + all.length, {
        headers: { apikey: sb.key, Authorization: 'Bearer ' + sb.key, Prefer: 'count=exact' }
      }).then(function(r){
        if(!r.ok) return null; // no table yet, or not readable: use the stock file instead
        var m = /\/(\d+)\s*$/.exec(r.headers.get('Content-Range') || '');
        if(m) total = +m[1];
        return r.json().then(function(list){
          if(!Array.isArray(list)) return null;
          all = all.concat(list);
          var more = list.length > 0 && (total >= 0 ? all.length < total : list.length === size);
          return more && all.length < 20000 ? page() : all;
        });
      });
    }
    return page().then(function(list){ return list && list.length ? jsonTable(list) : null; }).catch(function(){ return null; });
  }
  function jsonTable(list){
    var sb = CONFIG.supabase, keys = [], more = [];
    var files = sb.url.replace(/\/$/, '') + '/storage/v1/object/public/' + (sb.bucket || 'diamonds') + '/';
    list.forEach(function(o){
      Object.keys(o).forEach(function(k){ if(!DB_SKIP[k] && keys.indexOf(k) < 0) keys.push(k); });
      if(o.extra && typeof o.extra === 'object') Object.keys(o.extra).forEach(function(k){ if(more.indexOf(k) < 0) more.push(k); });
    });
    var nice = function(k){ k = k.replace(/_/g, ' '); return k.charAt(0).toUpperCase() + k.slice(1); };
    var cell = function(k, v){
      // a plain file name in a photo, video or certificate column is a file in the storage bucket
      if(v != null && /^(image_url|video_url|cert_url)$/.test(k) && String(v).trim() && !/^(https?:)?\/\//i.test(String(v).trim())){
        v = files + String(v).trim().replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
      }
      return { t: v == null ? '' : String(v), l: '', v: typeof v === 'number' ? v : null };
    };
    return [keys.map(function(k){ return { t: nice(k), l: '' }; }).concat(more.map(function(k){ return { t: k, l: '' }; }))].concat(list.map(function(o){
      return keys.map(function(k){ return cell(k, o[k]); }).concat(more.map(function(k){ return cell('', o.extra ? o.extra[k] : null); }));
    }));
  }

  function loadScript(src){
    return new Promise(function(ok, fail){
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = ok; s.onerror = function(){ fail(new Error('The Excel reader did not load. Check the internet connection, or save the file as CSV.')); };
      document.head.appendChild(s);
    });
  }

  function parseXLSX(buf){
    var wb = window.XLSX.read(buf, { type: 'array', cellDates: false });
    var best = null;
    wb.SheetNames.forEach(function(name){
      if(best) return;
      var ws = wb.Sheets[name]; if(!ws || !ws['!ref']) return;
      var rg = window.XLSX.utils.decode_range(ws['!ref']), out = [];
      for(var r = rg.s.r; r <= rg.e.r; r++){
        var row = [];
        for(var c = rg.s.c; c <= rg.e.c; c++){
          var cell = ws[window.XLSX.utils.encode_cell({ r: r, c: c })];
          if(!cell){ row.push({ t: '', l: '' }); continue; }
          var t = cell.w != null ? String(cell.w) : (cell.v != null ? String(cell.v) : '');
          row.push({ t: t.trim(), l: cell.l && cell.l.Target ? String(cell.l.Target) : '', v: typeof cell.v === 'number' ? cell.v : null });
        }
        out.push(row);
      }
      if(findHeader(out) >= 0) best = out;
    });
    if(!best) throw new Error('No sheet in the file has a header row with Shape, Carat, Color or Clarity.');
    return best;
  }

  function fieldOf(header){
    var h = String(header || '').toLowerCase().replace(/[_\s]+/g, ' ').replace(/\.$/, '').trim();
    if(!h) return null;
    for(var i = 0; i < FIELDS.length; i++){ if(FIELDS[i][2].test(h)) return FIELDS[i][0]; }
    return null;
  }
  function findHeader(rows){
    for(var r = 0; r < Math.min(rows.length, 15); r++){
      var hit = 0;
      rows[r].forEach(function(c){ var f = fieldOf(c.t); if(f === 'shape' || f === 'carat' || f === 'color' || f === 'clarity' || f === 'stock') hit++; });
      if(hit >= 3) return r;
    }
    return -1;
  }

  function normShape(s){
    var u = String(s || '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
    if(!u) return '';
    if(SHAPE_CODES[u]) return SHAPE_CODES[u];
    for(var k in SHAPE_CODES){ if(k.length > 3 && u.indexOf(k) >= 0) return SHAPE_CODES[k]; }
    return u.charAt(0) + u.slice(1).toLowerCase();
  }
  function normGrade(s){ var u = String(s || '').toUpperCase().trim(); return GRADE_CODES[u] || u; }
  function normFluor(s){ var u = String(s || '').toUpperCase().replace(/\s+/g, ' ').trim(); return FLUOR_CODES[u] || (u ? u.charAt(0) + u.slice(1).toLowerCase() : ''); }

  var cols = [], extra = [], rows = [], hasPhotoColumn = false, demoMode = false, hasVideo = false, hasCert = false;

  // turns a parsed sheet into stones: { f: known fields, x: other columns, noStock: true when the row had no stock number }
  function stonesFrom(table){
    var h = findHeader(table);
    if(h < 0) throw new Error('The file needs one header row with column names such as Stock, Shape, Carat, Color and Clarity.');
    var head = table[h].map(function(c){ return c.t; }), map = [], used = {};
    var guess = head.map(fieldOf);
    // a bare "Cert" or "Certificate" column next to a "Report No" or "Cert No" column holds the lab name
    var bare = function(n){ return /^cert(ificate)?\.?$/i.test(String(n || '').trim()); };
    var numberCol = head.some(function(n, i){ return guess[i] === 'certno' && !bare(n); });
    head.forEach(function(name, i){
      var f = guess[i];
      if(f === 'certno' && bare(name) && numberCol) f = 'lab';
      if(f && !used[f]){ used[f] = 1; map[i] = { f: f, name: name }; }
      else if(name){ map[i] = { f: null, name: name }; }
    });
    var out = [];
    for(var r = h + 1; r < table.length; r++){
      var line = table[r]; if(!line || !line.some(function(c){ return c && c.t; })) continue;
      var f = {}, x = {}, links = {};
      line.forEach(function(c, i){
        var m = map[i]; if(!m || !c) return;
        var val = c.t, link = c.l;
        if(m.f){
          if(m.f === 'image' || m.f === 'video' || m.f === 'certurl'){ f[m.f] = link || (isUrl(val) ? val : ''); }
          else if(NUMERIC[m.f]){ f[m.f] = c.v != null && !/%/.test(val) ? c.v : num(val); if(link) links[m.f] = link; }
          else { f[m.f] = val; if(link) links[m.f] = link; }
        } else if(val || link){ x[m.name] = val || link; }
      });
      if(f.certno && isUrl(f.certno)){ if(!f.certurl) f.certurl = f.certno; f.certno = ''; }
      if(!f.certurl && links.certno) f.certurl = links.certno;
      if(!f.image && links.stock && /\.(jpe?g|png|webp)(\?|$)/i.test(links.stock)) f.image = links.stock;
      f.shape = normShape(f.shape);
      ['color', 'clarity'].forEach(function(k){ if(f[k]) f[k] = String(f[k]).toUpperCase().replace(/\s+/g, ' ').trim(); });
      ['cut', 'polish', 'symmetry'].forEach(function(k){ if(f[k]) f[k] = normGrade(f[k]); });
      if(f.fluor) f.fluor = normFluor(f.fluor);
      if(f.lab) f.lab = String(f.lab).toUpperCase().trim();
      // an IGI report number with no report link: link to IGI's own page, where anyone can check the number
      var igi = !f.certurl && !!f.certno && f.lab === 'IGI';
      if(igi) f.certurl = CONFIG.igiCheck;
      var noStock = !f.stock;
      if(noStock) f.stock = 'Row ' + (r - h);
      out.push({ id: out.length, f: f, x: x, noStock: noStock, igi: igi });
    }
    // a column called "Cert" or "Certificate" often holds the lab name (IGI, GIA...), not a number
    if(!used.lab && used.certno){
      var filled = out.filter(function(o){ return o.f.certno; }), labLike = filled.filter(function(o){ return /^[A-Z]{2,5}$/i.test(o.f.certno); });
      if(filled.length && labLike.length / filled.length >= 0.7){ out.forEach(function(o){ if(o.f.certno){ o.f.lab = String(o.f.certno).toUpperCase(); o.f.certno = ''; } }); }
    }
    return { stones: out, used: used };
  }
  function build(table){
    var res = stonesFrom(table);
    hasPhotoColumn = !!res.used.image;
    rows = res.stones;
    // a fancy coloured stone has no D-Z grade: show its fancy colour (Green, Pink...) as its colour
    rows.forEach(function(o){
      if(o.f.color) return;
      var fc = o.x['Fancy Color'] || o.x['Fancy Colour'] || o.x['Fancy color'] || o.x['Fancy colour'];
      if(fc){ fc = String(fc).trim(); o.f.color = fc.charAt(0).toUpperCase() + fc.slice(1).toLowerCase(); }
    });
    hasVideo = rows.some(function(o){ return o.f.video; });
    hasCert = rows.some(function(o){ return o.f.certurl; });
    var present = {};
    rows.forEach(function(o){ for(var k in o.f){ if(o.f[k] !== '' && o.f[k] != null) present[k] = 1; } });
    if(!CONFIG.showPrices){ delete present.price; delete present.pricect; delete present.rap; delete present.discount; }
    cols = TABLE_ORDER.filter(function(k){ return present[k]; });
    var seen = {};
    extra = [];
    rows.forEach(function(o){ for(var k in o.x){ if(!seen[k]){ seen[k] = 1; extra.push(k); } } });
  }

  // ---------- filters and their state (kept in the page address, so a filtered list can be shared) ----------
  var S = { shapes: {}, chips: {}, cmin: null, cmax: null, pmin: null, pmax: null, q: '', sort: 'carat', dir: 1, view: 'table' };
  var page = 1, selected = {};

  function readHash(){
    var h = location.hash.replace(/^#/, ''); if(!h) return;
    h.split('&').forEach(function(p){
      var kv = p.split('='), k = decodeURIComponent(kv[0] || ''), v = decodeURIComponent(kv[1] || '');
      if(k === 'view' && (v === 'grid' || v === 'table')) S.view = v;
      else if(k === 'shape') v.split(',').forEach(function(s){ if(s) S.shapes[s] = 1; });
      else if(k === 'carat'){ var c = v.split('-'); S.cmin = num(c[0]); S.cmax = num(c[1]); }
      else if(k === 'price'){ var pr = v.split('-'); S.pmin = num(pr[0]); S.pmax = num(pr[1]); }
      else if(k === 'q') S.q = v;
      else if(k === 'sort'){ var so = v.split('.'); S.sort = so[0] || 'carat'; S.dir = so[1] === 'desc' ? -1 : 1; }
      else if(LABEL[k]){ S.chips[k] = {}; v.split(',').forEach(function(s){ if(s) S.chips[k][s] = 1; }); }
    });
  }
  function writeHash(){
    var p = [];
    if(S.view !== 'table') p.push('view=' + S.view);
    var sh = Object.keys(S.shapes); if(sh.length) p.push('shape=' + encodeURIComponent(sh.join(',')));
    if(S.cmin != null || S.cmax != null) p.push('carat=' + (S.cmin != null ? S.cmin : '') + '-' + (S.cmax != null ? S.cmax : ''));
    if(S.pmin != null || S.pmax != null) p.push('price=' + (S.pmin != null ? S.pmin : '') + '-' + (S.pmax != null ? S.pmax : ''));
    for(var k in S.chips){ var v = Object.keys(S.chips[k]); if(v.length) p.push(k + '=' + encodeURIComponent(v.join(','))); }
    if(S.q) p.push('q=' + encodeURIComponent(S.q));
    if(S.sort !== 'carat' || S.dir !== 1) p.push('sort=' + S.sort + (S.dir < 0 ? '.desc' : ''));
    var url = location.pathname + location.search + (p.length ? '#' + p.join('&') : '');
    try{ history.replaceState(null, '', url); }catch(e){}
  }

  function rankOf(k, v){ var r = RANK[k] ? RANK[k].indexOf(v) : -1; return r < 0 ? 999 : r; }
  function values(k){
    var set = {};
    rows.forEach(function(o){ var v = o.f[k]; if(v !== '' && v != null) set[v] = (set[v] || 0) + 1; });
    return Object.keys(set).sort(function(a, b){ return (rankOf(k, a) - rankOf(k, b)) || (a < b ? -1 : a > b ? 1 : 0); });
  }

  function matches(o){
    var f = o.f, k;
    if(Object.keys(S.shapes).length && !S.shapes[f.shape]) return false;
    if(S.cmin != null && !(f.carat >= S.cmin)) return false;
    if(S.cmax != null && !(f.carat <= S.cmax)) return false;
    if(S.pmin != null && !(f.price >= S.pmin)) return false;
    if(S.pmax != null && !(f.price <= S.pmax)) return false;
    for(k in S.chips){ var want = S.chips[k]; if(Object.keys(want).length && !want[f[k]]) return false; }
    if(S.q){
      var q = S.q.toLowerCase(), hay = [];
      for(k in f){ if(f[k] != null && k !== 'image' && k !== 'video' && k !== 'certurl') hay.push(String(f[k])); }
      for(k in o.x) hay.push(String(o.x[k]));
      if(hay.join(' ').toLowerCase().indexOf(q) < 0) return false;
    }
    return true;
  }
  function cmp(a, b){
    var k = S.sort, va = a.f[k], vb = b.f[k];
    var ea = va === '' || va == null, eb = vb === '' || vb == null;
    if(ea || eb) return ea === eb ? a.id - b.id : (ea ? 1 : -1); // empty values always last
    var r;
    if(NUMERIC[k]) r = va - vb;
    else if(RANK[k]) r = rankOf(k, va) - rankOf(k, vb) || String(va).localeCompare(String(vb));
    else r = String(va).localeCompare(String(vb), 'en', { numeric: true });
    return r * S.dir || a.id - b.id;
  }

  // ---------- pictures ----------
  function photoUrl(o){
    if(o.f.image) return directPhoto(o.f.image);
    if(!hasPhotoColumn && !demoMode && o.f.stock && !/^Row \d+$/.test(o.f.stock)) return CONFIG.photoFolder + encodeURIComponent(o.f.stock) + '.jpg';
    return '';
  }
  function pictureHtml(o, cls){
    var u = photoUrl(o), sh = window.CFL_SHAPE_SVG ? window.CFL_SHAPE_SVG(o.f.shape) : '';
    var alt = [o.f.carat != null ? o.f.carat + ' carat' : '', o.f.shape, 'diamond', o.f.stock].filter(Boolean).join(' ');
    return '<span class="' + cls + (u ? ' has-photo' : '') + '">' + sh +
      (u ? '<img src="' + esc(u) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async" onerror="this.parentNode.classList.remove(\'has-photo\');this.remove()">' : '') + '</span>';
  }

  // ---------- rendering ----------
  function cellText(k, v){
    if(v === '' || v == null) return '';
    if(MONEY[k]) return fmtMoney(v);
    if(k === 'carat') return Number(v).toFixed(2);
    if(k === 'discount') return Number(v).toFixed(2) + '%';
    if(k === 'depth' || k === 'table') return Number(v).toFixed(1);
    if(k === 'ratio') return Number(v).toFixed(2);
    return String(v);
  }
  function titleOf(o){ return [o.f.carat != null ? Number(o.f.carat).toFixed(2) + ' ct' : '', o.f.shape].filter(Boolean).join(' ') || o.f.stock; }

  function renderShapes(){
    var have = values('shape');
    if(!have.length){ $('dpShapes').hidden = true; return; }
    var known = (window.CFL_SHAPES || []).filter(function(s){ return have.indexOf(s) >= 0; });
    var other = have.filter(function(s){ return known.indexOf(s) < 0; });
    $('dpShapes').innerHTML = known.concat(other).map(function(s){
      return '<button type="button" class="dp-shape" data-shape="' + esc(s) + '" aria-pressed="' + (S.shapes[s] ? 'true' : 'false') + '">' +
        (window.CFL_SHAPE_HAS && window.CFL_SHAPE_HAS(s) ? window.CFL_SHAPE_SVG(s)
          : '<svg class="dshape" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/></svg>') +
        '<span>' + esc(s) + '</span></button>';
    }).join('');
  }

  function renderChips(){
    var html = '', more = '';
    CHIP_FIELDS.forEach(function(cf){
      var k = cf[0], vals = values(k);
      if(vals.length < 2 && !(S.chips[k] && Object.keys(S.chips[k]).length)) return;
      var group = '<div class="dp-f" role="group" aria-label="' + cf[1] + '"><span class="dp-fl">' + cf[1] + '</span><div class="dp-chips">' +
        vals.map(function(v){ var on = S.chips[k] && S.chips[k][v];
          return '<button type="button" class="dp-chip" data-k="' + k + '" data-v="' + esc(v) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(v) + '</button>'; }).join('') +
        '</div></div>';
      if(MORE_FIELDS[k]) more += group; else html += group;
    });
    $('dpChips').innerHTML = html;
    $('dpMoreFilters').innerHTML = more;
    $('dpMoreWrap').hidden = !more;
    $('fPrice').hidden = !(cols.indexOf('price') >= 0);
  }

  function sortOptions(){
    var opts = [['carat', 'Carat'], ['price', 'Price'], ['color', 'Color'], ['clarity', 'Clarity'], ['cut', 'Cut'], ['shape', 'Shape'], ['stock', 'Stock no']]
      .filter(function(o){ return cols.indexOf(o[0]) >= 0; });
    var cur = S.sort + (S.dir < 0 ? '.desc' : '');
    $('dpSort').innerHTML = opts.map(function(o){
      var asc = o[0] + '', desc = o[0] + '.desc';
      var up = NUMERIC[o[0]] ? ' (low to high)' : (RANK[o[0]] ? ' (best first)' : ' (A to Z)');
      var dn = NUMERIC[o[0]] ? ' (high to low)' : (RANK[o[0]] ? ' (best last)' : ' (Z to A)');
      return '<option value="' + asc + '"' + (cur === asc ? ' selected' : '') + '>' + o[1] + up + '</option>' +
        '<option value="' + desc + '"' + (cur === desc ? ' selected' : '') + '>' + o[1] + dn + '</option>';
    }).join('');
  }

  var list = [];
  function render(){
    list = rows.filter(matches).sort(cmp);
    var shown = Math.min(list.length, page * CONFIG.pageSize);
    $('dpCount').textContent = list.length === rows.length ? rows.length + (rows.length === 1 ? ' diamond' : ' diamonds')
      : list.length + ' of ' + rows.length + ' diamonds';
    $('dpEmpty').hidden = list.length > 0;
    if(!list.length){
      $('dpEmpty').innerHTML = '<p>No diamonds match these filters.</p><button type="button" class="dp-btn" data-act="reset">Clear filters</button>';
    }
    document.querySelectorAll('.dp-view button').forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-view') === S.view ? 'true' : 'false'); });
    $('dpTableWrap').hidden = S.view !== 'table' || !list.length;
    $('dpGrid').hidden = S.view !== 'grid' || !list.length;
    var slice = list.slice(0, shown);
    if(S.view === 'table') renderTable(slice); else renderGrid(slice);
    var n = activeCount();
    $('dpFBtn').textContent = (isPhone() ? 'Sort & filter' : 'Filters') + (n ? ' (' + n + ')' : '');
    $('dpShowN').textContent = list.length ? 'Show ' + list.length + (list.length === 1 ? ' diamond' : ' diamonds') : 'No diamonds match';
    $('dpMore').hidden = shown >= list.length;
    $('dpMore').textContent = 'Show ' + Math.min(CONFIG.pageSize, list.length - shown) + ' more';
    renderSel();
    writeHash();
  }

  function renderTable(slice){
    var sortMark = function(k){ return S.sort === k ? (S.dir > 0 ? ' ▲' : ' ▼') : ''; };
    var head = '<thead><tr><th class="c-sel" scope="col"><input type="checkbox" class="dp-check dp-allcheck" aria-label="Select all ' + list.length + ' diamonds in the list"></th><th class="c-pic" scope="col"><span class="sr">Photo</span></th>' +
      cols.map(function(k){
        var cls = (NUMERIC[k] ? 'num ' : '') + (k === 'stock' ? 'c-stock' : '');
        return '<th scope="col" class="' + cls + '" aria-sort="' + (S.sort === k ? (S.dir > 0 ? 'ascending' : 'descending') : 'none') + '">' +
          '<button type="button" class="dp-sortbtn" data-sort="' + k + '">' + esc(LABEL[k]) + sortMark(k) + '</button></th>';
      }).join('') +
      extra.map(function(n){ return '<th scope="col">' + esc(n) + '</th>'; }).join('') +
      (hasVideo ? '<th scope="col" class="c-media">Video</th>' : '') + (hasCert ? '<th scope="col" class="c-media">Report</th>' : '') +
      '<th scope="col" class="c-media">In a ring</th></tr></thead>';
    var body = '<tbody>' + slice.map(function(o){
      var on = !!selected[o.id];
      return '<tr data-id="' + o.id + '"' + (on ? ' class="is-sel"' : '') + '>' +
        '<td class="c-sel"><input type="checkbox" class="dp-check" data-id="' + o.id + '" aria-label="Select ' + esc(o.f.stock) + '"' + (on ? ' checked' : '') + '></td>' +
        '<td class="c-pic">' + pictureHtml(o, 'dp-thumb') + '</td>' +
        cols.map(function(k){
          var v = cellText(k, o.f[k]);
          if(k === 'stock') return '<td class="c-stock"><button type="button" class="dp-open" data-id="' + o.id + '">' + esc(v) + '</button></td>';
          return '<td' + (NUMERIC[k] ? ' class="num"' : '') + '>' + esc(v) + '</td>';
        }).join('') +
        extra.map(function(n){ var v = o.x[n] || ''; return '<td>' + (isUrl(v) ? '<a href="' + esc(v) + '" target="_blank" rel="noopener">Open</a>' : esc(v)) + '</td>'; }).join('') +
        (hasVideo ? '<td class="c-media">' + (o.f.video ? '<a href="' + esc(o.f.video) + '" target="_blank" rel="noopener">Watch</a>' : '') + '</td>' : '') +
        (hasCert ? '<td class="c-media">' + (o.f.certurl ? '<a href="' + esc(o.f.certurl) + '" target="_blank" rel="noopener"' + (o.igi ? ' aria-label="Check IGI report ' + esc(o.f.certno) + ' on IGI\'s website">Check on IGI' : '>View') + '</a>' : '') + '</td>' : '') +
        '<td class="c-media"><button type="button" class="dp-linkbtn" data-ring="' + o.id + '" aria-label="See ' + esc(o.f.stock) + ' in a ring">See</button></td></tr>';
    }).join('') + '</tbody>';
    $('dpTable').innerHTML = '<caption class="sr">Diamonds in stock</caption>' + head + body;
  }

  function spec(label, v){ return v === '' || v == null ? '' : '<div><dt>' + label + '</dt><dd>' + esc(v) + '</dd></div>'; }
  function renderGrid(slice){
    $('dpGrid').innerHTML = slice.map(function(o){
      var f = o.f, on = !!selected[o.id];
      var price = cols.indexOf('price') >= 0 ? (f.price != null && f.price !== '' ? fmtMoney(f.price) : 'Price on request') : '';
      return '<article class="dp-tile' + (on ? ' is-sel' : '') + '" data-id="' + o.id + '">' +
        '<button type="button" class="dp-tile-pic dp-open" data-id="' + o.id + '" aria-label="Open ' + esc(titleOf(o)) + ', stock ' + esc(f.stock) + '">' + pictureHtml(o, 'dp-photo') +
        (f.video ? '<span class="dp-badge">Video</span>' : '') + '</button>' +
        '<div class="dp-tile-body"><p class="dp-stock">' + esc(f.stock) + '</p><h2 class="dp-name">' + esc(titleOf(o)) + '</h2>' +
        '<dl class="dp-specs">' + spec('Color', f.color) + spec('Clarity', f.clarity) + spec('Cut', f.cut) + spec('Lab', f.lab) + '</dl>' +
        (price ? '<p class="dp-price">' + esc(price) + '</p>' : '') +
        '<div class="dp-tile-foot"><label class="dp-pick"><input type="checkbox" class="dp-check" data-id="' + o.id + '"' + (on ? ' checked' : '') + '> Select</label>' +
        '<button type="button" class="dp-ringbtn" data-ring="' + o.id + '">' + RING_ICON + 'See it in a ring</button></div></div></article>';
    }).join('');
  }

  // ---------- selection and WhatsApp enquiry ----------
  function line(o){
    var f = o.f;
    return [f.stock, titleOf(o), f.color, f.clarity, f.cut, f.lab, f.certno ? 'report ' + f.certno : ''].filter(Boolean).join(', ');
  }
  function enquiryText(items, extra){
    var head = 'Hi ' + CONFIG.brand + ', I would like to know more about ' + (items.length > 1 ? 'these ' + items.length + ' diamonds' : 'this diamond') + ':\n', text;
    if(items.length <= 20){
      text = head + items.map(function(o, i){ return (items.length > 1 ? (i + 1) + '. ' : '') + line(o); }).join('\n') + (extra ? '\n' + extra : '');
    } else {
      // a long selection goes as stock numbers only, so the message stays short enough for WhatsApp
      var nums = [], len = head.length + 16, rest = 0;
      for(var i = 0; i < items.length; i++){
        var s = String(items[i].f.stock);
        if(len + s.length + 2 > 1500){ rest = items.length - i; break; }
        nums.push(s); len += s.length + 2;
      }
      text = head + 'Stock numbers: ' + nums.join(', ') + (rest ? ', and ' + rest + ' more. I can send you the full list.' : '.');
    }
    return text;
  }
  function waLink(items, extra){ return 'https://wa.me/' + CONFIG.whatsapp + '?text=' + encodeURIComponent(enquiryText(items, extra)); }
  // the same enquiry by email, for buyers who would rather write than use WhatsApp
  function mailLink(items, extra){
    var subject = 'Stone enquiry: ' + (items.length === 1 ? items[0].f.stock : items.length + ' stones');
    return 'mailto:' + CONFIG.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(enquiryText(items, extra));
  }
  // selected stones in the order the customer sees them, then any that the filters now hide
  function selectedItems(){
    var seen = {}, out = [];
    list.forEach(function(o){ if(selected[o.id]){ out.push(o); seen[o.id] = 1; } });
    rows.forEach(function(o){ if(selected[o.id] && !seen[o.id]) out.push(o); });
    return out;
  }
  // the "Select all" boxes follow the stones in the current list
  function syncAll(){
    var n = list.length, k = 0;
    for(var i = 0; i < n; i++){ if(selected[list[i].id]) k++; }
    document.querySelectorAll('.dp-allcheck').forEach(function(c){ c.checked = n > 0 && k === n; c.indeterminate = k > 0 && k < n; });
    $('dpListHead').hidden = n === 0;
    $('dpAllText').textContent = n > 0 && k === n ? 'All ' + n + ' selected' : 'Select all ' + n;
  }
  function setMany(ids, on){
    ids.forEach(function(id){ if(on) selected[id] = 1; else delete selected[id]; });
    document.querySelectorAll('.dp-tile[data-id], tr[data-id]').forEach(function(el){ el.classList.toggle('is-sel', !!selected[el.getAttribute('data-id')]); });
    document.querySelectorAll('.dp-check[data-id]').forEach(function(c){ c.checked = !!selected[c.getAttribute('data-id')]; });
    renderSel();
  }
  function renderSel(){
    var ids = Object.keys(selected), bar = $('dpSel');
    bar.hidden = !ids.length;
    if(list) syncAll();
    if(!ids.length) return;
    var items = selectedItems();
    $('dpSelCount').textContent = items.length + (items.length === 1 ? ' stone selected' : ' stones selected');
    $('dpSelWa').href = waLink(items);
    $('dpSelMail').href = mailLink(items);
  }
  function toggle(id, on){
    if(on) selected[id] = 1; else delete selected[id];
    document.querySelectorAll('[data-id="' + id + '"].dp-tile, tr[data-id="' + id + '"]').forEach(function(el){ el.classList.toggle('is-sel', !!on); });
    document.querySelectorAll('.dp-check[data-id="' + id + '"]').forEach(function(c){ c.checked = !!on; });
    renderSel();
  }

  // ---------- detail view ----------
  var RING_SETTINGS = [['solitaire', 'Solitaire'], ['halo', 'Halo'], ['hidden', 'Hidden halo'], ['pave', 'Pavé band'], ['three', 'Three stone'], ['bezel', 'Bezel']];
  var RING_METALS = [['yellow', 'Yellow gold', '#e9c27c'], ['white', 'White gold', '#e4e4e1'], ['rose', 'Rose gold', '#efb39b'], ['platinum', 'Platinum', '#cfcfcb']];
  var RING_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="12.5" r="5.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7.6 4.2h4.8L14 6l-4 3.2L6 6z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  var ring = { mod: null, view: null, id: null,
    set: (function(v){ return RING_SETTINGS.some(function(r){ return r[0] === v; }) ? v : 'solitaire'; })(store('cfl-ring-set')),
    metal: (function(v){ return RING_METALS.some(function(r){ return r[0] === v; }) ? v : 'yellow'; })(store('cfl-ring-metal')) };
  function nameOf(list, k){ for(var i = 0; i < list.length; i++){ if(list[i][0] === k) return list[i][1]; } return list[0][1]; }
  function ringNote(){
    var set = nameOf(RING_SETTINGS, ring.set).toLowerCase();
    return 'I would like it in a ' + set + (/ring|band/.test(set) ? '' : ' ring') + ' in ' + nameOf(RING_METALS, ring.metal).toLowerCase() + '.';
  }
  function ringModule(){
    // loaded only when someone opens the ring view; import() is wrapped so older browsers still read this file
    if(!ring.mod){
      try{ ring.mod = (new Function('u', 'return import(u)'))(new URL(CONFIG.ringViewer, document.baseURI).href); }
      catch(e){ ring.mod = Promise.reject(e); }
      ring.mod.catch(function(){ ring.mod = null; });
    }
    return ring.mod;
  }
  // the stone as the 3D view needs it: a fancy colour goes with its intensity and overtone ("Vivid Green", "Intense Yellowish Pink")
  function ringFields(o){
    var f = {}, k, fancy = '', inten = '', over = '';
    for(k in o.f) f[k] = o.f[k];
    for(k in o.x){
      var v = String(o.x[k] == null ? '' : o.x[k]).trim(); if(!v) continue;
      if(/intens/i.test(k)) inten = v;
      else if(/overtone/i.test(k)) over = v;
      else if(/fancy/i.test(k) && /colou?r/i.test(k)) fancy = v;
    }
    if(fancy) f.color = [inten, over, fancy].filter(Boolean).join(' ');
    return f;
  }
  function ringSizeText(v){
    var st = v && v.stone; if(!st) return '';
    var mm = function(n){ return n.toFixed(2).replace(/\.?0+$/, ''); };
    var size = st.key === 'round' || st.key === 'portuguese' ? mm(st.W) + ' mm across' : mm(st.L) + ' × ' + mm(st.W) + ' mm';
    return (st.measured ? 'Drawn to this stone\u2019s size, ' : 'Size worked out from the carat weight, about ') + size +
      (st.given === 'other' ? ', with the shape drawn as ' + st.key : '') + ', on a size 6.5 (US) band.';
  }
  function updateRingUi(o){
    var dlg = $('dpDialog');
    dlg.querySelectorAll('[data-ring-set]').forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-ring-set') === ring.set ? 'true' : 'false'); });
    dlg.querySelectorAll('[data-ring-metal]').forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-ring-metal') === ring.metal ? 'true' : 'false'); });
    var wa = dlg.querySelector('.dp-dlg-wa'), showing = !!dlg.querySelector('.dp-media[data-show="ring"]');
    if(wa && o){
      wa.href = waLink([o], showing ? ringNote() : '');
      wa.textContent = showing ? 'Ask about this ring on WhatsApp' : 'Ask about this stone on WhatsApp';
    }
    var size = dlg.querySelector('.dp-ring-size');
    if(size) size.textContent = ringSizeText(ring.view);
  }
  function showRing(o){
    var box = $('dpDialog').querySelector('.dp-media-ring');
    if(!box || (ring.view && ring.id === o.id)) return;
    hideRing();
    ring.id = o.id;
    box.innerHTML = '<p class="dp-ring-wait">Making the ring…</p>';
    ringModule().then(function(m){
      if(ring.id !== o.id || !box.isConnected) return; // the buyer has moved on
      box.innerHTML = '';
      try{ ring.view = m.mountRing(box, ringFields(o), { setting: ring.set, metal: ring.metal }); }
      catch(e){ box.innerHTML = '<p class="dp-ring-wait">This browser cannot show the 3D ring. The photo and video tabs still work.</p>'; return; }
      updateRingUi(o);
    }, function(){
      if(ring.id === o.id) box.innerHTML = '<p class="dp-ring-wait">The 3D ring could not load. Check the connection and open this tab again.</p>';
    });
  }
  function hideRing(){
    if(ring.view){ try{ ring.view.dispose(); }catch(e){} }
    ring.view = null; ring.id = null;
  }
  function showMedia(which){
    var dlg = $('dpDialog'), box = dlg.querySelector('.dp-media'); if(!box) return;
    var id = +box.getAttribute('data-id'), o = rows[id];
    box.setAttribute('data-show', which);
    dlg.querySelectorAll('.dp-media-tabs button').forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-media') === which ? 'true' : 'false'); });
    var ui = dlg.querySelector('.dp-ring-ui'); if(ui) ui.hidden = which !== 'ring';
    var v = dlg.querySelector('.dp-media-video video'); if(v && which !== 'video') v.pause();
    if(which === 'ring') showRing(o); else hideRing();
    updateRingUi(o);
  }

  function openDetail(id, view){
    var o = rows[id]; if(!o) return;
    hideRing();
    var f = o.f, dlg = $('dpDialog'), media = '';
    var photo = photoUrl(o);
    var vid = '';
    if(f.video){
      vid = /\.(mp4|webm|mov)(\?|$)/i.test(f.video)
        ? '<video src="' + esc(f.video) + '" controls playsinline muted loop></video>'
        : '<iframe src="' + esc(f.video) + '" title="Video of ' + esc(titleOf(o)) + '" loading="lazy" allowfullscreen></iframe>';
    }
    media = '<div class="dp-media-tabs" role="group" aria-label="Photo, video or ring">' +
      '<button type="button" data-media="photo" aria-pressed="true">Photo</button>' +
      (f.video ? '<button type="button" data-media="video" aria-pressed="false">Video</button>' : '') +
      '<button type="button" data-media="ring" aria-pressed="false">In a ring</button></div>' +
      '<div class="dp-media" data-show="photo" data-id="' + o.id + '"><div class="dp-media-photo">' + pictureHtml(o, 'dp-big') + '</div>' +
      (f.video ? '<div class="dp-media-video">' + vid + '</div>' : '') +
      '<div class="dp-media-ring"></div></div>' +
      '<div class="dp-ring-ui" hidden>' +
        '<div class="dp-ring-row" role="group" aria-label="Setting"><span class="dp-fl">Setting</span><div class="dp-chips">' +
          RING_SETTINGS.map(function(r){ return '<button type="button" class="dp-chip" data-ring-set="' + r[0] + '" aria-pressed="false">' + r[1] + '</button>'; }).join('') +
        '</div></div>' +
        '<div class="dp-ring-row" role="group" aria-label="Metal"><span class="dp-fl">Metal</span><div class="dp-chips">' +
          RING_METALS.map(function(r){ return '<button type="button" class="dp-chip dp-metal" data-ring-metal="' + r[0] + '" aria-pressed="false"><span class="dp-swatch" style="background:' + r[2] + '"></span>' + r[1] + '</button>'; }).join('') +
        '</div></div>' +
        '<p class="dp-ring-note">Drag to turn the ring, pinch or scroll to zoom. <span class="dp-ring-size"></span> A guide to the look: the finished ring can differ.</p>' +
      '</div>';
    var specs = cols.filter(function(k){ return k !== 'stock'; }).map(function(k){ return spec(LABEL[k], cellText(k, f[k])); }).join('') +
      extra.map(function(n){ var v = o.x[n]; return v && !isUrl(v) ? spec(n, v) : ''; }).join('');
    var links = [];
    if(f.certurl) links.push('<a href="' + esc(f.certurl) + '" target="_blank" rel="noopener">' + (o.igi ? 'Check report ' + esc(f.certno) + ' on IGI\u2019s website' : 'View report') + '</a>');
    links.push('<a href="' + esc(mailLink([o])) + '">Ask about this stone by email</a>');
    if(f.video) links.push('<a href="' + esc(f.video) + '" target="_blank" rel="noopener">Open video in a new tab</a>');
    if(photo && isUrl(f.image)) links.push('<a href="' + esc(f.image) + '" target="_blank" rel="noopener">Open photo in a new tab</a>');
    dlg.innerHTML = '<div class="dp-dlg"><button type="button" class="dp-close" data-act="close" aria-label="Close">×</button>' +
      '<div class="dp-dlg-media">' + media + '</div>' +
      '<div class="dp-dlg-info"><p class="dp-stock">Stock ' + esc(f.stock) + '</p><h2 class="dp-dlg-title">' + esc(titleOf(o)) + '</h2>' +
      (cols.indexOf('price') >= 0 ? '<p class="dp-dlg-price">' + esc(f.price != null && f.price !== '' ? fmtMoney(f.price) : 'Price on request') + '</p>' : '') +
      '<dl class="dp-dlg-specs">' + specs + '</dl>' +
      (links.length ? '<p class="dp-dlg-links">' + links.join('') + '</p>' : '') +
      '<div class="dp-dlg-actions"><a class="dp-btn dp-wa dp-dlg-wa" href="' + esc(waLink([o])) + '" target="_blank" rel="noopener">Ask about this stone on WhatsApp</a>' +
      '<button type="button" class="dp-btn dp-ghost" data-act="pick" data-id="' + o.id + '">' + (selected[o.id] ? 'Remove from selection' : 'Add to selection') + '</button></div>' +
      '</div></div>';
    if(dlg.showModal){ if(!dlg.open) dlg.showModal(); } else { dlg.setAttribute('open', ''); }
    if(view === 'ring') showMedia('ring'); else updateRingUi(o);
    var c = dlg.querySelector('.dp-close'); if(c) c.focus();
  }
  function closeDetail(){
    var dlg = $('dpDialog');
    hideRing();
    var v = dlg.querySelector('video'); if(v) v.pause();
    var fr = dlg.querySelector('iframe'); if(fr) fr.src = 'about:blank';
    if(dlg.close && dlg.open) dlg.close(); else dlg.removeAttribute('open');
  }

  // ---------- download the filtered list ----------
  function download(items, name){
    items = items || list;
    var heads = cols.map(function(k){ return LABEL[k]; }).concat(extra, ['Photo', 'Video', 'Report link']);
    var q = function(s){ s = String(s == null ? '' : s); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = [heads.map(q).join(',')].concat(items.map(function(o){
      return cols.map(function(k){ return q(o.f[k] != null ? o.f[k] : ''); }).concat(extra.map(function(n){ return q(o.x[n] || ''); }),
        [q(o.f.image || ''), q(o.f.video || ''), q(o.f.certurl || '')]).join(',');
    }));
    var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = CONFIG.brand + (name || '-diamonds') + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- events ----------
  var qTimer = null;
  function wire(){
    $('dpShapes').addEventListener('click', function(e){
      var b = e.target.closest('.dp-shape'); if(!b) return;
      var s = b.getAttribute('data-shape');
      if(S.shapes[s]) delete S.shapes[s]; else S.shapes[s] = 1;
      b.setAttribute('aria-pressed', S.shapes[s] ? 'true' : 'false'); page = 1; render();
    });
    document.querySelector('.dp-filters').addEventListener('click', function(e){
      var b = e.target.closest('.dp-chip'); if(!b) return;
      var k = b.getAttribute('data-k'), v = b.getAttribute('data-v');
      S.chips[k] = S.chips[k] || {};
      if(S.chips[k][v]) delete S.chips[k][v]; else S.chips[k][v] = 1;
      b.setAttribute('aria-pressed', S.chips[k][v] ? 'true' : 'false'); page = 1; render();
    });
    [['cMin', 'cmin'], ['cMax', 'cmax'], ['pMin', 'pmin'], ['pMax', 'pmax']].forEach(function(p){
      var el = $(p[0]); if(!el) return;
      if(S[p[1]] != null) el.value = S[p[1]];
      el.addEventListener('input', function(){ S[p[1]] = num(el.value); page = 1; clearTimeout(qTimer); qTimer = setTimeout(render, 250); });
    });
    var q = $('dpQ'); q.value = S.q;
    q.addEventListener('input', function(){ S.q = q.value.trim(); page = 1; clearTimeout(qTimer); qTimer = setTimeout(render, 200); });
    $('dpSort').addEventListener('change', function(){ var v = this.value.split('.'); S.sort = v[0]; S.dir = v[1] === 'desc' ? -1 : 1; page = 1; render(); });
    document.querySelector('.dp-view').addEventListener('click', function(e){
      var b = e.target.closest('button[data-view]'); if(!b) return;
      S.view = b.getAttribute('data-view'); store('cfl-view', S.view); render();
    });
    $('dpMore').addEventListener('click', function(){ page++; render(); });
    $('dpCsv').addEventListener('click', function(){ download(); });
    document.addEventListener('change', function(e){
      var c = e.target.closest('.dp-allcheck'); if(!c) return;
      setMany(list.map(function(o){ return String(o.id); }), c.checked);
    });
    document.addEventListener('click', function(e){
      var t = e.target;
      if(t.closest('[data-act="reset"]')){ reset(); return; }
      if(t.closest('[data-act="openfilters"]')){ openFilters(); return; }
      if(t.closest('[data-act="closefilters"]')){ closeFilters(); return; }
      var sb = t.closest('.dp-sortbtn');
      if(sb){ var k = sb.getAttribute('data-sort'); if(S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = 1; } sortOptions(); render(); return; }
      var rb = t.closest('[data-ring]'); if(rb){ openDetail(+rb.getAttribute('data-ring'), 'ring'); return; }
      var op = t.closest('.dp-open'); if(op){ openDetail(+op.getAttribute('data-id')); return; }
      var rs = t.closest('[data-ring-set]');
      if(rs){ ring.set = rs.getAttribute('data-ring-set'); store('cfl-ring-set', ring.set); if(ring.view) ring.view.set({ setting: ring.set }); updateRingUi(rows[ring.id]); return; }
      var rm = t.closest('[data-ring-metal]');
      if(rm){ ring.metal = rm.getAttribute('data-ring-metal'); store('cfl-ring-metal', ring.metal); if(ring.view) ring.view.set({ metal: ring.metal }); updateRingUi(rows[ring.id]); return; }
      if(t.closest('[data-act="close"]')){ closeDetail(); return; }
      var pk = t.closest('[data-act="pick"]');
      if(pk){ var id = +pk.getAttribute('data-id'); toggle(id, !selected[id]); pk.textContent = selected[id] ? 'Remove from selection' : 'Add to selection'; return; }
      var mt = t.closest('[data-media]');
      if(mt){ showMedia(mt.getAttribute('data-media')); return; }
      if(t.closest('[data-act="clearsel"]')){ setMany(Object.keys(selected), false); return; }
      if(t.closest('[data-act="downloadsel"]')){ download(selectedItems(), '-selected-diamonds'); return; }
      var row = t.closest('.dp-table tbody tr');
      if(row && !t.closest('a, input, button, label')) openDetail(+row.getAttribute('data-id'));
    });
    document.addEventListener('change', function(e){
      var c = e.target.closest('.dp-check[data-id]'); if(!c) return;
      toggle(+c.getAttribute('data-id'), c.checked);
    });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closeFilters(); });
    window.addEventListener('resize', function(){ if(!isPhone()) closeFilters(); placeSort(); });
    placeSort();
    var dlg = $('dpDialog');
    dlg.addEventListener('click', function(e){ if(e.target === dlg) closeDetail(); });
    dlg.addEventListener('cancel', function(e){ e.preventDefault(); closeDetail(); });
  }
  function reset(){
    S.shapes = {}; S.chips = {}; S.cmin = S.cmax = S.pmin = S.pmax = null; S.q = '';
    ['cMin', 'cMax', 'pMin', 'pMax', 'dpQ'].forEach(function(id){ if($(id)) $(id).value = ''; });
    page = 1; renderShapes(); renderChips(); render();
  }

  // ---------- phone: filters open as a sheet from the bottom, the result bar stays under the site header ----------
  function isPhone(){ return !!(window.matchMedia && window.matchMedia('(max-width:760px)').matches); }
  // on a phone the sort menu moves into the filter sheet, so the bar above the list fits on one line
  function placeSort(){
    var sort = $('dpSort') && $('dpSort').closest('label'), panel = $('dpFPanel'), tools = document.querySelector('.dp-tools');
    if(!sort || !panel || !tools) return;
    if(isPhone()){
      if(sort.parentNode !== panel){ var head = panel.querySelector('.dp-fpanel-head'); panel.insertBefore(sort, head ? head.nextSibling : panel.firstChild); }
    } else if(sort.parentNode !== tools){ tools.insertBefore(sort, tools.firstChild); }
    var fb = $('dpFBtn'); if(fb){ var m = /\((\d+)\)/.exec(fb.textContent); fb.textContent = (isPhone() ? 'Sort & filter' : 'Filters') + (m ? ' (' + m[1] + ')' : ''); }
  }
  function keepHeaderHeight(){
    var h = document.querySelector('header');
    var set = function(){ document.documentElement.style.setProperty('--dp-hdr', (h ? h.offsetHeight : 0) + 'px'); };
    set(); window.addEventListener('resize', set);
    // the header can change height after fonts load
    if(h && window.ResizeObserver) new ResizeObserver(set).observe(h);
  }
  function activeCount(){
    var n = 0, k;
    for(k in S.chips) n += Object.keys(S.chips[k]).length;
    if(S.cmin != null || S.cmax != null) n++;
    if(S.pmin != null || S.pmax != null) n++;
    if(S.q) n++;
    return n;
  }
  function openFilters(){
    var portal = document.querySelector('.dp-portal'), shade = document.querySelector('.dp-fshade');
    portal.classList.add('is-filtering'); if(shade) shade.hidden = false;
    document.body.style.overflow = 'hidden';
    $('dpFBtn').setAttribute('aria-expanded', 'true');
    var first = $('dpFPanel').querySelector('input, button'); if(first) first.focus({ preventScroll: true });
  }
  function closeFilters(){
    var portal = document.querySelector('.dp-portal'), shade = document.querySelector('.dp-fshade');
    if(!portal.classList.contains('is-filtering')) return;
    portal.classList.remove('is-filtering'); if(shade) shade.hidden = true;
    document.body.style.overflow = '';
    $('dpFBtn').setAttribute('aria-expanded', 'false');
    $('dpFBtn').focus({ preventScroll: true });
    var bar = document.querySelector('.dp-bar'); if(bar && isPhone()) bar.scrollIntoView({ block: 'start' });
  }

  // ---------- start ----------
  function show(msg, html){ var n = $('dpStatus'); n.hidden = false; n.innerHTML = html || ('<p>' + esc(msg) + '</p>'); }
  function fetchFirst(paths){
    var i = 0;
    return new Promise(function(ok, fail){
      (function next(){
        if(i >= paths.length) return ok(null);
        var p = paths[i++];
        fetch(p, { cache: 'no-cache' }).then(function(r){ if(!r.ok) return next(); ok({ path: p, res: r }); }).catch(next);
      })();
    });
  }
  function start(){
    if(!$('dpTable')) return; // another page (the admin page) uses this file only for its stock-file reader
    var demo = demoMode = /[?&]demo=1\b/.test(location.search);
    readHash();
    var saved = store('cfl-view');
    if(!/view=/.test(location.hash)){
      if(saved === 'grid' || saved === 'table') S.view = saved;
      else if(isPhone()) S.view = 'grid'; // photos first on a phone; the table is one tap away
    }
    keepHeaderHeight();
    show('', '<p class="dp-loading">Loading the stock list…</p>');
    (demo ? Promise.resolve(null) : fetchSupabase()).then(function(dbTable){
      if(dbTable) return { table: dbTable };
      return fetchFirst(demo ? [CONFIG.sampleFile] : CONFIG.files);
    }).then(function(hit){
      if(hit && hit.table) return hit.table;
      if(!hit){
        show('', '<p>Our stock list is being updated. Message us on WhatsApp and we will send you the stones we have now.</p>' +
          '<a class="dp-btn dp-wa" href="https://wa.me/' + CONFIG.whatsapp + '?text=' + encodeURIComponent('Hi ' + CONFIG.brand + ', please send me your current diamond stock list.') + '" target="_blank" rel="noopener">Ask for the stock list on WhatsApp</a>');
        return null;
      }
      if(/\.xlsx?$/i.test(hit.path)){
        return Promise.all([hit.res.arrayBuffer(), window.XLSX ? null : loadScript(CONFIG.xlsxLib)]).then(function(r){ return parseXLSX(new Uint8Array(r[0])); });
      }
      return hit.res.text().then(parseCSV);
    }).then(function(table){
      if(!table) return;
      build(table);
      if(!rows.length){ show('The stock file has a header row but no diamonds under it yet.'); return; }
      $('dpStatus').hidden = true;
      if(demo){ var n = $('dpNote'); n.hidden = false; n.textContent = 'Sample stones for preview only. Your own stock list will replace them.'; }
      if(cols.indexOf(S.sort) < 0) S.sort = cols.indexOf('carat') >= 0 ? 'carat' : 'stock';
      // a stone on the home page links to one shape in one colour; if none of those is left, show that colour in every shape
      var askShapes = Object.keys(S.shapes), askCol = S.chips.color ? Object.keys(S.chips.color) : [];
      if(askShapes.length && askCol.length && !rows.some(matches)){
        var keepShapes = S.shapes; S.shapes = {};
        if(rows.some(matches)){
          var cname = askCol.length > 3 ? 'white' : askCol.join(' or ').toLowerCase(), nn = $('dpNote');
          nn.textContent = (demo ? nn.textContent + ' ' : '') + 'No ' + cname + ' ' + askShapes.join(' or ').toLowerCase() +
            ' diamonds are in stock right now, so here are all the ' + cname + ' ones.';
          nn.hidden = false;
        } else S.shapes = keepShapes;
      }
      document.querySelector('.dp-portal').classList.add('is-ready');
      renderShapes(); renderChips(); sortOptions(); wire(); render();
    }).catch(function(err){
      show('', '<p>The stock file could not be read: ' + esc(err && err.message ? err.message : err) + '</p><p>Save it as .xlsx or .csv with one header row (Stock, Shape, Carat, Color, Clarity and so on).</p>');
    });
  }
  // shared with the admin page (admin.html), which imports stock files the same way
  window.CFLStock = { CONFIG: CONFIG, FIELDS: FIELDS, LABEL: LABEL, fieldOf: fieldOf, parseCSV: parseCSV, parseXLSX: parseXLSX,
    stonesFrom: stonesFrom, loadScript: loadScript, directPhoto: directPhoto };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
