/* CaratFineLux home page: the stone in the header.
   A photo of the stone shows at once; then the stone turns in 3D (js/hero-stone-3d.js, loaded after the page),
   and the buyer can drag it, pick another stone below it, and tap it to see those stones in stock. */
(function(){
  'use strict';
  var GRADES = 'D,E,F,G,H,I,J,K,L,M,N,O,P,Q,R,S,T,U,V,W,X,Y,Z';
  // each stone is one shape in one colour that is in stock; m = measurements (mm) for the 3D cut
  var STONES = [
    { key: 'emerald-green', name: 'green emerald cut', shape: 'Emerald', colour: 'Green', look: 'Vivid Green', m: '10.20*7.20*4.60' },
    { key: 'pear-pink', name: 'pink pear', shape: 'Pear', colour: 'Pink', look: 'Vivid Pink', m: '11.00*7.00*4.30' },
    { key: 'round-white', name: 'white round', shape: 'Round', colour: 'white', look: 'D', m: '7.60*7.62*4.70' },
    { key: 'heart-green', name: 'green heart', shape: 'Heart', colour: 'Green', look: 'Vivid Green', m: '7.40*7.90*4.70' },
    { key: 'hexagonal-yellow', name: 'yellow hexagonal', shape: 'Hexagonal', colour: 'Yellow', look: 'Intense Yellow', m: '9.40*7.20*4.70' },
    { key: 'marquise-white', name: 'white marquise', shape: 'Marquise', colour: 'white', look: 'E', m: '10.20*5.10*3.40' },
    { key: 'portuguese-blue', name: 'blue Portuguese cut', shape: 'Portuguese', colour: 'Blue', look: 'Vivid Blue', m: '7.90*7.88*5.05' }
  ];
  var SB = { url: 'https://mipngqdpapqbwjrdowpp.supabase.co', table: 'diamonds',
    key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1pcG5ncWRwYXBxYndqcmRvd3BwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgyMDA5MTAsImV4cCI6MjExMzc3NjkxMH0.jZVVBI9RoHhs_pzr7OXLv7hyfNEyARcjQJeCjko2m_0' };

  var stage = document.querySelector('.hs3d');
  if(!stage) return;
  var link = stage.querySelector('.hs3d-link'), poster = stage.querySelector('.hs3d-poster');
  var chips = [].slice.call(document.querySelectorAll('.hs3d-chip'));
  var cta = document.querySelector('.hs3d-cta');
  var cur = 0, view = null, counts = null;

  function href(s){ return 'diamonds.html#shape=' + s.shape + '&color=' + (s.colour === 'white' ? GRADES : s.colour); }
  function ctaText(s){
    var n = counts ? counts[s.shape + '|' + s.colour] : 0;
    return 'See ' + (n ? n + ' ' : '') + s.name + ' diamonds in stock';
  }
  function fields(s){ return { shape: s.shape, measurements: s.m, color: s.look, colorName: s.colour === 'white' ? 'white' : s.colour }; }
  function show(i){
    cur = i; var s = STONES[i];
    chips.forEach(function(c, j){ c.setAttribute('aria-pressed', j === i ? 'true' : 'false'); });
    link.href = href(s); link.setAttribute('aria-label', 'See ' + s.name + ' diamonds in stock');
    poster.src = 'images/hero/' + s.key + '.webp';
    cta.href = href(s); cta.textContent = ctaText(s);
    if(view) view.set(fields(s));
  }
  chips.forEach(function(c, i){ c.addEventListener('click', function(){ if(i !== cur) show(i); }); });

  // how many of each are in stock now (the public key can only read the stones on show)
  if(window.fetch){
    fetch(SB.url + '/rest/v1/' + SB.table + '?select=shape,color,extra&limit=5000', { headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key } })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(list){
        if(!Array.isArray(list)) return;
        counts = {};
        list.forEach(function(o){
          var fancy = o.extra && (o.extra['Fancy Color'] || o.extra['Fancy Colour']);
          var col = fancy ? String(fancy).trim().charAt(0).toUpperCase() + String(fancy).trim().slice(1).toLowerCase() : (/^[D-Z]/i.test(String(o.color || '')) ? 'white' : '');
          var k = String(o.shape || '').trim() + '|' + col;
          counts[k] = (counts[k] || 0) + 1;
        });
        cta.textContent = ctaText(STONES[cur]);
      }).catch(function(){});
  }

  // the stone in 3D, once the page has loaded; the photo stays where 3D is not available
  function canWebGL(){
    try{ var c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }catch(e){ return false; }
  }
  function load3d(){
    if(!canWebGL() || (navigator.connection && navigator.connection.saveData)) return;
    var src = new URL('js/hero-stone-3d.js', document.baseURI).href;
    var imp; try{ imp = new Function('u', 'return import(u)'); }catch(e){ return; }
    imp(src).then(function(m){
      view = m.mountStone(stage, fields(STONES[cur]), { onTap: function(){ location.href = href(STONES[cur]); } });
      return view.ready;
    }).then(function(){ stage.classList.add('is-3d'); }).catch(function(){ /* the photo stays */ });
  }
  if(document.readyState === 'complete') setTimeout(load3d, 300);
  else window.addEventListener('load', function(){ setTimeout(load3d, 300); });
})();
