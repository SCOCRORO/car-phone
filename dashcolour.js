'use strict';
/*
 * Dash colour: a photo of the car's own cluster turned into the mask that says where the dash colour goes. Written for this
 * page (MIT, see LICENSE). The person lines up four points and taps the numbers; nothing about the dash is guessed.
 *   1. four points of the photo matched to the screen -> the photo flattened to MW x MH
 *   2. the white (and, for a plug-in hybrid, blue) line art picked out: brighter than what is round it, with little colour
 *   3. only a band round each dial's tapped numbers is kept, so the big speed, the gear and the middle stay out
 * What the car takes: MW x MH bytes (a second plane, the blue rings, with a drive mode's own mask) and each dial's numbers
 * as [0..1 of the top number, x, y] on the 1920 x 720 screen.
 */
(function () {
  var MW = 960, MH = 360, el = function (i) { return document.getElementById(i); };
  // the four points on the screen (1920 x 720): the hood hides its top corners, so the top two are where each side goes under it
  var SPOTS = [[0, 273], [1920, 240], [1920, 720], [0, 720]];
  var photo = null, pts = null, flat = null, white = null, blue = null, mask = null, line = null, wiped = null;
  var taps = { speed: [], right: [] }, tool = 'speed', pc = el('cphoto'), mc = el('cmask');

  // the 3 x 3 (last 1) that takes each from[i] to to[i]
  function solve(from, to) {
    var a = [], i, j, k;
    for (i = 0; i < 4; i++) {
      var x = from[i][0], y = from[i][1], u = to[i][0], v = to[i][1];
      a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (i = 0; i < 8; i++) {
      var best = i; for (j = i + 1; j < 8; j++) if (Math.abs(a[j][i]) > Math.abs(a[best][i])) best = j;
      var t = a[i]; a[i] = a[best]; a[best] = t;
      if (Math.abs(a[i][i]) < 1e-9) return null;
      for (j = 0; j < 8; j++) if (j !== i) { var f = a[j][i] / a[i][i]; for (k = i; k < 9; k++) a[j][k] -= f * a[i][k]; }
    }
    return a.map(function (r, n) { return r[8] / r[n]; });
  }
  // the four points must go round a proper four-sided shape
  function convex(p) {
    for (var i = 0; i < 4; i++) { var a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false; }
    return true;
  }
  function flatten() {
    var h = convex(pts) && solve(SPOTS, pts); if (!h) return false;
    var out = new Uint8ClampedArray(MW * MH * 4), W = photo.w, H = photo.h, d = photo.data, o = 0;
    for (var y = 0; y < MH; y++) for (var x = 0; x < MW; x++, o += 4) {
      var X = x * 2 + 1, Y = y * 2 + 1, q = h[6] * X + h[7] * Y + 1, u = (h[0] * X + h[1] * Y + h[2]) / q, v = (h[3] * X + h[4] * Y + h[5]) / q;
      out[o + 3] = 255;
      if (!(u >= 0 && v >= 0 && u < W - 1 && v < H - 1)) continue;
      var x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, p = (y0 * W + x0) * 4, r = p + W * 4;
      for (var c = 0; c < 3; c++) out[o + c] = (d[p + c] * (1 - fx) + d[p + 4 + c] * fx) * (1 - fy) + (d[r + c] * (1 - fx) + d[r + 4 + c] * fx) * fy;
    }
    flat = out; return true;
  }
  // the mean of a square round each pixel
  function around(a, R) {
    var w = MW + 1, s = new Float64Array(w * (MH + 1)), out = new Float32Array(MW * MH), x, y;
    for (y = 0; y < MH; y++) { var row = 0; for (x = 0; x < MW; x++) { row += a[y * MW + x]; s[(y + 1) * w + x + 1] = s[y * w + x + 1] + row; } }
    for (y = 0; y < MH; y++) for (x = 0; x < MW; x++) {
      var x0 = Math.max(0, x - R), x1 = Math.min(MW, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(MH, y + R + 1);
      out[y * MW + x] = (s[y1 * w + x1] - s[y0 * w + x1] - s[y1 * w + x0] + s[y0 * w + x0]) / ((x1 - x0) * (y1 - y0));
    }
    return out;
  }
  function pick() {
    var n = MW * MH, wh = new Float32Array(n), bl = new Float32Array(n), i, p, seen = new Uint32Array(256);
    for (i = 0, p = 0; i < n; i++, p += 4) {
      var r = flat[p], g = flat[p + 1], b = flat[p + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b), sat = hi ? (hi - lo) / hi : 0;
      wh[i] = hi * Math.max(0, Math.min(1, (0.6 - sat) / 0.25));
      bl[i] = b === hi && b > r * 1.25 ? hi * Math.min(1, sat / 0.35) : 0;
      seen[hi]++;
    }
    // as bright as the brightest hundredth of the photo counts as full
    var left = n / 100, top = 255; while (top > 40 && (left -= seen[top]) > 0) top--;
    var cut = (0.30 - 0.22 * +el('clevel').value) * top, wa = around(wh, 14), ba = around(bl, 14);
    white = new Uint8Array(n); blue = new Uint8Array(n);
    for (i = 0; i < n; i++) {
      white[i] = Math.max(0, Math.min(255, (wh[i] - wa[i] - cut) / (0.3 * top) * 255));
      blue[i] = Math.max(0, Math.min(255, (bl[i] - ba[i] - cut) / (0.3 * top) * 255));
    }
  }
  // the middle of the circle nearest to the taps (least squares), in mask pixels
  function middle(t) {
    var a = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], i, j, k;
    t.forEach(function (q) { var x = q[0] / 2, y = q[1] / 2, r = [x, y, 1], z = x * x + y * y; for (i = 0; i < 3; i++) { for (j = 0; j < 3; j++) a[i][j] += r[i] * r[j]; a[i][3] += r[i] * z; } });
    for (i = 0; i < 3; i++) { if (Math.abs(a[i][i]) < 1e-6) return null; for (j = 0; j < 3; j++) if (j !== i) { var f = a[j][i] / a[i][i]; for (k = i; k < 4; k++) a[j][k] -= f * a[i][k]; } }
    return [a[0][3] / a[0][0] / 2, a[1][3] / a[1][1] / 2];
  }
  // keeps a band round the numbers' own path: from inside them to the scale's outer edge
  function band(t, keep) {
    if (t.length < 3) return;
    var m = middle(t); if (!m) return;
    var way = [], i, x, y;
    for (i = 0; i + 1 < t.length; i++) for (var s = 0; s < 1; s += 0.05) way.push([(t[i][0] + (t[i + 1][0] - t[i][0]) * s) / 2, (t[i][1] + (t[i + 1][1] - t[i][1]) * s) / 2]);
    way.push([t[t.length - 1][0] / 2, t[t.length - 1][1] / 2]);
    var far = way.reduce(function (a, q) { return Math.max(a, Math.hypot(q[0] - m[0], q[1] - m[1])); }, 0);
    var reach = far * 0.55;
    for (y = Math.max(0, Math.floor(m[1] - far - reach)); y < Math.min(MH, m[1] + far + reach); y++) for (x = Math.max(0, Math.floor(m[0] - far - reach)); x < Math.min(MW, m[0] + far + reach); x++) {
      var best = 1e9, at = null;
      for (i = 0; i < way.length; i++) { var dx = x - way[i][0], dy = y - way[i][1], d = dx * dx + dy * dy; if (d < best) { best = d; at = way[i]; } }
      var inside = Math.hypot(x - m[0], y - m[1]) < Math.hypot(at[0] - m[0], at[1] - m[1]);
      if (Math.sqrt(best) <= (inside ? far * 0.2 : reach)) keep[y * MW + x] = 1;
    }
  }
  function power() { return el('cright').value === 'power'; }
  function mode() { return el('cmode').value; }
  function hybrid() { return mode() === 'hybrid' || mode() === 'electric'; }
  function build() {
    if (!white) return;
    var keep = new Uint8Array(MW * MH), i; band(taps.speed, keep); band(taps.right, keep);
    var any = taps.speed.length > 2 || taps.right.length > 2;
    mask = new Uint8Array(MW * MH); line = new Uint8Array(MW * MH);
    for (i = 0; i < mask.length; i++) if ((keep[i] || !any) && !wiped[i]) { mask[i] = white[i]; if (hybrid()) line[i] = blue[i]; }
    show();
  }
  function listed(which) { return el(which === 'speed' ? 'cspeednums' : 'crightnums').value.split(/[^0-9.]+/).filter(Boolean).map(Number); }
  // what the picture shows, in mask pixels: the dial being tapped fills it (a finger is wide), rubbing out sees it all
  function part() { return tool === 'speed' ? [0, MW / 2] : tool === 'right' ? [MW / 2, MW / 2] : [0, MW]; }
  var whole = document.createElement('canvas'); whole.width = MW; whole.height = MH;
  function show() {
    var pv = part(), k = MW / pv[1]; mc.width = MW; mc.height = MH * k; var cx = whole.getContext('2d'), im = cx.createImageData(MW, MH), d = im.data;
    for (var i = 0, p = 0; i < MW * MH; i++, p += 4) { var a = Math.max(mask[i], line[i]) / 255; d[p] = flat[p] * 0.45 * (1 - a) + 255 * a; d[p + 1] = flat[p + 1] * 0.45 * (1 - a) + 46 * a; d[p + 2] = flat[p + 2] * 0.45 * (1 - a) + 156 * a; d[p + 3] = 255; }
    cx.putImageData(im, 0, 0); cx = mc.getContext('2d'); cx.drawImage(whole, pv[0], 0, pv[1], MH, 0, 0, mc.width, mc.height); cx.textAlign = 'center'; cx.font = 'bold 22px system-ui, sans-serif'; cx.lineWidth = 3;
    ['speed', 'right'].forEach(function (w) { var l = listed(w); taps[w].forEach(function (q, n) {
      var x = (q[0] / 2 - pv[0]) * k, y = q[1] / 2 * k, s = n < l.length ? String(l[n]) : '?';
      cx.beginPath(); cx.arc(x, y, 8, 0, 7); cx.fillStyle = w === 'speed' ? '#3aa0ff' : '#ffd23a'; cx.fill(); cx.strokeStyle = '#000'; cx.stroke(); cx.strokeText(s, x, y - 13); cx.fillStyle = '#fff'; cx.fillText(s, x, y - 13); }); });
    el('ccount').textContent = 'Speedo: ' + taps.speed.length + ' numbers' + (power() ? '' : ' · Rev counter: ' + taps.right.length + ' numbers');
  }
  function again() { if (!flatten()) { say('The four points crossed over: put each one back on its own corner', 'bad'); return; } pick(); build(); el('cresult').classList.remove('hide'); }

  // the photo with its four points; while one is dragged, what is under the finger shows enlarged at the other side
  function drawPhoto(held) {
    var W = pc.width, H = pc.height, s = W / photo.w, cx = pc.getContext('2d'); cx.drawImage(photo.el, 0, 0, W, H);
    cx.strokeStyle = '#3aa0ff'; cx.lineWidth = 3; cx.beginPath(); pts.forEach(function (p, i) { if (i) cx.lineTo(p[0] * s, p[1] * s); else cx.moveTo(p[0] * s, p[1] * s); }); cx.closePath(); cx.stroke();
    pts.forEach(function (p, i) { cx.beginPath(); cx.arc(p[0] * s, p[1] * s, 20, 0, 7); cx.fillStyle = 'rgba(58,160,255,.35)'; cx.fill(); cx.strokeStyle = '#fff'; cx.stroke(); cx.fillStyle = '#fff'; cx.font = 'bold 22px system-ui, sans-serif'; cx.textAlign = 'center'; if (i !== held) cx.fillText(i + 1, p[0] * s, p[1] * s + 8); });
    if (held === undefined) return;
    var q = pts[held], Z = Math.round(Math.min(W, H) * 0.45), half = Z / s / 6, X = q[0] * s < W / 2 ? W - Z : 0;
    cx.fillStyle = '#000'; cx.fillRect(X, 0, Z, Z); cx.drawImage(photo.el, q[0] - half, q[1] - half, 2 * half, 2 * half, X, 0, Z, Z);
    cx.strokeStyle = '#ffd23a'; cx.lineWidth = 2; cx.strokeRect(X + 1, 1, Z - 2, Z - 2); cx.beginPath(); cx.moveTo(X + Z / 2, Z * 0.3); cx.lineTo(X + Z / 2, Z * 0.7); cx.moveTo(X + Z * 0.3, Z / 2); cx.lineTo(X + Z * 0.7, Z / 2); cx.stroke();
  }
  var held = -1;
  function spot(e, c, w) { var r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * w, (e.clientY - r.top) / r.width * w]; }
  pc.addEventListener('pointerdown', function (e) {
    if (!photo) return; var p = spot(e, pc, photo.w), near = photo.w * 0.12;
    pts.forEach(function (q, i) { var d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < near) { near = d; held = i; } });
    if (held >= 0) { pc.setPointerCapture(e.pointerId); e.preventDefault(); drawPhoto(held); }
  });
  pc.addEventListener('pointermove', function (e) { if (held < 0) return; var p = spot(e, pc, photo.w); pts[held] = [Math.max(0, Math.min(photo.w - 1, p[0])), Math.max(0, Math.min(photo.h - 1, p[1]))]; drawPhoto(held); });
  function onMask(e) { var pv = part(), p = spot(e, mc, pv[1]); return [p[0] + pv[0], p[1]]; }
  function drop() { if (held < 0) return; held = -1; drawPhoto(); again(); }
  pc.addEventListener('pointerup', drop); pc.addEventListener('pointercancel', drop);

  el('cfile').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return; var im = new Image();
    im.onerror = function () { say('This photo did not open. Try a JPEG, or a screenshot of it', 'bad'); };
    im.onload = function () {
      var s = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      var cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src);
      photo = { w: c.width, h: c.height, el: c, data: cx.getImageData(0, 0, c.width, c.height).data };
      pts = [[0.1, 0.35], [0.9, 0.35], [0.9, 0.75], [0.1, 0.75]].map(function (p) { return [p[0] * photo.w, p[1] * photo.h]; });
      taps = { speed: [], right: [] }; wiped = new Uint8Array(MW * MH); mask = null; use('speed');
      pc.width = 1000; pc.height = Math.round(1000 * photo.h / photo.w); el('cline').classList.remove('hide'); el('cresult').classList.add('hide'); drawPhoto();
      say('Drag the four points onto the edges of the screen, in the order shown', 'dim');
    };
    im.src = URL.createObjectURL(f);
  };
  // the tools on the flattened picture: tap the speedo's numbers, tap the rev counter's, rub out
  function use(t) { tool = t; Array.prototype.forEach.call(document.querySelectorAll('#ctools button'), function (b) { b.classList.toggle('on', b.getAttribute('data-tool') === t); }); mc.style.touchAction = t === 'wipe' ? 'none' : 'manipulation'; if (mask) show(); }
  Array.prototype.forEach.call(document.querySelectorAll('#ctools button'), function (b) { b.onclick = function () { use(b.getAttribute('data-tool')); }; });
  mc.addEventListener('click', function (e) { if (!mask || tool === 'wipe') return; if (taps[tool].length >= 25) return; var q = onMask(e); taps[tool].push([q[0] * 2, q[1] * 2]); build(); });
  function wipe(e) { var p = onMask(e), R = 16; for (var y = Math.max(0, p[1] - R | 0); y < Math.min(MH, p[1] + R); y++) for (var x = Math.max(0, p[0] - R | 0); x < Math.min(MW, p[0] + R); x++) if (Math.hypot(x - p[0], y - p[1]) < R) { var i = y * MW + x; wiped[i] = 1; mask[i] = 0; line[i] = 0; } show(); }
  var wiping = false;
  mc.addEventListener('pointerdown', function (e) { if (mask && tool === 'wipe') { wiping = true; mc.setPointerCapture(e.pointerId); wipe(e); } });
  mc.addEventListener('pointermove', function (e) { if (wiping) wipe(e); });
  ['pointerup', 'pointercancel'].forEach(function (n) { mc.addEventListener(n, function () { wiping = false; }); });
  el('cundo').onclick = function () { if (!mask) return; if (tool === 'wipe') wiped = new Uint8Array(MW * MH); else taps[tool].pop(); build(); };
  var later; el('clevel').oninput = function () { clearTimeout(later); later = setTimeout(function () { if (flat) { pick(); build(); } }, 120); };
  ['cspeednums', 'crightnums'].forEach(function (i) { el(i).oninput = function () { if (mask) show(); }; });
  el('cright').onchange = function () { var p = power(); el('crightbox').classList.toggle('hide', p); el('ctoolright').classList.toggle('hide', p); if (p) { taps.right = []; if (tool === 'right') use('speed'); } if (mask) build(); };
  el('cmode').onchange = function () { el('cright').value = hybrid() ? 'power' : 'rev'; el('cright').onchange(); };

  // where the colour sat off in the car: the whole mask and its numbers moved by that much
  function moved(a, dx, dy) { var out = new Uint8Array(a.length); for (var y = 0; y < MH; y++) for (var x = 0; x < MW; x++) { var X = x - dx, Y = y - dy; if (X >= 0 && Y >= 0 && X < MW && Y < MH) out[y * MW + x] = a[Y * MW + X]; } return out; }
  function dial(which, name, dx, dy) {
    var t = taps[which], v = listed(which).slice(0, t.length);
    if (t.length < 3) throw new Error('Tap at least 3 numbers on the ' + name + ', from 0 up');
    if (v.length < t.length) throw new Error('You tapped ' + t.length + ' numbers on the ' + name + ', but only ' + v.length + ' are typed in its list');
    if (v[0] !== 0) throw new Error('The ' + name + '\'s list has to start at 0');
    for (var i = 1; i < v.length; i++) if (v[i] <= v[i - 1]) throw new Error('The ' + name + '\'s numbers have to go up');
    var top = v[v.length - 1], lim = function (n, m) { return Math.round(Math.max(0, Math.min(m, n)) * 10) / 10; };
    return { top: top, path: t.map(function (q, n) { return [v[n] / top, lim(q[0] + dx * 2, 1920), lim(q[1] + dy * 2, 720)]; }) };
  }
  el('csend').onclick = function () {
    if (!mask) return say('Pick a photo and line up its four points first', 'bad');
    var dx = Math.round(+el('cmovex').value / 2), dy = Math.round(+el('cmovey').value / 2), extra, m = mode();
    try {
      var s = dial('speed', 'speedo', dx, dy); if (s.top < 40 || s.top > 400) throw new Error('The speedo\'s last tapped number has to be 40 to 400');
      extra = { speed: s.path, speedTop: s.top, right: power() ? 'power' : 'rev' };
      if (!power()) { var r = dial('right', 'rev counter', dx, dy); if (r.top < 3 || r.top > 12) throw new Error('The rev counter\'s last tapped number has to be 3 to 12'); extra.rev = r.path; extra.revTop = r.top; }
    } catch (e) { return say(e.message, 'bad'); }
    var bytes = moved(mask, dx, dy);
    if (m) { var two = new Uint8Array(bytes.length * 2); two.set(bytes); two.set(moved(line, dx, dy), bytes.length); bytes = two; extra.mode = m; }
    send('dashmask', bytes, extra);
  };
  use('speed');
})();
