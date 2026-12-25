/* CaratFineLux stock admin (admin.html).
   An admin signs in, then adds, changes, hides or deletes diamonds, uploads their photos and videos, or imports a stock
   list from Excel or CSV. Every change is saved straight to the Supabase table "diamonds", which diamonds.html reads,
   so the portal shows it the next time the page loads. Logins are rows in the table admin_logins (Supabase Table Editor).
   The page holds only the public key: every change goes through the admin_* functions in supabase/2-admin-setup.sql,
   which check the session first. */
(function(){
  'use strict';

  function $(id){ return document.getElementById(id); }
  var STOCK = window.CFLStock;
  if(!STOCK || !window.supabase || !window.supabase.createClient){
    $('adBoot').textContent = 'The admin page did not load completely. Check the internet connection and refresh the page.';
    return;
  }
  var CONFIG = STOCK.CONFIG, SB = CONFIG.supabase, BUCKET = SB.bucket || 'diamonds';
  var db = window.supabase.createClient(SB.url, SB.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  var SESSION_KEY = 'cfl-admin-session';
  var session = null; // { token, login_id }
  function keepSession(s){
    session = s || null;
    try{ if(s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); }catch(e){}
  }
  function storedSession(){ try{ return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }catch(e){ return null; } }
  // every admin_* function takes the session token first
  function rpc(fn, args, opts){
    var a = { p_token: session ? session.token : null };
    for(var k in args || {}) a[k] = args[k];
    return db.rpc(fn, a, opts);
  }
  function listOf(data){ return (data || []).map(function(v){ return v && typeof v === 'object' ? v[Object.keys(v)[0]] : v; }).filter(Boolean); }
  function missingSetup(err){ return !!err && (err.code === 'PGRST202' || /could not find the function/i.test(err.message || '')); }

  // ---------- the stone form: [column, label, kind, suggestions] ----------
  var GRADES = ['EX', 'VG', 'G', 'F'];
  var GROUPS = [
    ['Stone', [
      ['stock_no', 'Stock no', 'text'],
      ['shape', 'Shape', 'list', window.CFL_SHAPES || ['Round', 'Oval', 'Pear', 'Emerald', 'Cushion', 'Princess', 'Radiant', 'Marquise', 'Heart', 'Asscher']],
      ['carat', 'Carat', 'num'],
      ['color', 'Color', 'list', 'D E F G H I J K L M'.split(' ')],
      ['clarity', 'Clarity', 'list', 'FL IF VVS1 VVS2 VS1 VS2 SI1 SI2 SI3 I1 I2'.split(' ')],
      ['cut', 'Cut', 'list', ['ID'].concat(GRADES)],
      ['polish', 'Polish', 'list', GRADES],
      ['symmetry', 'Symmetry', 'list', GRADES],
      ['fluorescence', 'Fluorescence', 'list', ['None', 'Faint', 'Medium', 'Strong', 'Very strong']],
      ['type', 'Type', 'list', ['Lab Grown']]
    ]],
    ['Size', [
      ['measurements', 'Measurements (mm)', 'text'],
      ['depth_pct', 'Depth %', 'num'],
      ['table_pct', 'Table %', 'num'],
      ['ratio', 'Ratio', 'num']
    ]],
    ['Certificate', [
      ['lab', 'Lab', 'list', ['IGI', 'SGL', 'GCAL', 'HRD']],
      ['cert_no', 'Certificate no', 'text'],
      ['cert_url', 'Certificate link', 'url']
    ]],
    ['Price in ' + CONFIG.currency, [
      ['price_per_ct', 'Price per carat', 'num'],
      ['total_price', 'Total price', 'num'],
      ['rap_price', 'Rap price', 'num'],
      ['discount_pct', 'Discount %', 'num']
    ]],
    ['More', [
      ['status', 'Status', 'list', ['Available', 'On hold', 'Sold']],
      ['location', 'Location', 'text'],
      ['comments', 'Comments', 'area']
    ]]
  ];
  var FIELDS = [];
  GROUPS.forEach(function(g){ g[1].forEach(function(f){ FIELDS.push(f); }); });
  var NUM = {}; FIELDS.forEach(function(f){ if(f[2] === 'num') NUM[f[0]] = 1; });
  var UPPER = { color: 1, clarity: 1, cut: 1, polish: 1, symmetry: 1, lab: 1 };
  var PLACEHOLDER = { stock_no: 'For example A1234', measurements: '6.45 x 6.48 x 3.98', cert_url: 'https://' };

  // stock-file fields (as the portal reads them) and their table columns
  var TO_DB = { stock: 'stock_no', shape: 'shape', carat: 'carat', color: 'color', clarity: 'clarity', cut: 'cut', polish: 'polish',
    symmetry: 'symmetry', fluor: 'fluorescence', measurements: 'measurements', depth: 'depth_pct', table: 'table_pct', ratio: 'ratio',
    lab: 'lab', certno: 'cert_no', certurl: 'cert_url', rap: 'rap_price', discount: 'discount_pct', pricect: 'price_per_ct',
    price: 'total_price', image: 'image_url', video: 'video_url', type: 'type', location: 'location', status: 'status', comments: 'comments' };
  var EXPORT_COLS = ['stock_no', 'shape', 'carat', 'color', 'clarity', 'cut', 'polish', 'symmetry', 'fluorescence', 'measurements',
    'depth_pct', 'table_pct', 'ratio', 'lab', 'cert_no', 'cert_url', 'rap_price', 'discount_pct', 'price_per_ct', 'total_price',
    'image_url', 'video_url', 'type', 'location', 'status', 'comments'];

  // ---------- state ----------
  var all = [];            // every stone, hidden ones too
  var S = { q: '', view: 'all', sort: 'updated_at', dir: -1, limit: 200 };
  var picked = {};         // id -> true
  var editing = null;      // the stone open in the form, or null for a new one
  var media = null;        // photo and video choices in the open form
  var dirty = false;
  var pending = null;      // the import plan
  var busy = false;

  // ---------- small helpers ----------
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(id){ ['adBoot', 'adSignin', 'adBlocked', 'adStock'].forEach(function(k){ $(k).hidden = k !== id; }); }
  function status(t){ $('adStatus').textContent = t || ''; }
  var toastTimer = null;
  function toast(t){
    var el = $('adToast'); el.textContent = t; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function(){ el.hidden = true; }, 4000);
  }
  function toNum(v){
    if(v == null) return null;
    var s = String(v).trim().replace(/[\s,$€£₹]/g, '');
    if(!s) return null;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }
  function isLink(v){ return /^(https?:)?\/\//i.test(String(v || '').trim()); }
  function isFile(v){ return !!(v && String(v).trim() && !isLink(v)); }
  function fileUrl(path){ return SB.url.replace(/\/$/, '') + '/storage/v1/object/public/' + BUCKET + '/' + String(path).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/'); }
  function mediaUrl(v){ return !v ? '' : isFile(v) ? fileUrl(v) : STOCK.directPhoto(v); }
  var money = null;
  function fmtMoney(n){
    if(n == null || n === '') return '';
    try{ money = money || new Intl.NumberFormat('en-US', { style: 'currency', currency: CONFIG.currency, maximumFractionDigits: 0 }); return money.format(n); }
    catch(e){ return CONFIG.currency + ' ' + Math.round(n); }
  }
  function fmtCarat(n){ n = Number(n); return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6 ? n.toFixed(3) : n.toFixed(2); }
  function priceText(o){ return o.total_price != null ? fmtMoney(o.total_price) : o.price_per_ct != null ? fmtMoney(o.price_per_ct) + ' per ct' : ''; }
  function when(iso){
    if(!iso) return '';
    var d = new Date(iso), now = new Date();
    if(isNaN(d)) return '';
    if(d.toDateString() === now.toDateString()) return 'Today ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  function summary(o){
    return [o.carat != null ? fmtCarat(o.carat) + ' ct' : '', o.shape, o.color, o.clarity, o.lab].filter(Boolean).join(', ');
  }
  function safeName(s){ return (String(s || 'stone').trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'stone'); }
  function chunks(list, size, fn){
    var i = 0;
    function next(){ if(i >= list.length) return Promise.resolve(); var part = list.slice(i, i += size); return fn(part).then(next); }
    return next();
  }
  function check(r){
    if(r && r.error){ if(r.error.code === '28000') signedOut(); throw r.error; }
    return r;
  }
  function signedOut(){
    keepSession(null);
    ['adEdit', 'adImport', 'adConfirm'].forEach(function(id){ var d = $(id); if(d.open) d.close(); });
    signinScreen();
    $('adSigninMsg').textContent = 'You were signed out. Sign in again.';
  }
  function why(err){
    var m = String(err && (err.message || err.error_description || err) || '');
    var code = err && (err.code || err.statusCode || err.status);
    if(code === '23505' || /duplicate key/i.test(m)){
      var dup = /\(stock_no\)=\(([^)]*)\)/.exec(err.details || m);
      return 'Stock no ' + (dup ? dup[1] + ' ' : '') + 'is already in the list. Open that stone to change it.';
    }
    if(code === '28000') return 'You were signed out. Sign in again.';
    if(code === '42501' || /row-level security|permission denied|unauthorized/i.test(m)) return 'Supabase refused the change. Sign out, sign in again and retry.';
    if(/payload too large|maximum allowed size|exceeded/i.test(m)) return 'The file is too big. Photos and videos can be 50 MB at most.';
    if(/mime type|not supported/i.test(m)) return 'This type of file cannot be uploaded. Use a JPG, PNG or WebP photo, or an MP4 video.';
    if(/failed to fetch|network|load failed/i.test(m)) return 'Supabase did not answer. Check the internet connection and try again.';
    return m || 'Something went wrong. Try again.';
  }

  // ---------- signing in ----------
  var SETUP_TEXT = 'The admin setup in Supabase is not finished yet, so nobody can sign in. This page starts working as soon as it is finished.';
  function boot(){
    var s = storedSession();
    if(!s || !s.token){ signinScreen(); return; }
    session = s;
    db.rpc('admin_whoami', { p_token: s.token }).then(function(r){
      if(r.error){ keepSession(null); if(missingSetup(r.error)) blocked(SETUP_TEXT); else { signinScreen(); $('adSigninMsg').textContent = why(r.error); } return; }
      if(!r.data){ keepSession(null); signinScreen(); return; }
      keepSession({ token: s.token, login_id: r.data });
      enter();
    }).catch(function(err){ signinScreen(); $('adSigninMsg').textContent = why(err); });
  }
  function signinScreen(){
    all = []; picked = {};
    $('adWho').hidden = true; $('adSel').hidden = true;
    show('adSignin');
  }
  function enter(){
    $('adEmail').textContent = session.login_id || '';
    $('adWho').hidden = false;
    show('adStock');
    return loadAll();
  }
  function blocked(text){ $('adBlockedMsg').textContent = text; show('adBlocked'); }

  $('adSigninForm').addEventListener('submit', function(e){
    e.preventDefault();
    var f = e.target, msg = $('adSigninMsg'), btn = f.querySelector('button[type=submit]');
    var login = f.elements.login.value.trim(), password = f.elements.password.value;
    if(!login || !password){ msg.textContent = 'Enter the login id and the password.'; return; }
    msg.textContent = ''; btn.disabled = true; btn.textContent = 'Signing in…';
    db.rpc('admin_sign_in', { p_login: login, p_password: password }).then(function(r){
      if(r.error){ msg.textContent = missingSetup(r.error) ? SETUP_TEXT : /too many/i.test(r.error.message || '') ? r.error.message : why(r.error); return; }
      if(!r.data || !r.data.token){ msg.textContent = 'The login id or the password is wrong.'; return; }
      f.elements.password.value = '';
      keepSession({ token: r.data.token, login_id: r.data.login_id });
      return enter();
    }).catch(function(err){ msg.textContent = why(err); })
      .then(function(){ btn.disabled = false; btn.textContent = 'Sign in'; });
  });

  // ---------- loading and listing ----------
  function loadAll(){
    status('Loading the stock…');
    var out = [], total = null, size = 1000;
    function page(){
      return rpc('admin_diamonds', {}, { count: 'exact' }).order('id', { ascending: true }).range(out.length, out.length + size - 1).then(function(r){
        check(r);
        if(r.count != null) total = r.count;
        var got = r.data || [];
        out = out.concat(got);
        var more = got.length > 0 && (total != null ? out.length < total : got.length === size);
        return more ? page() : out;
      });
    }
    return page().then(function(list){
      all = list;
      Object.keys(picked).forEach(function(id){ if(!all.some(function(o){ return String(o.id) === id; })) delete picked[id]; });
      status('');
      render();
    }).catch(function(err){ status('The stock could not be loaded. ' + why(err)); });
  }

  function visible(){
    var q = S.q.toLowerCase();
    var list = all.filter(function(o){
      if(S.view === 'shown' && !o.is_active) return false;
      if(S.view === 'hidden' && o.is_active) return false;
      if(!q) return true;
      return [o.stock_no, o.cert_no, o.shape, o.status, o.comments, o.lab].some(function(v){ return v && String(v).toLowerCase().indexOf(q) >= 0; });
    });
    var k = S.sort, dir = S.dir;
    list.sort(function(a, b){
      var va = a[k], vb = b[k];
      if(k === 'total_price'){ va = a.total_price != null ? a.total_price : a.price_per_ct != null && a.carat != null ? a.price_per_ct * a.carat : null;
        vb = b.total_price != null ? b.total_price : b.price_per_ct != null && b.carat != null ? b.price_per_ct * b.carat : null; }
      if(va == null && vb == null) return b.id - a.id;
      if(va == null) return 1;
      if(vb == null) return -1;
      var r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'en', { numeric: true });
      return r * dir || b.id - a.id;
    });
    return list;
  }

  function thumb(o){
    var u = mediaUrl(o.image_url), sh = window.CFL_SHAPE_SVG ? window.CFL_SHAPE_SVG(o.shape || 'Round') : '';
    return '<span class="ad-thumb">' + sh + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '</span>';
  }
  function rowHtml(o){
    var name = o.stock_no || 'No stock no';
    return '<tr data-id="' + o.id + '"' + (o.is_active ? '' : ' class="is-hidden"') + '>' +
      '<td class="c-sel"><label class="ad-pickbox"><input type="checkbox" data-pick="' + o.id + '"' + (picked[o.id] ? ' checked' : '') + ' aria-label="Select ' + esc(name) + '"></label></td>' +
      '<td class="c-ph">' + thumb(o) + '</td>' +
      '<td class="c-stock"><button type="button" class="ad-open" data-edit="' + o.id + '">' + esc(name) + '</button>' +
        '<span class="ad-sum">' + esc(summary(o)) + '</span></td>' +
      '<td class="c-shape">' + esc(o.shape || '') + '</td>' +
      '<td class="c-num">' + (o.carat != null ? fmtCarat(o.carat) : '') + '</td>' +
      '<td>' + esc(o.color || '') + '</td>' +
      '<td>' + esc(o.clarity || '') + '</td>' +
      '<td>' + esc(o.lab || '') + '</td>' +
      '<td class="c-cert">' + esc(o.cert_no || '') + '</td>' +
      '<td class="c-num c-price">' + esc(priceText(o)) + '</td>' +
      '<td class="c-status">' + esc(o.status || '') + '</td>' +
      '<td class="c-on"><button type="button" class="ad-switch" role="switch" aria-checked="' + (o.is_active ? 'true' : 'false') + '" data-toggle="' + o.id + '" aria-label="Show ' + esc(name) + ' on the portal">' +
        '<span class="ad-track"><span class="ad-knob"></span></span><span class="ad-swl">' + (o.is_active ? 'On' : 'Hidden') + '</span></button></td>' +
      '<td class="c-date">' + esc(when(o.updated_at)) + '</td>' +
    '</tr>';
  }

  function render(){
    var list = visible(), shown = all.filter(function(o){ return o.is_active; }).length;
    $('adCount').textContent = all.length === 0 ? 'No stones yet.'
      : all.length + (all.length === 1 ? ' stone: ' : ' stones: ') + shown + ' on the portal, ' + (all.length - shown) + ' hidden.';
    var part = list.slice(0, S.limit);
    $('adRows').innerHTML = part.map(rowHtml).join('');
    $('adTable').hidden = list.length === 0;
    var empty = $('adEmpty');
    if(all.length === 0){
      empty.hidden = false;
      empty.innerHTML = '<p>The stock list is empty. Add a stone, or import your Excel stock list.</p>' +
        '<div class="ad-emptyact"><button class="ad-btn ad-primary" type="button" data-act="add">Add stone</button><button class="ad-btn" type="button" data-act="import">Import Excel</button></div>';
    } else if(list.length === 0){
      empty.hidden = false; empty.innerHTML = '<p>No stone matches. Clear the search or choose All.</p>';
    } else empty.hidden = true;
    var more = $('adMore');
    more.hidden = list.length <= part.length;
    more.textContent = 'Show ' + Math.min(200, list.length - part.length) + ' more of ' + (list.length - part.length);
    var ids = list.map(function(o){ return o.id; }), n = ids.filter(function(id){ return picked[id]; }).length;
    var head = $('adAll'); head.checked = n > 0 && n === ids.length; head.indeterminate = n > 0 && n < ids.length;
    selbar();
  }
  function selbar(){
    var n = Object.keys(picked).length;
    $('adSel').hidden = n === 0;
    $('adSelN').textContent = n + (n === 1 ? ' stone selected' : ' stones selected');
    document.body.classList.toggle('has-sel', n > 0);
  }
  function byId(id){ id = Number(id); for(var i = 0; i < all.length; i++){ if(all[i].id === id) return all[i]; } return null; }
  function replace(row){ for(var i = 0; i < all.length; i++){ if(all[i].id === row.id){ all[i] = row; return; } } all.push(row); }

  // ---------- list events ----------
  $('adQ').addEventListener('input', function(e){ S.q = e.target.value.trim(); S.limit = 200; render(); });
  $('adSort').addEventListener('change', function(e){ var p = e.target.value.split(':'); S.sort = p[0]; S.dir = +p[1]; render(); });
  document.querySelectorAll('[data-view]').forEach(function(b){
    b.addEventListener('click', function(){
      S.view = b.getAttribute('data-view'); S.limit = 200;
      document.querySelectorAll('[data-view]').forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      render();
    });
  });
  $('adAll').addEventListener('change', function(e){
    visible().forEach(function(o){ if(e.target.checked) picked[o.id] = true; else delete picked[o.id]; });
    render();
  });
  $('adRows').addEventListener('change', function(e){
    var id = e.target.getAttribute('data-pick'); if(!id) return;
    if(e.target.checked) picked[id] = true; else delete picked[id];
    render();
  });
  $('adRows').addEventListener('click', function(e){
    var t = e.target.closest('[data-toggle]');
    if(t){ toggle(byId(t.getAttribute('data-toggle')), t); return; }
    if(e.target.closest('input, label, a')) return;
    var tr = e.target.closest('tr[data-id]');
    if(tr) openEdit(byId(tr.getAttribute('data-id')));
  });

  function toggle(o, btn){
    if(!o || busy) return;
    var to = !o.is_active;
    btn.disabled = true;
    rpc('admin_set_active', { p_ids: [o.id], p_active: to }).then(function(r){
      check(r); if(r.data && r.data[0]) replace(r.data[0]); render();
      toast((o.stock_no || 'The stone') + (to ? ' is on the portal now.' : ' is hidden from the portal now.'));
    }).catch(function(err){ btn.disabled = false; toast(why(err)); });
  }

  // ---------- buttons ----------
  document.addEventListener('click', function(e){
    var b = e.target.closest('[data-act]'); if(!b) return;
    var act = b.getAttribute('data-act');
    if(act === 'signout'){ var t = session; keepSession(null); signinScreen(); if(t) db.rpc('admin_sign_out', { p_token: t.token }).then(null, function(){}); }
    else if(act === 'add') openEdit(null);
    else if(act === 'import') openImport();
    else if(act === 'export') exportCsv();
    else if(act === 'reload') loadAll().then(function(){ toast('The list is up to date.'); });
    else if(act === 'more'){ S.limit += 200; render(); }
    else if(act === 'clearsel'){ picked = {}; render(); }
    else if(act === 'bulkshow') bulkActive(true);
    else if(act === 'bulkhide') bulkActive(false);
    else if(act === 'bulkdelete') bulkDelete();
    else if(act === 'closeedit') closeEdit();
    else if(act === 'deleteone') deleteOne();
    else if(act === 'closeimport') $('adImport').close();
    else if(act === 'removephoto'){ media.photo.file = null; media.photo.removed = true; $('adPhotoLink').value = ''; dirty = true; paintMedia(); }
    else if(act === 'removevideo'){ media.video.file = null; media.video.removed = true; $('adVideoLink').value = ''; dirty = true; paintMedia(); }
    else if(act === 'addextra'){ addExtraRow('', ''); dirty = true; }
    else if(act === 'dropextra'){ b.closest('.ad-xrow').remove(); dirty = true; }
  });

  // ---------- confirm ----------
  function ask(title, text, yes){
    var d = $('adConfirm');
    $('adConfirmTitle').textContent = title; $('adConfirmText').textContent = text;
    $('adConfirmYes').textContent = yes || 'Delete';
    d.returnValue = 'no';
    d.showModal();
    return new Promise(function(done){
      d.addEventListener('close', function once(){ d.removeEventListener('close', once); done(d.returnValue === 'yes'); });
    });
  }

  // ---------- bulk actions ----------
  function pickedIds(){ return Object.keys(picked).map(Number).filter(function(id){ return byId(id); }); }
  function bulkActive(to){
    var ids = pickedIds(); if(!ids.length || busy) return;
    busy = true; status(to ? 'Showing the stones on the portal…' : 'Hiding the stones…');
    chunks(ids, 200, function(part){ return rpc('admin_set_active', { p_ids: part, p_active: to }).then(check); }).then(function(){
      picked = {}; toast(ids.length + (ids.length === 1 ? ' stone is ' : ' stones are ') + (to ? 'on the portal now.' : 'hidden now.'));
      return loadAll();
    }).catch(function(err){ status(why(err)); loadAll(); }).then(function(){ busy = false; });
  }
  function removeFiles(paths){
    if(!paths.length) return Promise.resolve();
    return chunks(paths, 100, function(part){ return db.storage.from(BUCKET).remove(part); }).catch(function(){ /* the stone is gone; a leftover file does no harm */ });
  }
  function bulkDelete(){
    var ids = pickedIds(); if(!ids.length || busy) return;
    var list = ids.map(byId);
    ask(ids.length === 1 ? 'Delete ' + (list[0].stock_no || 'this stone') + '?' : 'Delete ' + ids.length + ' stones?',
      'They are removed from Supabase and from the portal, with the photos and videos uploaded for them. This cannot be undone. To keep a stone but take it off the portal, use Hide instead.',
      ids.length === 1 ? 'Delete stone' : 'Delete ' + ids.length + ' stones').then(function(yes){
      if(!yes) return;
      busy = true; status('Deleting…');
      var freed = [];
      return chunks(ids, 200, function(part){ return rpc('admin_delete_diamonds', { p_ids: part }).then(check).then(function(r){ freed = freed.concat(listOf(r.data)); }); }).then(function(){
        all = all.filter(function(o){ return ids.indexOf(o.id) < 0; });
        picked = {};
        return removeFiles(freed);
      }).then(function(){
        status(''); render();
        toast(ids.length === 1 ? 'Deleted ' + (list[0].stock_no || 'the stone') + '.' : 'Deleted ' + ids.length + ' stones.');
      }).catch(function(err){ status(why(err)); return loadAll(); }).then(function(){ busy = false; });
    });
  }

  // ---------- the stone form ----------
  function fieldHtml(f, o){
    var k = f[0], v = o && o[k] != null ? o[k] : '', id = 'f_' + k;
    var attrs = ' id="' + id + '" name="' + k + '"' + (PLACEHOLDER[k] ? ' placeholder="' + esc(PLACEHOLDER[k]) + '"' : '');
    var input;
    if(f[2] === 'area') input = '<textarea' + attrs + ' rows="3">' + esc(v) + '</textarea>';
    else if(f[2] === 'num') input = '<input type="text" inputmode="decimal" autocomplete="off"' + attrs + ' value="' + esc(v) + '">';
    else if(f[2] === 'url') input = '<input type="url" autocomplete="off"' + attrs + ' value="' + esc(v) + '">';
    else if(f[2] === 'list') input = '<input type="text" autocomplete="off" list="l_' + k + '"' + attrs + ' value="' + esc(v) + '"><datalist id="l_' + k + '">' +
      f[3].map(function(s){ return '<option value="' + esc(s) + '">'; }).join('') + '</datalist>';
    else input = '<input type="text" autocomplete="off"' + attrs + ' value="' + esc(v) + '"' + (k === 'stock_no' ? ' required' : '') + '>';
    return '<label class="ad-field' + (f[2] === 'area' ? ' ad-wide' : '') + '" for="' + id + '"><span>' + esc(f[1]) + (k === 'stock_no' ? ' (needed)' : '') + '</span>' + input + '</label>';
  }
  function formHtml(o){
    var html = '';
    GROUPS.forEach(function(g){
      html += '<fieldset class="ad-group"><legend>' + esc(g[0]) + '</legend><div class="ad-grid">' + g[1].map(function(f){ return fieldHtml(f, o); }).join('') + '</div></fieldset>';
    });
    html += '<fieldset class="ad-group ad-mediagroup"><legend>Photo and video</legend>' +
      '<div class="ad-mediarow"><div class="ad-mediabox" id="adPhotoBox"></div><div class="ad-mediactl">' +
        '<label class="ad-btn ad-filebtn">Choose photo<input type="file" id="adPhotoFile" accept="image/jpeg,image/png,image/webp"></label>' +
        '<button class="ad-btn ad-quiet" type="button" data-act="removephoto" id="adPhotoDrop">Remove photo</button>' +
        '<label class="ad-field ad-wide" for="adPhotoLink"><span>Or a photo link</span><input type="url" id="adPhotoLink" autocomplete="off" placeholder="https://"></label>' +
        '<p class="ad-hint" id="adPhotoNote"></p>' +
      '</div></div>' +
      '<div class="ad-mediarow"><div class="ad-mediabox ad-videobox" id="adVideoBox"></div><div class="ad-mediactl">' +
        '<label class="ad-btn ad-filebtn">Choose video (MP4)<input type="file" id="adVideoFile" accept="video/mp4"></label>' +
        '<button class="ad-btn ad-quiet" type="button" data-act="removevideo" id="adVideoDrop">Remove video</button>' +
        '<label class="ad-field ad-wide" for="adVideoLink"><span>Or a video link</span><input type="url" id="adVideoLink" autocomplete="off" placeholder="https://"></label>' +
        '<p class="ad-hint" id="adVideoNote"></p>' +
      '</div></div></fieldset>';
    html += '<fieldset class="ad-group"><legend>Extra details</legend><p class="ad-hint">Anything else buyers should see, such as Girdle or Culet. Each one shows on the portal under its own name.</p>' +
      '<div id="adExtra"></div><button class="ad-btn ad-quiet" type="button" data-act="addextra">Add a detail</button></fieldset>';
    html += '<label class="ad-check ad-showcheck"><input type="checkbox" id="adActive"' + (!o || o.is_active ? ' checked' : '') + '> Show this stone on the portal</label>';
    return html;
  }
  function addExtraRow(name, value){
    var row = document.createElement('div');
    row.className = 'ad-xrow';
    row.innerHTML = '<label class="ad-field"><span>Name</span><input type="text" class="ad-xname" autocomplete="off" value="' + esc(name) + '"></label>' +
      '<label class="ad-field"><span>Value</span><input type="text" class="ad-xval" autocomplete="off" value="' + esc(value) + '"></label>' +
      '<button class="ad-x" type="button" data-act="dropextra" aria-label="Remove this detail">×</button>';
    $('adExtra').appendChild(row);
  }
  function mediaState(v){ return { saved: v || '', file: null, removed: false, preview: '' }; }
  function paintMedia(){
    var p = media.photo, v = media.video;
    var pu = p.file ? p.preview : $('adPhotoLink').value.trim() ? STOCK.directPhoto($('adPhotoLink').value.trim()) : (!p.removed && isFile(p.saved) ? fileUrl(p.saved) : '');
    var shape = $('f_shape') ? $('f_shape').value : '';
    $('adPhotoBox').innerHTML = (window.CFL_SHAPE_SVG ? window.CFL_SHAPE_SVG(shape || 'Round') : '') + (pu ? '<img src="' + esc(pu) + '" alt="Photo of the stone" onerror="this.remove()">' : '');
    $('adPhotoNote').textContent = p.file ? 'New photo: ' + p.file.name + '. It is uploaded when you save.' :
      (!p.removed && isFile(p.saved) && !$('adPhotoLink').value.trim()) ? 'Uploaded photo.' : '';
    $('adPhotoDrop').hidden = !(p.file || $('adPhotoLink').value.trim() || (!p.removed && isFile(p.saved)));
    var hasVideo = v.file || $('adVideoLink').value.trim() || (!v.removed && isFile(v.saved));
    $('adVideoBox').textContent = v.file ? 'New video' : hasVideo ? 'Video' : 'No video';
    $('adVideoBox').classList.toggle('has-video', !!hasVideo);
    $('adVideoNote').textContent = v.file ? v.file.name + '. It is uploaded when you save.' :
      (!v.removed && isFile(v.saved) && !$('adVideoLink').value.trim()) ? 'Uploaded video.' : '';
    $('adVideoDrop').hidden = !hasVideo;
  }

  function openEdit(o){
    editing = o; dirty = false;
    $('adEditTitle').textContent = o ? 'Edit stone ' + (o.stock_no || '') : 'Add stone';
    $('adEditBody').innerHTML = formHtml(o);
    $('adEditDelete').hidden = !o;
    $('adEditMsg').textContent = '';
    media = { photo: mediaState(o && o.image_url), video: mediaState(o && o.video_url) };
    if(o && isLink(o.image_url)) $('adPhotoLink').value = o.image_url;
    if(o && isLink(o.video_url)) $('adVideoLink').value = o.video_url;
    var x = o && o.extra && typeof o.extra === 'object' ? o.extra : {};
    Object.keys(x).forEach(function(k){ addExtraRow(k, x[k] == null ? '' : String(x[k])); });
    paintMedia();
    $('adPhotoFile').addEventListener('change', function(e){
      var file = e.target.files && e.target.files[0]; if(!file) return;
      if(media.photo.preview) URL.revokeObjectURL(media.photo.preview);
      media.photo.file = file; media.photo.preview = URL.createObjectURL(file); $('adPhotoLink').value = ''; dirty = true; paintMedia();
    });
    $('adVideoFile').addEventListener('change', function(e){
      var file = e.target.files && e.target.files[0]; if(!file) return;
      if(file.type !== 'video/mp4'){ $('adEditMsg').textContent = 'Choose an MP4 video.'; return; }
      if(file.size > 50 * 1024 * 1024){ $('adEditMsg').textContent = 'The video is bigger than 50 MB. Choose a shorter or smaller video.'; return; }
      media.video.file = file; $('adVideoLink').value = ''; dirty = true; paintMedia();
    });
    $('adPhotoLink').addEventListener('input', function(){ if(this.value.trim()) media.photo.file = null; paintMedia(); });
    $('adVideoLink').addEventListener('input', function(){ if(this.value.trim()) media.video.file = null; paintMedia(); });
    $('f_shape').addEventListener('input', paintMedia);
    $('adEdit').showModal();
    var first = $('f_stock_no'); if(first && !o) first.focus();
  }
  function closeEdit(){
    if(!dirty){ $('adEdit').close(); return; }
    ask('Close without saving?', 'The changes you made to this stone are not saved yet.', 'Close without saving').then(function(yes){ if(yes){ dirty = false; $('adEdit').close(); } });
  }
  $('adEditBody').addEventListener('input', function(){ dirty = true; });
  $('adEdit').addEventListener('cancel', function(e){ if(dirty){ e.preventDefault(); closeEdit(); } });
  $('adEdit').addEventListener('close', function(){ if(media && media.photo.preview) URL.revokeObjectURL(media.photo.preview); });

  function shrinkPhoto(file){
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.reject(new Error('mime type not supported'));
    if(!window.createImageBitmap) return Promise.resolve(file);
    var p;
    try{ p = createImageBitmap(file, { imageOrientation: 'from-image' }); }catch(e){ p = createImageBitmap(file); }
    return p.then(function(bmp){
      var max = 1800, scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
      if(scale === 1 && file.size <= 1.5 * 1024 * 1024){ if(bmp.close) bmp.close(); return file; }
      var c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      if(bmp.close) bmp.close();
      return new Promise(function(ok){ c.toBlob(function(b){ ok(b && b.size < file.size ? b : file); }, 'image/jpeg', 0.86); });
    }).catch(function(){ return file; });
  }
  // uploads go into a folder named by a short-lived ticket from Supabase; the bucket refuses any other folder
  function upload(blob, stock, ext, type){
    return rpc('admin_upload_ticket').then(check).then(function(r){
      var path = r.data + '/' + safeName(stock) + '-' + Date.now().toString(36) + ext;
      return db.storage.from(BUCKET).upload(path, blob, { contentType: type, cacheControl: '31536000', upsert: false }).then(function(u){ check(u); return path; });
    });
  }
  // asks Supabase which of these files no stone uses any more, then removes those from the bucket
  function releaseFiles(paths){
    paths = paths.filter(isFile);
    if(!paths.length) return Promise.resolve();
    return rpc('admin_release_files', { p_paths: paths }).then(check).then(function(r){ return removeFiles(listOf(r.data)); }).catch(function(){});
  }

  function readForm(){
    var f = $('adEditForm'), row = {}, bad = [];
    FIELDS.forEach(function(d){
      var k = d[0], v = f.elements[k].value.trim();
      if(NUM[k]){ var n = toNum(v); if(isNaN(n)) bad.push(d[1]); row[k] = isNaN(n) ? null : n; }
      else row[k] = v ? (UPPER[k] ? v.toUpperCase() : v) : null;
    });
    var extra = {};
    document.querySelectorAll('#adExtra .ad-xrow').forEach(function(r){
      var name = r.querySelector('.ad-xname').value.trim(), val = r.querySelector('.ad-xval').value.trim();
      if(name && val) extra[name] = val;
    });
    row.extra = extra;
    row.is_active = $('adActive').checked;
    return { row: row, bad: bad };
  }

  $('adEditForm').addEventListener('submit', function(e){
    e.preventDefault();
    if(busy) return;
    var msg = $('adEditMsg'), got = readForm(), row = got.row;
    if(!row.stock_no){ msg.textContent = 'Add a stock number. Each stone needs its own.'; $('f_stock_no').focus(); return; }
    if(got.bad.length){ msg.textContent = 'Use numbers only in: ' + got.bad.join(', ') + '.'; return; }
    var clash = all.filter(function(o){ return o.stock_no && o.stock_no.toLowerCase() === row.stock_no.toLowerCase() && (!editing || o.id !== editing.id); })[0];
    if(clash){ msg.textContent = 'Stock no ' + clash.stock_no + ' is already in the list. Use another number, or open that stone to change it.'; return; }
    var old = editing ? [editing.image_url, editing.video_url] : [];
    var btn = $('adEditSave');
    busy = true; btn.disabled = true; msg.textContent = '';
    var p = media.photo, v = media.video, link = $('adPhotoLink').value.trim(), vlink = $('adVideoLink').value.trim();
    var photoStep = p.file ? (btn.textContent = 'Uploading the photo…', shrinkPhoto(p.file).then(function(blob){
        var jpg = blob.type === 'image/jpeg', ext = jpg ? '.jpg' : blob.type === 'image/png' ? '.png' : '.webp';
        return upload(blob, row.stock_no, ext, blob.type || 'image/jpeg');
      })) : Promise.resolve(link || (!p.removed && isFile(p.saved) ? p.saved : null));
    photoStep.then(function(photo){
      row.image_url = photo;
      if(v.file){ btn.textContent = 'Uploading the video…'; return upload(v.file, row.stock_no, '.mp4', 'video/mp4'); }
      return vlink || (!v.removed && isFile(v.saved) ? v.saved : null);
    }).then(function(video){
      row.video_url = video;
      btn.textContent = 'Saving…';
      return rpc('admin_save_diamond', { p_id: editing ? editing.id : null, p_row: row });
    }).then(function(r){
      check(r);
      var saved = Array.isArray(r.data) ? r.data[0] : r.data;
      replace(saved);
      var drop = old.filter(function(x){ return isFile(x) && x !== saved.image_url && x !== saved.video_url; });
      dirty = false; $('adEdit').close();
      render();
      toast((editing ? 'Saved ' : 'Added ') + (saved.stock_no || 'the stone') + (saved.is_active ? '. It is on the portal now.' : '. It is hidden from the portal.'));
      return releaseFiles(drop);
    }).catch(function(err){ msg.textContent = why(err); })
      .then(function(){ busy = false; btn.disabled = false; btn.textContent = 'Save stone'; });
  });

  function deleteOne(){
    var o = editing; if(!o || busy) return;
    ask('Delete ' + (o.stock_no || 'this stone') + '?', 'It is removed from Supabase and from the portal, with the photo and video uploaded for it. This cannot be undone. To keep the stone but take it off the portal, untick "Show this stone on the portal" and save.', 'Delete stone').then(function(yes){
      if(!yes) return;
      busy = true;
      return rpc('admin_delete_diamonds', { p_ids: [o.id] }).then(check).then(function(r){
        all = all.filter(function(x){ return x.id !== o.id; });
        delete picked[o.id];
        dirty = false; $('adEdit').close(); render();
        toast('Deleted ' + (o.stock_no || 'the stone') + '.');
        return removeFiles(listOf(r.data));
      }).catch(function(err){ $('adEditMsg').textContent = why(err); }).then(function(){ busy = false; });
    });
  }

  // ---------- import from Excel or CSV ----------
  function openImport(){
    pending = null;
    $('adImportForm').reset();
    $('adPreview').innerHTML = '';
    $('adImportMsg').textContent = '';
    $('adImportGo').disabled = true;
    $('adImportGo').textContent = 'Import';
    $('adImport').showModal();
  }
  function readStockFile(file){
    if(/\.xlsx?$/i.test(file.name) || /spreadsheet|ms-excel/i.test(file.type)){
      return Promise.all([file.arrayBuffer(), window.XLSX ? null : STOCK.loadScript(CONFIG.xlsxLib)]).then(function(r){ return STOCK.parseXLSX(new Uint8Array(r[0])); });
    }
    return file.text().then(STOCK.parseCSV);
  }
  function planImport(res){
    var stones = res.stones, hasStock = !!res.used.stock;
    var cols = { stock_no: 1 };
    Object.keys(res.used).forEach(function(k){ if(TO_DB[k]) cols[TO_DB[k]] = 1; });
    stones.forEach(function(s){ Object.keys(s.f).forEach(function(k){ if(TO_DB[k] && s.f[k] !== '' && s.f[k] != null) cols[TO_DB[k]] = 1; }); });
    var extraNames = [];
    stones.forEach(function(s){ Object.keys(s.x).forEach(function(k){ if(extraNames.indexOf(k) < 0) extraNames.push(k); }); });
    var rows = [], at = {}, skipped = 0, twice = 0;
    stones.forEach(function(s){
      if(s.noStock && hasStock){ skipped++; return; }
      var row = {};
      Object.keys(cols).forEach(function(c){ row[c] = null; });
      Object.keys(s.f).forEach(function(k){
        var c = TO_DB[k]; if(!c) return;
        var v = s.f[k];
        row[c] = v === '' || v == null ? null : (typeof v === 'number' ? v : String(v).trim() || null);
      });
      row.stock_no = s.noStock ? null : String(s.f.stock).trim();
      if(extraNames.length) row.extra = s.x;
      if(row.stock_no){
        var key = row.stock_no.toLowerCase();
        if(at[key] != null){ twice++; rows[at[key]] = row; return; }
        at[key] = rows.length;
      }
      rows.push(row);
    });
    var have = {}; all.forEach(function(o){ if(o.stock_no) have[o.stock_no.toLowerCase()] = 1; });
    var update = rows.filter(function(r){ return r.stock_no && have[r.stock_no.toLowerCase()]; }).length;
    return { rows: rows, hasStock: hasStock, skipped: skipped, twice: twice, update: update, add: rows.length - update,
      known: Object.keys(cols), extraNames: extraNames };
  }
  function previewHtml(plan){
    var LABELS = {}; FIELDS.forEach(function(f){ LABELS[f[0]] = f[1]; });
    LABELS.image_url = 'Photo'; LABELS.video_url = 'Video';
    var lines = [];
    lines.push('<p class="ad-plan"><strong>' + plan.rows.length + (plan.rows.length === 1 ? ' stone' : ' stones') + ' in the file.</strong> ' +
      plan.add + ' new, ' + plan.update + ' already in the list (they are updated).</p>');
    if(!plan.hasStock) lines.push('<p class="ad-warn">The file has no stock number column, so every row is added as a new stone. Importing the same file again adds them again.</p>');
    if(plan.skipped) lines.push('<p class="ad-warn">' + plan.skipped + (plan.skipped === 1 ? ' row has' : ' rows have') + ' no stock number and ' + (plan.skipped === 1 ? 'is' : 'are') + ' left out.</p>');
    if(plan.twice) lines.push('<p class="ad-warn">' + plan.twice + (plan.twice === 1 ? ' stock number appears' : ' stock numbers appear') + ' more than once; the last row of each is used.</p>');
    lines.push('<p class="ad-hint">Columns read: ' + esc(plan.known.map(function(c){ return LABELS[c] || c; }).join(', ')) + '.' +
      (plan.extraNames.length ? ' Kept as extra details: ' + esc(plan.extraNames.join(', ')) + '.' : '') + '</p>');
    var head = ['stock_no', 'shape', 'carat', 'color', 'clarity', 'total_price'];
    lines.push('<div class="ad-tablewrap ad-mini"><table class="ad-table"><thead><tr>' + head.map(function(c){ return '<th>' + esc(c === 'total_price' ? 'Price' : LABELS[c]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      plan.rows.slice(0, 5).map(function(r){
        return '<tr>' + head.map(function(c){
          var v = r[c];
          if(c === 'total_price') v = r.total_price != null ? fmtMoney(r.total_price) : r.price_per_ct != null ? fmtMoney(r.price_per_ct) + ' per ct' : '';
          else if(c === 'carat' && v != null) v = fmtCarat(v);
          return '<td>' + esc(v == null ? '' : v) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' + (plan.rows.length > 5 ? '<p class="ad-hint">The first 5 rows are shown.</p>' : ''));
    return lines.join('');
  }
  $('adFile').addEventListener('change', function(e){
    var file = e.target.files && e.target.files[0], msg = $('adImportMsg');
    pending = null; $('adImportGo').disabled = true; $('adPreview').innerHTML = ''; msg.textContent = '';
    if(!file) return;
    $('adPreview').innerHTML = '<p class="ad-hint">Reading ' + esc(file.name) + '…</p>';
    readStockFile(file).then(function(table){
      var plan = planImport(STOCK.stonesFrom(table));
      if(!plan.rows.length){ $('adPreview').innerHTML = ''; msg.textContent = 'The file has a header row but no stones under it.'; return; }
      pending = plan;
      $('adPreview').innerHTML = previewHtml(plan);
      $('adImportGo').disabled = false;
      $('adImportGo').textContent = 'Import ' + plan.rows.length + (plan.rows.length === 1 ? ' stone' : ' stones');
    }).catch(function(err){
      $('adPreview').innerHTML = '';
      msg.textContent = 'The file could not be read: ' + (err && err.message ? err.message : err) + ' Save it as .xlsx or .csv with one header row.';
    });
  });
  $('adImportForm').addEventListener('submit', function(e){
    e.preventDefault();
    var plan = pending; if(!plan || busy) return;
    var on = $('adImpShow').checked, hideRest = $('adImpHide').checked, btn = $('adImportGo'), msg = $('adImportMsg');
    var rows = plan.rows.map(function(r){ var o = {}; for(var k in r) o[k] = r[k]; o.is_active = on; return o; });
    var keyed = rows.filter(function(r){ return r.stock_no; });
    var cols = plan.known.filter(function(c){ return c !== 'stock_no'; }).concat(plan.extraNames.length ? ['extra'] : []).concat(['is_active']);
    var done = 0, hidden = 0;
    busy = true; btn.disabled = true; msg.textContent = '';
    function step(){ btn.textContent = 'Saving ' + done + ' of ' + rows.length + '…'; }
    step();
    chunks(rows, 300, function(part){
      return rpc('admin_import', { p_rows: part, p_columns: cols }).then(check).then(function(){ done += part.length; step(); });
    }).then(function(){
      if(!hideRest) return;
      var inFile = {}; keyed.forEach(function(r){ inFile[r.stock_no.toLowerCase()] = 1; });
      var ids = all.filter(function(o){ return o.is_active && !(o.stock_no && inFile[o.stock_no.toLowerCase()]); }).map(function(o){ return o.id; });
      hidden = ids.length;
      return chunks(ids, 200, function(part){ return rpc('admin_set_active', { p_ids: part, p_active: false }).then(check); });
    }).then(function(){
      $('adImport').close();
      toast('Imported ' + rows.length + (rows.length === 1 ? ' stone: ' : ' stones: ') + plan.add + ' added, ' + plan.update + ' updated.' +
        (hidden ? ' ' + hidden + ' stones that were not in the file are hidden.' : ''));
      return loadAll();
    }).catch(function(err){
      msg.textContent = (done ? 'Saved ' + done + ' of ' + rows.length + ' stones, then Supabase stopped: ' : '') + why(err);
      loadAll();
    }).then(function(){ busy = false; btn.disabled = false; btn.textContent = 'Import'; });
  });

  // ---------- download the stock as CSV ----------
  function exportCsv(){
    if(!all.length){ toast('There is no stock to download yet.'); return; }
    var extra = [];
    all.forEach(function(o){ if(o.extra && typeof o.extra === 'object') Object.keys(o.extra).forEach(function(k){ if(extra.indexOf(k) < 0) extra.push(k); }); });
    var cell = function(v){ v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var nice = function(k){ k = k.replace(/_/g, ' '); return k.charAt(0).toUpperCase() + k.slice(1); };
    var lines = [EXPORT_COLS.map(nice).concat(['On portal']).concat(extra).map(cell).join(',')];
    all.slice().sort(function(a, b){ return a.id - b.id; }).forEach(function(o){
      lines.push(EXPORT_COLS.map(function(k){
        var v = o[k];
        if((k === 'image_url' || k === 'video_url' || k === 'cert_url') && isFile(v)) v = fileUrl(v);
        return cell(v);
      }).concat([o.is_active ? 'Yes' : 'No']).concat(extra.map(function(k){ return cell(o.extra ? o.extra[k] : ''); })).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'), d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = 'caratfinelux-stock-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
  }

  boot();
})();
