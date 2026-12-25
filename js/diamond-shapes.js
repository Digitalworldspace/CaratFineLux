/* CaratFineLux diamond portal: line drawings of the ten common diamond shapes (top view with facets).
   Used for the shape filter and as the picture of a stone that has no photo yet.
   window.CFL_SHAPE_SVG(name) returns an <svg> string drawn in currentColor. */
(function(){
  var C = 32, N = 32;

  function curve(fn){ var p = []; for(var i = 0; i < N; i++){ p.push(fn(Math.PI * 2 * i / N)); } return p; }
  function poly(pts){ return pts.map(function(p){ return [C + p[0], C + p[1]]; }); }
  function scale(pts, k, dy){ return pts.map(function(p){ return [C + (p[0] - C) * k, C + (dy || 0) + (p[1] - C - (dy || 0)) * k]; }); }
  function d(pts){ return 'M' + pts.map(function(p){ return p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join('L') + 'Z'; }
  function line(a, b){ return 'M' + a[0].toFixed(2) + ' ' + a[1].toFixed(2) + 'L' + b[0].toFixed(2) + ' ' + b[1].toFixed(2); }
  function cut(w, h, c){ // rectangle with cut corners, clockwise from top left
    return [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]];
  }

  // brilliant style: outline, table (8 sides), star and girdle facets
  function brilliant(outline, dy){
    var o = poly(outline), n = o.length, step = n / 8, t = [], paths = [d(o)];
    for(var j = 0; j < 8; j++){ t.push(o[Math.round(j * step) % n]); }
    t = scale(t, 0.52, dy);
    paths.push(d(t));
    for(j = 0; j < 8; j++){
      var a = o[Math.round(j * step) % n], m = o[Math.round(j * step + step / 2) % n];
      var tn = t[(j + 1) % 8], tc = t[j];
      paths.push(line(tc, a)); // table corner to girdle (bezel line)
      var mid = [(tc[0] + tn[0]) / 2, (tc[1] + tn[1]) / 2];
      paths.push(line(tc, m), line(tn, m)); // star facet to girdle
      paths.push(line(mid, m));
    }
    return paths;
  }

  // step cut (emerald, asscher): rings of the outline and corner lines
  function step(outline, rings){
    var o = poly(outline), paths = [d(o)], prev = o;
    rings.forEach(function(k){ var r = scale(o, k); paths.push(d(r)); prev = r; });
    o.forEach(function(p, i){ paths.push(line(p, prev[i])); });
    return paths;
  }

  // square brilliants (princess, radiant): outline, table, kite lines to corners and edge middles
  function square(outline){
    var o = poly(outline), n = o.length, paths = [d(o)], t = scale(o, 0.5);
    paths.push(d(t));
    for(var i = 0; i < n; i++){
      var a = o[i], b = o[(i + 1) % n], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      paths.push(line(t[i], a), line(t[i], mid), line(t[(i + 1) % n], mid));
    }
    return paths;
  }

  var SHAPES = {
    Round: function(){ return brilliant(curve(function(a){ return [26 * Math.sin(a), -26 * Math.cos(a)]; })); },
    Oval: function(){ return brilliant(curve(function(a){ return [19 * Math.sin(a), -27 * Math.cos(a)]; })); },
    Cushion: function(){
      return brilliant(curve(function(a){
        var s = Math.sin(a), c = Math.cos(a), p = 2 / 3.2;
        return [24 * Math.sign(s) * Math.pow(Math.abs(s), p), -24 * Math.sign(c) * Math.pow(Math.abs(c), p)];
      }));
    },
    Pear: function(){
      return brilliant(curve(function(a){ return [22 * Math.sin(a) * Math.abs(Math.sin(a / 2)), -27 * Math.cos(a) + 2]; }), 4);
    },
    Marquise: function(){ return brilliant(curve(function(a){ return [16 * Math.sin(a) * Math.abs(Math.sin(a)), -28 * Math.cos(a)]; })); },
    Heart: function(){
      return brilliant(curve(function(a){
        var x = 16 * Math.pow(Math.sin(a + Math.PI), 3);
        var y = 13 * Math.cos(a + Math.PI) - 5 * Math.cos(2 * (a + Math.PI)) - 2 * Math.cos(3 * (a + Math.PI)) - Math.cos(4 * (a + Math.PI));
        return [x * 1.62, -y * 1.62 - 3];
      }), -2);
    },
    Emerald: function(){ return step(cut(17, 25, 6), [0.78, 0.56]); },
    Asscher: function(){ return step(cut(24, 24, 9), [0.74, 0.5]); },
    Princess: function(){ return square([[-24, -24], [24, -24], [24, 24], [-24, 24]]); },
    Radiant: function(){ return square(cut(18, 25, 5)); },
    Hexagonal: function(){
      var pts = []; for(var k = 0; k < 6; k++){ var a = Math.PI / 3 * k + Math.PI / 6; pts.push([27 * Math.cos(a), 27 * Math.sin(a)]); }
      return square(pts);
    },
    Triangular: function(){ return square([[0, -25], [25, 18], [-25, 18]]); },
    Baguette: function(){ return step([[-12, -26], [12, -26], [12, 26], [-12, 26]], [0.62]); },
    'Tapered baguette': function(){ return step([[-14, -26], [14, -26], [8, 26], [-8, 26]], [0.62]); },
    Capsule: function(){
      return brilliant(curve(function(a){ var s = Math.sin(a), c = Math.cos(a); return [15 * Math.sign(s) * Math.pow(Math.abs(s), 0.45), -27 * c]; }));
    },
    Portuguese: function(){ return brilliant(curve(function(a){ return [26 * Math.sin(a), -26 * Math.cos(a)]; })); }
  };
  var ALIAS = { hexagon: 'Hexagonal', hexagonal: 'Hexagonal', trillion: 'Triangular', triangle: 'Triangular', triangular: 'Triangular',
    baguette: 'Baguette', 'tapered baguette': 'Tapered baguette', capsule: 'Capsule', portuguese: 'Portuguese' };
  function shapeKey(name){
    if(SHAPES[name]) return name;
    var k = ALIAS[String(name || '').toLowerCase().trim()];
    return k && SHAPES[k] ? k : null;
  }
  var ORDER = ['Round', 'Oval', 'Pear', 'Emerald', 'Cushion', 'Princess', 'Radiant', 'Marquise', 'Heart', 'Asscher'];
  var cache = {};

  window.CFL_SHAPES = ORDER;
  window.CFL_SHAPE_HAS = function(name){ return !!shapeKey(name); };
  window.CFL_SHAPE_SVG = function(name, cls){
    var key = shapeKey(name) || 'Round';
    if(!cache[key]){ cache[key] = SHAPES[key]().join(''); }
    return '<svg class="' + (cls || 'dshape') + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<path d="' + cache[key] + '" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
  };
})();
