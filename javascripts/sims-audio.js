/* Multimedia and Application - Unit 2 sound and audio simulations (Web Audio)
   Copyright (c) 2026 Er. Harish Thagunna. All rights reserved.
   Everything runs in the browser. The microphone is used only when you press a
   "record" or "live" button, and the audio never leaves your device. */
(function () {
  "use strict";

  /* ================= shared helpers ================= */
  var SR = 48000; // processing rate for generated / recorded clips
  var A = { ctx: null, master: null };
  function ac() {
    if (!A.ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) throw new Error("This browser does not support Web Audio.");
      A.ctx = new C();
      A.comp = A.ctx.createDynamicsCompressor();
      A.comp.threshold.value = -10; A.comp.ratio.value = 8;
      A.master = A.ctx.createGain(); A.master.gain.value = 0.9;
      A.master.connect(A.comp); A.comp.connect(A.ctx.destination);
    }
    if (A.ctx.state === "suspended") A.ctx.resume();
    return A.ctx;
  }
  var stoppers = [];
  function onStop(fn) { stoppers.push(fn); return fn; }
  function stopAll() { stoppers.slice().forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "on") { for (var ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); }
      else if (k === "html") e.innerHTML = attrs[k];
      else if (k === "text") e.textContent = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function btn(label, onclick, primary, title) {
    var b = h("button", { type: "button", "class": "btn-s" + (primary ? " primary" : ""), title: title || label }, [label]);
    b.addEventListener("click", onclick); return b;
  }
  function slider(parent, label, min, max, val, step, fmt, cb) {
    var w = h("label", { "class": "sim-ctl" }), out = h("b"), inp = h("input", { type: "range", min: min, max: max, value: val, step: step || 1, "aria-label": label });
    function upd() { out.textContent = fmt ? fmt(+inp.value) : inp.value; }
    inp.addEventListener("input", function () { upd(); cb(+inp.value); }); upd();
    w.appendChild(h("span", null, [label])); w.appendChild(inp); w.appendChild(out); parent.appendChild(w);
    inp.set = function (v) { inp.value = v; upd(); };
    return inp;
  }
  function select(parent, label, opts, val, cb) {
    var w = h("label", { "class": "sim-ctl" }), s = h("select", { "class": "sim-text", "aria-label": label });
    opts.forEach(function (o) { var op = h("option", { value: o[0] }, [o[1]]); if (String(o[0]) === String(val)) op.selected = true; s.appendChild(op); });
    s.addEventListener("change", function () { cb(s.value); });
    w.appendChild(h("span", null, [label])); w.appendChild(s); parent.appendChild(w); return s;
  }
  function row(cls) { return h("div", { "class": cls || "sim-controls" }); }
  function note(html) { return h("div", { "class": "sim-out", html: html }); }

  function canvas(W, H, label) {
    var c = h("canvas", { "class": "asim-canvas", role: "img", "aria-label": label || "simulation display" });
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr; c.height = H * dpr; c.style.aspectRatio = W + " / " + H;
    var g = c.getContext("2d"); g.scale(dpr, dpr);
    return { c: c, g: g, W: W, H: H, clear: function () { g.clearRect(0, 0, W, H); } };
  }
  function ink() { return getComputedStyle(document.body).color || "#222"; }
  var COL = { a: "#6366f1", b: "#ec4899", c: "#10b981", d: "#f59e0b", e: "#06b6d4", r: "#ef4444", grid: "rgba(128,128,128,.28)", soft: "rgba(128,128,128,.12)" };
  function txt(g, s, x, y, col, size, align, bold) {
    g.fillStyle = col || ink(); g.font = (bold ? "700 " : "500 ") + (size || 12) + "px Inter, system-ui, sans-serif";
    g.textAlign = align || "left"; g.textBaseline = "middle"; g.fillText(s, x, y);
  }
  function lineP(g, pts, col, w) { g.strokeStyle = col; g.lineWidth = w || 2; g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); }
  function seg(g, x1, y1, x2, y2, col, w, dash) { g.strokeStyle = col; g.lineWidth = w || 1; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); }
  function arrow(g, x1, y1, x2, y2, col) {
    seg(g, x1, y1, x2, y2, col, 2); var a = Math.atan2(y2 - y1, x2 - x1), L = 8;
    g.fillStyle = col; g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - L * Math.cos(a - .45), y2 - L * Math.sin(a - .45)); g.lineTo(x2 - L * Math.cos(a + .45), y2 - L * Math.sin(a + .45)); g.closePath(); g.fill();
  }
  function fmtHz(f) { return f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2) + " kHz" : Math.round(f) + " Hz"; }
  function fmtBytes(b) { if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB"; if (b >= 1048576) return (b / 1048576).toFixed(2) + " MB"; if (b >= 1024) return (b / 1024).toFixed(1) + " KB"; return Math.round(b) + " B"; }
  function fmtRate(bps) { return bps >= 1e6 ? (bps / 1e6).toFixed(2) + " Mbit/s" : bps >= 1000 ? (bps / 1000).toFixed(bps >= 1e5 ? 0 : 1) + " kbit/s" : Math.round(bps) + " bit/s"; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* play a Float32Array clip; returns stop() */
  var current = null;
  function playClip(data, rate, onend) {
    var ctx = ac(); if (current) current.stop();
    var buf = ctx.createBuffer(1, data.length, rate); buf.getChannelData(0).set(data);
    var src = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = 0.9;
    src.buffer = buf; src.connect(g); g.connect(A.master); src.start();
    var me = { stop: function () { try { src.stop(); } catch (e) { /* already stopped */ } if (current === me) current = null; } };
    src.onended = function () { if (current === me) current = null; if (onend) onend(); };
    current = me; return me;
  }
  onStop(function () { if (current) current.stop(); });

  /* ---- DSP: RBJ biquads (run in JS) ---- */
  function bq(type, f, Q, sr) {
    var w = 2 * Math.PI * f / sr, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * Q), b0, b1, b2, a0, a1, a2;
    if (type === "lp") { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
    else if (type === "hp") { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; } // band-pass, 0 dB peak
    a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al;
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }
  function bqRun(c, x, out) {
    out = out || new Float32Array(x.length);
    for (var i = 0; i < x.length; i++) {
      var y = c.b0 * x[i] + c.b1 * c.x1 + c.b2 * c.x2 - c.a1 * c.y1 - c.a2 * c.y2;
      c.x2 = c.x1; c.x1 = x[i]; c.y2 = c.y1; c.y1 = y; out[i] = y;
    }
    return out;
  }
  /* 8th-order low-pass (four Butterworth sections) */
  function lowpass(x, fc, sr) {
    var Qs = [0.5098, 0.6013, 0.9000, 2.5629], y = x;
    fc = Math.min(fc, sr * 0.49);
    Qs.forEach(function (Q) { y = bqRun(bq("lp", fc, Q, sr), y); });
    return y;
  }
  function resampleDown(x, srIn, srOut) { // integer-ratio decimation with anti-alias filter
    var r = Math.round(srIn / srOut), y = lowpass(x, srOut * 0.45, srIn), o = new Float32Array(Math.floor(x.length / r));
    for (var i = 0; i < o.length; i++) o[i] = y[i * r]; return o;
  }
  function normalize(x, peak) { var m = 0; for (var i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); if (m > 0) { var k = (peak || 0.8) / m; for (i = 0; i < x.length; i++) x[i] *= k; } return x; }

  /* radix-2 FFT magnitude (dB) of a frame */
  function spectrum(x, start, N) {
    var re = new Float64Array(N), im = new Float64Array(N);
    for (var i = 0; i < N; i++) { var w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); re[i] = (x[start + i] || 0) * w; }
    for (var j = 0, k = 1; k < N; k++) { var bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (k < j) { var t = re[k]; re[k] = re[j]; re[j] = t; t = im[k]; im[k] = im[j]; im[j] = t; } }
    for (var len = 2; len <= N; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (var s = 0; s < N; s += len) {
        var cr = 1, ci = 0;
        for (var m = 0; m < len / 2; m++) {
          var ar = re[s + m], ai = im[s + m], br = re[s + m + len / 2] * cr - im[s + m + len / 2] * ci, bi = re[s + m + len / 2] * ci + im[s + m + len / 2] * cr;
          re[s + m] = ar + br; im[s + m] = ai + bi; re[s + m + len / 2] = ar - br; im[s + m + len / 2] = ai - bi;
          var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
    var out = new Float32Array(N / 2);
    for (i = 0; i < N / 2; i++) out[i] = 20 * Math.log10(Math.sqrt(re[i] * re[i] + im[i] * im[i]) / (N / 4) + 1e-9);
    return out;
  }

  /* autocorrelation pitch estimate; returns Hz or 0 if unvoiced */
  function pitchOf(x, start, N, sr, fmin, fmax) {
    var e = 0, i; for (i = 0; i < N; i++) { var v = x[start + i] || 0; e += v * v; }
    if (e / N < 1e-5) return 0;
    var best = 0, bestLag = 0, lo = Math.floor(sr / fmax), hi = Math.floor(sr / fmin);
    for (var lag = lo; lag <= hi; lag++) {
      var c = 0; for (i = 0; i < N - lag; i++) c += (x[start + i] || 0) * (x[start + i + lag] || 0);
      c /= e; if (c > best) { best = c; bestLag = lag; }
    }
    return best > 0.35 ? sr / bestLag : 0;
  }

  /* ---- built-in clips (generated, so nothing is downloaded) ---- */
  function clipMelody() { // a short plucked tune with a hi-hat, rich in high harmonics
    var notes = [[392, 0, .35], [440, .35, .35], [523.25, .7, .35], [587.33, 1.05, .35], [659.25, 1.4, .7], [587.33, 2.1, .35], [523.25, 2.45, .7]];
    var T = 3.3, x = new Float32Array(Math.floor(T * SR));
    notes.forEach(function (n) {
      var f = n[0], s0 = Math.floor(n[1] * SR), L = Math.floor((n[2] + .5) * SR);
      for (var i = 0; i < L && s0 + i < x.length; i++) {
        var t = i / SR, v = 0;
        for (var k = 1; k <= 14; k++) { if (f * k > 20000) break; v += Math.sin(2 * Math.PI * f * k * t) / k * Math.exp(-t * (2 + k * .9)); }
        x[s0 + i] += v * Math.min(1, t * 400) * .5;
      }
    });
    var seed = 1; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; }
    for (var b = 0; b < 7; b++) { var s0 = Math.floor((b * .35 + .175) * SR), prev = 0; for (var i = 0; i < SR * .08; i++) { var r = rnd(), hp = r - prev; prev = r; x[s0 + i] += hp * .18 * Math.exp(-i / (SR * .015)); } }
    return normalize(x, .8);
  }
  function clipSweep() { // logarithmic sweep 100 Hz -> 16 kHz
    var T = 5, x = new Float32Array(T * SR), ph = 0;
    for (var i = 0; i < x.length; i++) { var t = i / SR, f = 100 * Math.pow(160, t / T); ph += 2 * Math.PI * f / SR; x[i] = .6 * Math.sin(ph) * Math.min(1, t * 20, (T - t) * 20); }
    return x;
  }
  /* a synthetic "na-ma-ste" made with a formant synthesiser, twice (falling, then rising pitch) */
  var VOW = { a: [730, 1090, 2440], i: [270, 2290, 3010], u: [300, 870, 2240], e: [530, 1840, 2480], o: [570, 840, 2410], N: [250, 1700, 2600], M: [250, 1100, 2400] };
  function clipNamaste() {
    var plan = [["sil", .30], ["N", .07], ["a", .17], ["M", .08], ["a", .15], ["s", .13], ["sil", .05], ["t", .02], ["e", .26], ["sil", .45],
      ["N", .07], ["a", .17], ["M", .08], ["a", .15], ["s", .13], ["sil", .05], ["t", .02], ["e", .32], ["sil", .30]];
    var total = plan.reduce(function (a, p) { return a + p[1]; }, 0), x = new Float32Array(Math.floor(total * SR));
    var res = [bq("bp", 500, 5, SR), bq("bp", 1500, 12, SR), bq("bp", 2500, 15, SR)], ph = 0, seed = 7, t0 = 0, first = .3 + .07 + .17 + .08 + .15 + .13 + .05 + .02 + .26 + .45;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; }
    var cur = VOW.a.slice();
    plan.forEach(function (p) {
      var n = Math.floor(p[1] * SR), s0 = Math.floor(t0 * SR), F = VOW[p[0]];
      for (var i = 0; i < n && s0 + i < x.length; i++) {
        var tt = (s0 + i) / SR, second = tt > first, k = (tt - (second ? first : .3)) / .95;
        var f0 = second ? 115 + 70 * k : 150 - 40 * k; // falling, then rising (question) intonation
        if (i % 240 === 0 && F) { // update formants every 5 ms with smoothing
          for (var j = 0; j < 3; j++) { cur[j] += (F[j] - cur[j]) * .35; var Q = cur[j] / [90, 110, 170][j], c = bq("bp", cur[j], Q, SR); res[j].b0 = c.b0; res[j].b1 = c.b1; res[j].b2 = c.b2; res[j].a1 = c.a1; res[j].a2 = c.a2; }
        }
        var env = Math.min(1, i / (SR * .015), (n - i) / (SR * .015)), v = 0;
        if (F) {
          ph += f0 / SR; if (ph >= 1) ph -= 1;
          var src = (ph < .6 ? Math.sin(Math.PI * ph / .6) : 0) - .38; // Rosenberg-like glottal pulse
          var o = 0, w = [1, .55, .3];
          for (j = 0; j < 3; j++) { var c2 = res[j], y = c2.b0 * src + c2.b1 * c2.x1 + c2.b2 * c2.x2 - c2.a1 * c2.y1 - c2.a2 * c2.y2; c2.x2 = c2.x1; c2.x1 = src; c2.y2 = c2.y1; c2.y1 = y; o += y * w[j]; }
          v = o * (p[0] === "N" || p[0] === "M" ? .45 : 1) * env;
        } else if (p[0] === "s") v = rnd() * .22 * env * (1 + Math.sin(i * 1.7) * .2);
        else if (p[0] === "t") v = rnd() * .35 * Math.exp(-i / (SR * .006));
        x[s0 + i] = v;
      }
      t0 += p[1];
    });
    var hpF = bq("hp", 60, .7, SR); x = bqRun(hpF, x);
    return normalize(lowpass(x, 7000, SR), .8);
  }
  var CLIPS = {};
  function clip(name) { if (!CLIPS[name]) CLIPS[name] = name === "melody" ? clipMelody() : name === "sweep" ? clipSweep() : clipNamaste(); return CLIPS[name]; }

  /* ---- microphone recording -> Float32Array at 48 kHz ---- */
  function record(seconds, status) {
    return new Promise(function (resolve, reject) {
      if (!navigator.mediaDevices || !window.MediaRecorder) { reject(new Error("Recording is not supported in this browser.")); return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var rec = new MediaRecorder(stream), parts = [], left = seconds;
        rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
        rec.onstop = function () {
          stream.getTracks().forEach(function (t) { t.stop(); });
          new Blob(parts, { type: rec.mimeType }).arrayBuffer().then(function (ab) {
            var off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, SR, SR);
            return off.decodeAudioData(ab);
          }).then(function (buf) { var d = buf.getChannelData(0); resolve(normalize(new Float32Array(d), .8)); }).catch(reject);
        };
        rec.start();
        status("Recording… " + left + " s");
        var iv = setInterval(function () { left--; if (left > 0) status("Recording… " + left + " s"); else { clearInterval(iv); status("Processing…"); rec.stop(); } }, 1000);
      }).catch(function () { reject(new Error("Microphone permission was refused.")); });
    });
  }

  /* small waveform thumbnail */
  function thumb(cv, x, col) {
    var g = cv.g, W = cv.W, H = cv.H; cv.clear(); g.fillStyle = COL.soft; g.fillRect(0, 0, W, H);
    var step = x.length / W; g.strokeStyle = col; g.lineWidth = 1; g.beginPath();
    for (var i = 0; i < W; i++) { var mn = 1, mx = -1; for (var j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) { var v = x[j] || 0; if (v < mn) mn = v; if (v > mx) mx = v; } g.moveTo(i + .5, H / 2 - mx * H / 2); g.lineTo(i + .5, H / 2 - mn * H / 2 + .5); }
    g.stroke();
  }

  /* tone helper: one oscillator routed through a gain; live-updatable */
  function Tone() {
    var t = { osc: null, gain: null, playing: false };
    t.start = function (type, f, g, wave) {
      var ctx = ac(); t.stop();
      t.osc = ctx.createOscillator(); t.gain = ctx.createGain();
      if (wave) t.osc.setPeriodicWave(wave); else t.osc.type = type || "sine";
      t.osc.frequency.value = f; t.gain.gain.value = 0;
      t.gain.gain.setTargetAtTime(g, ctx.currentTime, 0.015);
      t.osc.connect(t.gain); t.gain.connect(A.master); t.osc.start(); t.playing = true;
    };
    t.set = function (f, g) {
      if (!t.playing) return; var now = A.ctx.currentTime;
      if (f != null) t.osc.frequency.setTargetAtTime(f, now, 0.02);
      if (g != null) t.gain.gain.setTargetAtTime(g, now, 0.02);
    };
    t.stop = function () {
      if (!t.playing) return; var o = t.osc, gg = t.gain, now = A.ctx.currentTime;
      gg.gain.cancelScheduledValues(now); gg.gain.setTargetAtTime(0, now, 0.015);
      setTimeout(function () { try { o.stop(); o.disconnect(); gg.disconnect(); } catch (e) { /* ignore */ } }, 120);
      t.playing = false;
    };
    onStop(t.stop); return t;
  }
  function noiseBuffer(sec) {
    var ctx = ac(), b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b;
  }
  var NOTE = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  function noteName(f) { var n = Math.round(12 * Math.log2(f / 440) + 69), cents = Math.round(100 * (12 * Math.log2(f / 440) + 69 - n)); return NOTE[(n % 12 + 12) % 12] + (Math.floor(n / 12) - 1) + (cents ? " " + (cents > 0 ? "+" : "") + cents + " cents" : ""); }
  function fmtT(s) { if (!s) return "0"; return s >= 1 ? s.toFixed(2) + " s" : s >= 1e-3 ? (s * 1e3).toFixed(s >= 0.01 ? 2 : 3) + " ms" : (s * 1e6).toFixed(1) + " µs"; }
  function fmtLen(m) { return m >= 1 ? m.toFixed(2) + " m" : m >= 0.01 ? (m * 100).toFixed(1) + " cm" : (m * 1000).toFixed(1) + " mm"; }
  function shape(type, p) {
    p -= Math.floor(p);
    if (type === "square") return p < 0.5 ? 1 : -1;
    if (type === "triangle") return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
    if (type === "sawtooth") return p < 0.5 ? 2 * p : 2 * p - 2;
    return Math.sin(2 * Math.PI * p);
  }
  function axes(g, W, H, top, bot, left) {
    g.fillStyle = COL.soft; g.fillRect(left, top, W - left - 8, H - top - bot);
    for (var k = 1; k < 10; k++) seg(g, left + (W - left - 8) * k / 10, top, left + (W - left - 8) * k / 10, H - bot, COL.grid, 1);
    seg(g, left, (top + H - bot) / 2, W - 8, (top + H - bot) / 2, COL.grid, 1.5);
  }

  /* ================= 1. waveform explorer ================= */
  function sWave(root) {
    var st = { f: 440, a: 0.8, type: "sine", view: "periods", sweeping: false }, tone = Tone();
    var cv = canvas(720, 250, "Waveform with period and amplitude marked"), bar = canvas(720, 172, "Frequency ranges with the current frequency marked");
    var c1 = row(), c2 = row(), out = note("");
    var fS = slider(c1, "Frequency", 0, 1000, 0, 1, function (v) { return fmtHz(st.f); }, function (v) { st.f = 20 * Math.pow(1000, v / 1000); st.f = st.f < 100 ? Math.round(st.f) : st.f < 1000 ? Math.round(st.f / 5) * 5 : Math.round(st.f / 50) * 50; tone.set(st.f); draw(); });
    fS.set(1000 * Math.log(440 / 20) / Math.log(1000));
    slider(c1, "Amplitude", 0, 100, 80, 1, function (v) { return v + "%"; }, function (v) { st.a = v / 100; tone.set(null, st.a * 0.35); draw(); });
    select(c2, "Shape", [["sine", "Sine (pure tone)"], ["square", "Square"], ["triangle", "Triangle"], ["sawtooth", "Sawtooth"]], "sine", function (v) { st.type = v; if (tone.playing) tone.osc.type = v; draw(); });
    select(c2, "View", [["periods", "Zoom to 3 periods"], ["fixed", "Fixed 10 ms window"]], "periods", function (v) { st.view = v; draw(); });
    var playB = btn("▶ Play tone", function () { if (tone.playing) { tone.stop(); playB.textContent = "▶ Play tone"; } else { stopAll(); tone.start(st.type, st.f, st.a * 0.35); playB.textContent = "■ Stop"; } }, true);
    var sweepB = btn("Hearing test sweep 20 Hz → 20 kHz", sweep);
    c2.appendChild(playB); c2.appendChild(sweepB);
    onStop(function () { playB.textContent = "▶ Play tone"; st.sweeping = false; sweepB.textContent = "Hearing test sweep 20 Hz → 20 kHz"; });
    [c1, c2, cv.c, bar.c, out].forEach(function (e) { root.appendChild(e); });

    function sweep() {
      if (st.sweeping) { stopAll(); return; }
      stopAll(); var ctx = ac(), T = 14; tone.start("sine", 20, 0.25); tone.osc.frequency.setValueAtTime(20, ctx.currentTime); tone.osc.frequency.exponentialRampToValueAtTime(20000, ctx.currentTime + T);
      st.sweeping = true; sweepB.textContent = "■ Stop sweep"; var t0 = ctx.currentTime;
      (function tick() {
        if (!st.sweeping) return; var e = ctx.currentTime - t0;
        if (e >= T) { stopAll(); out.insertAdjacentHTML("afterbegin", "<p class='ok'>Sweep finished. The frequency where the sound vanished for you is your upper hearing limit (with these speakers).</p>"); return; }
        st.f = 20 * Math.pow(1000, e / T); fS.set(1000 * e / T); draw(); requestAnimationFrame(tick);
      })();
    }
    function draw() {
      var g = cv.g, W = cv.W, H = cv.H, L = 50, top = 14, bot = 40, mid = (top + H - bot) / 2, amp = (H - top - bot) / 2 - 8;
      cv.clear(); axes(g, W, H, top, bot, L);
      var win = st.view === "periods" ? 3 / st.f : 0.01, n = 1400, pts = [];
      for (var i = 0; i <= n; i++) { var t = win * i / n; pts.push([L + (W - L - 8) * i / n, mid - amp * st.a * shape(st.type, st.f * t)]); }
      lineP(g, pts, COL.a, 2.4);
      txt(g, "+1", L - 8, mid - amp, null, 11, "right"); txt(g, "0", L - 8, mid, null, 11, "right"); txt(g, "−1", L - 8, mid + amp, null, 11, "right");
      txt(g, "air pressure ↑", L + 6, top + 8, COL.a, 10, "left", true);
      for (var k = 0; k <= 10; k += 2) txt(g, fmtT(win * k / 10).replace(" ", " "), L + (W - L - 8) * k / 10, H - bot + 14, null, 10, k ? k === 10 ? "right" : "center" : "left");
      txt(g, "time →", W - 10, H - 8, null, 11, "right");
      if (st.view === "periods" || win * st.f <= 30) {
        // period arrow: one full cycle, from 0 to T
        var x0 = L, x1 = L + (W - L - 8) / (win * st.f), y = H - bot - 8;
        if (x1 - x0 > 30) { arrow(g, (x0 + x1) / 2, y, x1, y, COL.b); arrow(g, (x0 + x1) / 2, y, x0 + 1, y, COL.b); txt(g, "period T = " + fmtT(1 / st.f), (x0 + x1) / 2, y - 12, COL.b, 12, "center", true); seg(g, x1, top, x1, H - bot, COL.b, 1, [4, 4]); }
        // amplitude arrow at first peak
        var peakP = st.type === "sine" || st.type === "triangle" ? 0.25 : st.type === "square" ? 0.1 : 0.49, xp = L + (W - L - 8) * peakP / (win * st.f);
        if (st.a > 0.05 && xp < W - 60) { arrow(g, xp, mid, xp, mid - amp * st.a + 2, COL.d); txt(g, "amplitude", xp + 6, mid - amp * st.a / 2, COL.d, 12, "left", true); }
      } else txt(g, Math.round(win * st.f) + " cycles in 10 ms: too many to see one by one. Switch to “Zoom to 3 periods”.", W / 2, top + 14, COL.r, 12, "center", true);
      drawBar();
      var cat = st.f < 20 ? "infrasound" : st.f <= 20000 ? "audible sound" : "ultrasound";
      out.innerHTML = "<p><b>f = " + fmtHz(st.f) + "</b> → period T = 1/f = <b>" + fmtT(1 / st.f) + "</b>; wavelength in air λ = 343 / f = <b>" + fmtLen(343 / st.f) + "</b>; musical note ≈ <b>" + noteName(st.f) + "</b> (" + cat + ").</p>" +
        "<p>Higher frequency → shorter period → higher pitch. Larger amplitude → bigger pressure swing → louder sound. The shape (sine, square…) changes the <i>timbre</i>, not the pitch.</p>";
    }
    var REF = [[50, "50 Hz mains hum (NEA)"], [120, "man's voice"], [220, "woman's voice"], [440, "A4 = 440 Hz"], [3400, "phone limit 3.4 kHz"], [6000, "'s' hiss"], [15000, "older ears stop ~15 kHz"]];
    function drawBar() {
      var g = bar.g, W = bar.W, L = 20, R = W - 20; bar.clear();
      // full range bar: 0.1 Hz .. 10 THz (14 decades), log scale
      function X(f) { return L + (R - L) * (Math.log10(f) + 1) / 14; }
      var bands = [[0.1, 20, "Infrasound 0–20 Hz", COL.e], [20, 20000, "Audible 20 Hz–20 kHz", COL.c], [20000, 1e9, "Ultrasound 20 kHz–1 GHz", COL.d], [1e9, 1e13, "Hypersound 1 GHz–10 THz", COL.b]];
      bands.forEach(function (b) { g.fillStyle = b[3]; g.globalAlpha = 0.25; g.fillRect(X(b[0]), 10, X(b[1]) - X(b[0]), 30); g.globalAlpha = 1; txt(g, b[2], (X(b[0]) + X(b[1])) / 2, 25, null, 11, "center", true); });
      var xf = X(st.f); seg(g, xf, 6, xf, 44, COL.r, 3);
      // zoom lines
      seg(g, X(20), 40, L, 70, COL.grid, 1); seg(g, X(20000), 40, R, 70, COL.grid, 1);
      // audible zoom: 20 Hz .. 20 kHz
      function Z(f) { return L + (R - L) * Math.log10(f / 20) / 3; }
      var grd = g.createLinearGradient(L, 0, R, 0); grd.addColorStop(0, "rgba(99,102,241,.35)"); grd.addColorStop(1, "rgba(236,72,153,.35)");
      g.fillStyle = grd; g.fillRect(L, 70, R - L, 22);
      [20, 100, 1000, 10000, 20000].forEach(function (f) { txt(g, fmtHz(f), Z(f), 81, null, 10, f === 20 ? "left" : f === 20000 ? "right" : "center"); });
      REF.forEach(function (r, i) { var x = Z(r[0]); seg(g, x, 92, x, 100 + (i % 3) * 18, COL.grid, 1); txt(g, r[1], x, 106 + (i % 3) * 18, null, 10, i === REF.length - 1 ? "right" : i ? "center" : "left"); });
      if (st.f >= 20 && st.f <= 20000) { var z = Z(st.f); seg(g, z, 66, z, 96, COL.r, 3); txt(g, "▼ you are here", z, 61, COL.r, 10, z > R - 60 ? "right" : z < L + 60 ? "left" : "center", true); }
      txt(g, "Zoom on the audible range (logarithmic: each step ×10)", W / 2, bar.H - 6, null, 10, "center");
    }
    draw();
  }

  /* ================= 2. harmonics: periodic vs non-periodic ================= */
  var HPRE = {
    pure: [[1, 0, 0, 0, 0, 0, 0, 0], 0, "Pure tone (one sine)"], flute: [[1, .45, .12, .06, .03, .01, 0, 0], 4, "Flute-like"],
    clarinet: [[1, 0, .45, 0, .25, 0, .15, 0], 0, "Clarinet-like (odd harmonics)"], saw: [[1, .5, .33, .25, .2, .17, .14, .125], 0, "Sawtooth / violin-like"],
    square: [[1, 0, .33, 0, .2, 0, .14, 0], 0, "Square"], vowel: [[.35, .55, .95, 1, .75, .35, .2, .15], 0, "Vowel 'आ' (formants)"], noise: [[0, 0, 0, 0, 0, 0, 0, 0], 100, "'स' hiss: pure noise"]
  };
  function sHarm(root) {
    var st = { amps: HPRE.saw[0].slice(), noise: 0, f0: 220 }, playing = false, osc = null, og = null, ns = null, ng = null;
    var top = row(), c1 = row(), box = h("div", { "class": "asim-2col" }), sp = canvas(360, 220, "Harmonic amplitudes, drag to edit"), wv = canvas(360, 220, "Resulting waveform"), out = note("");
    Object.keys(HPRE).forEach(function (k) { top.appendChild(btn(HPRE[k][2], function () { st.amps = HPRE[k][0].slice(); st.noise = HPRE[k][1]; nS.set(st.noise); upd(); })); });
    slider(c1, "Fundamental f₀", 100, 440, 220, 1, function (v) { return v + " Hz"; }, function (v) { st.f0 = v; if (playing) osc.frequency.setTargetAtTime(v, A.ctx.currentTime, .02); upd(); });
    var nS = slider(c1, "Noise (random part)", 0, 100, 0, 1, function (v) { return v + "%"; }, function (v) { st.noise = v; upd(); });
    var pB = btn("▶ Listen", function () { if (playing) stop(); else start(); }, true); c1.appendChild(pB);
    box.appendChild(h("figure", { "class": "asim-fig" }, [sp.c, h("figcaption", { text: "Spectrum: click or drag a bar to change a harmonic" })]));
    box.appendChild(h("figure", { "class": "asim-fig" }, [wv.c, h("figcaption", { text: "Waveform (three periods of f₀)" })]));
    [top, c1, box, out].forEach(function (e) { root.appendChild(e); });
    function start() {
      stopAll(); var ctx = ac(); osc = ctx.createOscillator(); og = ctx.createGain(); osc.frequency.value = st.f0;
      ns = ctx.createBufferSource(); ns.buffer = noiseBuffer(2); ns.loop = true; ng = ctx.createGain();
      osc.connect(og); og.connect(A.master); ns.connect(ng); ng.connect(A.master); osc.start(); ns.start(); playing = true; pB.textContent = "■ Stop"; live();
    }
    function stop() { if (!playing) return; try { osc.stop(); ns.stop(); } catch (e) { /* ignore */ } playing = false; pB.textContent = "▶ Listen"; }
    onStop(stop);
    function live() {
      if (!playing) return; var ctx = A.ctx, sum = st.amps.reduce(function (a, b) { return a + b; }, 0), re = new Float32Array(9), im = new Float32Array(9);
      for (var i = 0; i < 8; i++) im[i + 1] = st.amps[i];
      if (sum > 0) osc.setPeriodicWave(ctx.createPeriodicWave(re, im));
      og.gain.setTargetAtTime(sum > 0 ? 0.3 * (1 - st.noise / 200) : 0, ctx.currentTime, .02);
      ng.gain.setTargetAtTime(0.18 * st.noise / 100, ctx.currentTime, .02);
    }
    var drag = false;
    function pick(e) {
      var r = sp.c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * sp.W, y = (e.clientY - r.top) / r.height * sp.H;
      var k = Math.floor((x - 30) / ((sp.W - 40) / 8)); if (k < 0 || k > 7) return;
      st.amps[k] = Math.round(clamp((sp.H - 34 - y) / (sp.H - 60), 0, 1) * 20) / 20; upd();
    }
    sp.c.style.cursor = "pointer"; sp.c.style.touchAction = "none";
    sp.c.addEventListener("pointerdown", function (e) { drag = true; sp.c.setPointerCapture(e.pointerId); pick(e); });
    sp.c.addEventListener("pointermove", function (e) { if (drag) pick(e); });
    sp.c.addEventListener("pointerup", function () { drag = false; });
    function upd() {
      var g = sp.g, W = sp.W, H = sp.H, bw = (W - 40) / 8; sp.clear(); g.fillStyle = COL.soft; g.fillRect(30, 20, W - 40, H - 54);
      for (var k = 0; k < 8; k++) {
        var x = 30 + k * bw + 6, hh = st.amps[k] * (H - 60);
        g.fillStyle = k ? COL.a : COL.b; g.fillRect(x, H - 34 - hh, bw - 12, hh);
        txt(g, (k + 1) + "f₀", x + (bw - 12) / 2, H - 24, null, 10, "center", !k); txt(g, Math.round(st.f0 * (k + 1)) + "", x + (bw - 12) / 2, H - 10, null, 9, "center");
      }
      if (st.noise) { g.fillStyle = "rgba(245,158,11," + (st.noise / 250) + ")"; g.fillRect(30, H - 34 - st.noise / 100 * (H - 60) * .5, W - 40, st.noise / 100 * (H - 60) * .5); txt(g, "noise: energy spread over all frequencies", W / 2, 12, COL.d, 10, "center", true); }
      // waveform
      var gw = wv.g, Wv = wv.W, Hv = wv.H, mid = Hv / 2, pts = [], n = 600, seed = 3, mx = 0, vals = [];
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; }
      for (var i = 0; i <= n; i++) { var t = 3 * i / n, v = 0; for (k = 0; k < 8; k++) v += st.amps[k] * Math.sin(2 * Math.PI * (k + 1) * t); v += rnd() * st.noise / 100 * 1.6; vals.push(v); mx = Math.max(mx, Math.abs(v)); }
      wv.clear(); axes(gw, Wv, Hv, 10, 10, 8); var sc = mx ? (Hv / 2 - 16) / mx : 0;
      vals.forEach(function (v, i) { pts.push([8 + (Wv - 16) * i / n, mid - v * sc]); }); lineP(gw, pts, COL.c, 1.8);
      for (k = 1; k < 3; k++) seg(gw, 8 + (Wv - 16) * k / 3, 10, 8 + (Wv - 16) * k / 3, Hv - 10, COL.b, 1, [4, 4]);
      var harm = st.amps.reduce(function (a, b) { return a + b * b; }, 0), nz = Math.pow(st.noise / 100 * 1.6, 2) / 3 * 2, frac = harm / (harm + nz + 1e-9);
      var verdict = frac > 0.9 ? "<span class='ok'>Periodic</span>: the same pattern repeats every T = " + fmtT(1 / st.f0) + " (dashed lines), so you hear a clear pitch of " + st.f0 + " Hz." :
        frac > 0.3 ? "<b style='color:#f59e0b'>Partly periodic</b>: a pitch is still heard, but noise blurs the repeating pattern (like a breathy voice or a bansuri with air noise)." :
          "<span class='bad'>Non-periodic</span>: no repeating pattern and no pitch (like 'स', wind, rain, a pressure cooker whistle's hiss or clapping).";
      out.innerHTML = "<p>" + verdict + "</p><p>Every periodic sound is a sum of sine waves at f₀, 2f₀, 3f₀… (its <b>harmonics</b>). The <i>pitch</i> comes from f₀; the <i>mix of harmonics</i> gives the timbre that makes a flute and a sarangi sound different on the same note.</p>";
      live();
    }
    upd();
  }

  /* ================= 3. decibel ladder ================= */
  var DBREF = [[0, "threshold of hearing"], [20, "leaves rustling, Shivapuri forest"], [35, "quiet home at night"], [60, "normal conversation"], [70, "Asan bazaar street"],
    [85, "Kalanki traffic jam"], [100, "band baja at a wedding"], [110, "bus pressure horn up close"], [120, "threshold of discomfort"], [130, "threshold of pain"]];
  function sDb(root) {
    var st = { L: 60 }, tone = Tone(), cv = canvas(720, 210, "Decibel scale with everyday Nepali sounds"), c1 = row(), out = note("");
    var LS = slider(c1, "Sound level", 0, 130, 60, 1, function (v) { return v + " dB"; }, function (v) { st.L = v; tone.set(null, gainOf(v)); draw(); });
    var pB = btn("▶ Play 1 kHz tone at this level (relative)", function () { if (tone.playing) { tone.stop(); pB.textContent = "▶ Play 1 kHz tone at this level (relative)"; } else { stopAll(); tone.start("sine", 1000, gainOf(st.L)); pB.textContent = "■ Stop"; } }, true);
    onStop(function () { pB.textContent = "▶ Play 1 kHz tone at this level (relative)"; });
    c1.appendChild(pB); c1.appendChild(btn("Compare: +10 dB step", function () { stopAll(); var ctx = ac(), o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime, a = gainOf(Math.min(st.L, 110)), b = gainOf(Math.min(st.L, 110) + 10); o.frequency.value = 1000; o.connect(g); g.connect(A.master); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .02); g.gain.setValueAtTime(a, t + .8); g.gain.linearRampToValueAtTime(0, t + .85); g.gain.linearRampToValueAtTime(b, t + 1.05); g.gain.setValueAtTime(b, t + 1.85); g.gain.linearRampToValueAtTime(0, t + 1.9); o.start(t); o.stop(t + 2); }));
    cv.c.style.cursor = "pointer";
    cv.c.addEventListener("click", function (e) { var r = cv.c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cv.W; st.L = Math.round(clamp((x - 30) / (cv.W - 60) * 130, 0, 130)); LS.set(st.L); tone.set(null, gainOf(st.L)); draw(); });
    [c1, cv.c, out].forEach(function (e) { root.appendChild(e); });
    function gainOf(L) { return Math.min(0.5, 0.5 * Math.pow(10, (L - 120) / 20)) + (L > 0 ? 0.0005 : 0); }
    function draw() {
      var g = cv.g, W = cv.W, L = 30, R = W - 30, y = 92; cv.clear();
      function X(d) { return L + (R - L) * d / 130; }
      var grd = g.createLinearGradient(L, 0, R, 0); grd.addColorStop(0, "#10b981"); grd.addColorStop(70 / 130, "#a3e635"); grd.addColorStop(85 / 130, "#f59e0b"); grd.addColorStop(110 / 130, "#f97316"); grd.addColorStop(1, "#ef4444");
      g.fillStyle = grd; g.globalAlpha = .85; g.fillRect(L, y, R - L, 22); g.globalAlpha = 1;
      for (var d = 0; d <= 130; d += 10) { seg(g, X(d), y + 22, X(d), y + 28, ink(), 1); txt(g, d + "", X(d), y + 36, null, 10, "center"); }
      DBREF.forEach(function (r, i) {
        var x = X(r[0]), up = i % 2 === 0, yy = up ? y - 10 - (i % 4 ? 0 : 22) : y + 52 + (i % 4 === 1 ? 0 : 22);
        seg(g, x, up ? yy + 6 : y + 40, x, up ? y : yy - 8, COL.grid, 1);
        txt(g, r[0] + " dB · " + r[1], x, yy, Math.abs(r[0] - st.L) <= 4 ? COL.b : null, 10.5, i === 0 ? "left" : i === DBREF.length - 1 ? "right" : "center", Math.abs(r[0] - st.L) <= 4);
      });
      var xs = X(st.L); g.fillStyle = ink(); g.beginPath(); g.moveTo(xs, y - 2); g.lineTo(xs - 7, y - 14 + 4); g.lineTo(xs + 7, y - 10); g.closePath();
      g.strokeStyle = ink(); g.lineWidth = 3; g.strokeRect(xs - 2, y - 4, 4, 30);
      txt(g, "decibels (dB SPL)", W / 2, 202, null, 10, "center");
      var p = Math.pow(10, st.L / 20), I = Math.pow(10, st.L / 10), safe;
      if (st.L < 85) safe = "<span class='ok'>Safe for a full 8-hour day</span> (below 85 dB).";
      else { var hrs = 8 / Math.pow(2, (st.L - 85) / 3); safe = "<span class='bad'>Hearing-damage risk</span>: safe exposure only about <b>" + (hrs >= 1 ? hrs.toFixed(1) + " h" : hrs * 60 >= 1 ? (hrs * 60).toFixed(0) + " min" : (hrs * 3600).toFixed(0) + " s") + "</b> per day (NIOSH rule: every +3 dB halves the time)."; }
      out.innerHTML = "<p><b>" + st.L + " dB</b> means the sound pressure is <b>" + fmtBig(p) + "×</b> the faintest audible sound and the intensity is <b>" + fmtBig(I) + "×</b> (dB = 20·log₁₀(p/p₀) = 10·log₁₀(I/I₀)).</p><p>" + safe + "</p>" +
        "<p>Rules of thumb: +6 dB doubles the pressure (amplitude); +10 dB sounds about <i>twice as loud</i>; +20 dB is 10× the pressure. That is why a logarithmic scale fits our ears.</p><p class='asim-small'>The tone is only relative: your device volume sets the real loudness. Keep it moderate.</p>";
    }
    function fmtBig(v) { return v < 1000 ? (+v.toPrecision(3)).toLocaleString() : v < 1e6 ? Math.round(v).toLocaleString() : v.toExponential(1).replace("e+", " × 10^"); }
    draw();
  }

  /* ================= 4. ADC: sampling + quantization you can hear ================= */
  var FSOPT = [2000, 4000, 6000, 8000, 11025, 16000, 22050, 32000, 44100];
  function sAdc(root) {
    var st = { src: "melody", fs: 8000, bits: 8, aa: true, rec: null }, res = null;
    var c1 = row(), c2 = row(), c3 = row(), box = h("div", { "class": "asim-2col" }), zc = canvas(360, 230, "Zoomed samples and quantization staircase"), fc = canvas(360, 230, "Spectrum before and after"), out = note(""), status = h("span", { "class": "asim-small" });
    var srcSel = select(c1, "Source", [["melody", "Plucked melody + hi-hat"], ["sweep", "Sweep 100 Hz → 16 kHz"], ["namaste", "Synthetic voice 'namaste'"], ["rec", "My recording (5 s)"]], "melody", function (v) { if (v === "rec" && !st.rec) { doRec(); return; } st.src = v; run(); });
    c1.appendChild(btn("● Record my voice", doRec, false, "Record 5 seconds from the microphone; nothing is uploaded")); c1.appendChild(status);
    var fsI = slider(c2, "Sampling rate", 0, FSOPT.length - 1, 3, 1, function (v) { return FSOPT[v].toLocaleString() + " Hz"; }, function (v) { st.fs = FSOPT[v]; run(); });
    var bI = slider(c2, "Bits per sample", 1, 16, 8, 1, function (v) { return v + " bit"; }, function (v) { st.bits = v; run(); });
    var aaL = h("label", { "class": "sim-ctl" }), aaC = h("input", { type: "checkbox", checked: "checked" }); aaC.addEventListener("change", function () { st.aa = aaC.checked; run(); });
    aaL.appendChild(aaC); aaL.appendChild(h("span", null, ["Anti-alias filter before sampling"])); c2.appendChild(aaL);
    c3.appendChild(btn("▶ Original (48 kHz, float)", function () { playClip(srcData(), SR); }));
    c3.appendChild(btn("▶ Digitised", function () { if (res) playClip(res.y, SR); }, true));
    c3.appendChild(btn("▶ Error only (the noise you added)", function () { if (res) playClip(res.err, SR); }));
    c3.appendChild(btn("■", stopAll, false, "Stop"));
    var pre = row(); pre.appendChild(h("span", { "class": "asim-small", text: "Presets:" }));
    [["Telephone 8 kHz/8 bit", 3, 8, true], ["CD 44.1 kHz/16 bit", 8, 16, true], ["Robot 2 kHz/3 bit", 0, 3, true], ["Aliasing demo (no filter)", 2, 16, false], ["Old games 11 kHz/4 bit", 4, 4, true]].forEach(function (p) {
      pre.appendChild(btn(p[0], function () { fsI.set(p[1]); bI.set(p[2]); st.fs = FSOPT[p[1]]; st.bits = p[2]; st.aa = p[3]; aaC.checked = p[3]; if (p[0].indexOf("Aliasing") === 0) { srcSel.value = "sweep"; st.src = "sweep"; } run(); playClip(res.y, SR); }));
    });
    box.appendChild(h("figure", { "class": "asim-fig" }, [zc.c, h("figcaption", { text: "Zoom (about 2 ms): grey = analog, dots = samples, red = quantized steps" })]));
    box.appendChild(h("figure", { "class": "asim-fig" }, [fc.c, h("figcaption", { text: "Spectrum: grey = original, pink = digitised; dashed line = Nyquist (fs/2)" })]));
    [c1, c2, pre, c3, box, out].forEach(function (e) { root.appendChild(e); });

    function doRec() {
      stopAll(); record(5, function (s) { status.textContent = s; }).then(function (x) { st.rec = x; st.src = "rec"; srcSel.value = "rec"; status.textContent = "Recorded ✓"; run(); })
        .catch(function (e) { status.textContent = e.message; srcSel.value = st.src; });
    }
    function srcData() { return st.src === "rec" && st.rec ? st.rec : clip(st.src); }
    function run() {
      var x = srcData(), r = SR / st.fs, n = x.length, y = new Float32Array(n), err = new Float32Array(n);
      var xin = st.aa ? lowpass(x, st.fs * 0.45, SR) : x, L = Math.pow(2, st.bits), q = 2 / L;
      // sample-and-hold at fs (fractional ratio allowed), mid-rise quantizer
      var held = 0, next = 0, samples = [];
      for (var i = 0; i < n; i++) {
        if (i >= next) { var v = clamp(xin[i], -1, 1 - 1e-9); held = (Math.floor(v / q) + 0.5) * q; next += r; samples.push(i); }
        y[i] = held;
      }
      y = lowpass(y, st.fs * 0.45, SR); // reconstruction (smoothing) filter
      var g0 = 0, g1 = 0; for (i = 0; i < n; i++) { err[i] = y[i] - x[i]; }
      res = { y: y, err: normalize(new Float32Array(err), Math.min(.8, rms(err) * 6 + .02)), xin: xin, q: q, r: r };
      drawZoom(x, xin, q, r); drawSpec(x, y);
      var rate = st.fs * st.bits, sq = 6.02 * st.bits + 1.76;
      out.innerHTML = "<p><b>Nyquist frequency</b> = fs/2 = <b>" + fmtHz(st.fs / 2) + "</b>: nothing above this can be stored" + (st.aa ? " (the filter removes it first)." : " — <span class='bad'>filter off, so higher sounds fold back as false low tones (aliasing). Listen to the sweep go up… then come back down!</span>") + "</p>" +
        "<p><b>" + st.bits + " bits</b> → 2<sup>" + st.bits + "</sup> = <b>" + L.toLocaleString() + " levels</b>; signal-to-quantization-noise ≈ 6.02×" + st.bits + " + 1.76 = <b>" + sq.toFixed(1) + " dB</b>.</p>" +
        "<p>Data rate (mono) = " + st.fs.toLocaleString() + " × " + st.bits + " = <b>" + fmtRate(rate) + "</b> → <b>" + fmtBytes(rate / 8 * 60) + " per minute</b>. " + verdict() + "</p>";
    }
    function rms(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length); }
    function verdict() {
      if (st.fs >= 32000 && st.bits >= 14) return "<span class='ok'>Hi-fi: you should hear no difference from the original.</span>";
      if (st.fs <= 4000) return "Very muffled: the high harmonics are cut off, speech becomes hard to understand.";
      if (st.bits <= 4) return "Grainy and hissy: too few levels, so the rounding error becomes audible noise.";
      if (st.fs <= 11025) return "Telephone/radio-like: speech is clear, music loses its sparkle.";
      return "Good quality for most speech and music.";
    }
    function drawZoom(x, xin, q, r) {
      var g = zc.g, W = zc.W, H = zc.H, mid = H / 2, a = H / 2 - 14; zc.clear(); axes(g, W, H, 8, 8, 8);
      // pick a lively 2 ms window
      var len = Math.round(SR * 0.002), best = 0, s0 = 0;
      for (var s = 0; s + len < x.length; s += 997) { var e = 0; for (var i = 0; i < len; i += 8) e += Math.abs(x[s + i]); if (e > best) { best = e; s0 = s; } }
      var mx = 0; for (i = 0; i < len; i++) mx = Math.max(mx, Math.abs(xin[s0 + i])); var sc = mx ? 0.95 / mx : 1;
      function X(i) { return 8 + (W - 16) * i / len; }
      var pts = []; for (i = 0; i < len; i++) pts.push([X(i), mid - xin[s0 + i] * sc * a]); lineP(g, pts, "rgba(128,128,128,.7)", 2);
      if (q * sc * a > 3) for (var lv = -1; lv <= 1; lv += q) seg(g, 8, mid - lv * sc * a, W - 8, mid - lv * sc * a, "rgba(239,68,68,.12)", 1);
      var first = Math.ceil(s0 / r) * r, stair = [];
      for (var t = first; t < s0 + len; t += r) {
        var v = clamp(xin[Math.floor(t)], -1, 1 - 1e-9), qv = (Math.floor(v / q) + 0.5) * q, xx = X(t - s0), x2 = X(Math.min(t + r, s0 + len) - s0);
        stair.push([xx, mid - qv * sc * a], [x2, mid - qv * sc * a]);
        seg(g, xx, mid, xx, mid - v * sc * a, COL.a, 1); g.fillStyle = COL.a; g.beginPath(); g.arc(xx, mid - v * sc * a, 3, 0, 7); g.fill();
      }
      lineP(g, stair, COL.r, 2);
      txt(g, Math.round(len / r) + " samples in 2 ms · " + Math.pow(2, st.bits) + " levels", W - 12, 18, null, 11, "right", true);
    }
    function drawSpec(x, y) {
      var g = fc.g, W = fc.W, H = fc.H, N = 4096; fc.clear(); g.fillStyle = COL.soft; g.fillRect(30, 8, W - 38, H - 34);
      // average spectra over several frames
      function avg(sig) { var acc = new Float32Array(N / 2), cnt = 0; for (var s = 0; s + N < sig.length; s += Math.floor(sig.length / 9)) { var sp = spectrum(sig, s, N); for (var i = 0; i < N / 2; i++) acc[i] += Math.pow(10, sp[i] / 10); cnt++; } for (var i2 = 0; i2 < N / 2; i2++) acc[i2] = 10 * Math.log10(acc[i2] / Math.max(cnt, 1) + 1e-12); return acc; }
      var A0 = avg(x), A1 = avg(y), fmax = 20000;
      function X(f) { return 30 + (W - 38) * f / fmax; } function Y(d) { return 8 + (H - 34) * clamp(-d / 100, 0, 1); }
      [A0, A1].forEach(function (S, k) { var pts = []; for (var i = 1; i < N / 2; i++) { var f = i * SR / N; if (f > fmax) break; pts.push([X(f), Y(S[i] + 10)]); } lineP(g, pts, k ? COL.b : "rgba(128,128,128,.55)", k ? 1.6 : 1.2); });
      seg(g, X(st.fs / 2), 8, X(st.fs / 2), H - 26, COL.r, 2, [6, 4]); txt(g, "fs/2", X(st.fs / 2) + 4, 18, COL.r, 11, "left", true);
      [0, 5000, 10000, 15000, 20000].forEach(function (f) { txt(g, f / 1000 + "k", X(f), H - 14, null, 10, "center"); });
      txt(g, "Hz", W - 10, H - 4, null, 9, "right"); txt(g, "dB", 4, 14, null, 9);
    }
    run();
  }

  /* ================= 5. file size & formats ================= */
  var FPRE = [["Telephone (8 kHz, 8-bit, mono)", 8000, 8, 1], ["Internet radio (22.05 kHz, 16-bit, mono)", 22050, 16, 1], ["Audio CD (44.1 kHz, 16-bit, stereo)", 44100, 16, 2], ["Video/DVD (48 kHz, 16-bit, stereo)", 48000, 16, 2], ["Studio (96 kHz, 24-bit, stereo)", 96000, 24, 2], ["Hi-res (192 kHz, 24-bit, stereo)", 192000, 24, 2]];
  function sSize(root) {
    var st = { R: 44100, b: 16, C: 2, D: 240 }, c1 = row(), c2 = row(), steps = h("div", { "class": "asim-steps" }), cv = canvas(720, 250, "File size of the same song in different formats"), out = note("");
    var pSel = select(c1, "Preset", FPRE.map(function (p, i) { return [i, p[0]]; }), 2, function (v) { var p = FPRE[+v]; st.R = p[1]; st.b = p[2]; st.C = p[3]; rS.value = st.R; bS.value = st.b; cS.value = st.C; run(); });
    var dS = slider(c1, "Duration", 5, 3600, 240, 5, function (v) { return Math.floor(v / 60) + " min " + (v % 60 ? (v % 60) + " s" : ""); }, function (v) { st.D = v; run(); });
    var rS = select(c2, "R (Hz)", [8000, 11025, 16000, 22050, 32000, 44100, 48000, 96000, 192000].map(function (v) { return [v, v.toLocaleString()]; }), 44100, function (v) { st.R = +v; run(); });
    var bS = select(c2, "b (bits)", [8, 16, 24, 32].map(function (v) { return [v, v + ""]; }), 16, function (v) { st.b = +v; run(); });
    var cS = select(c2, "C (channels)", [[1, "1 mono"], [2, "2 stereo"], [6, "6 (5.1 surround)"]], 2, function (v) { st.C = +v; run(); });
    [c1, c2, steps, cv.c, out].forEach(function (e) { root.appendChild(e); });
    function run() {
      var bytes = st.R * st.b / 8 * st.C * st.D, rate = st.R * st.b * st.C;
      steps.innerHTML = "<div><span>1</span><b>S = R × (b/8) × C × D</b></div>" +
        "<div><span>2</span>= " + st.R.toLocaleString() + " × (" + st.b + "/8) × " + st.C + " × " + st.D + "</div>" +
        "<div><span>3</span>= <b>" + bytes.toLocaleString() + " bytes</b></div>" +
        "<div><span>4</span>÷ 1024 = " + (bytes / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 }) + " KB ÷ 1024 = <b>" + (bytes / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) + " MB</b></div>";
      var F = [["WAV / AIFF / AU (PCM, uncompressed)", bytes, COL.a, "lossless"], ["FLAC (lossless, ≈55%)", bytes * .55, COL.c, "lossless"],
        ["MPEG audio (14 : 1)", bytes / 14, COL.d, "lossy"], ["RealAudio (up to 18 : 1)", bytes / 18, COL.b, "lossy"],
        ["MP3 at 128 kbit/s", 128000 / 8 * st.D, COL.e, "lossy"], ["AAC at 96 kbit/s", 96000 / 8 * st.D, COL.r, "lossy"]];
      var g = cv.g, W = cv.W, L = 250, mx = Math.max.apply(null, F.map(function (f) { return f[1]; })); cv.clear();
      F.forEach(function (f, i) {
        var y = 14 + i * 38, w = Math.max(2, (W - L - 165) * f[1] / mx);
        txt(g, f[0], L - 10, y + 12, null, 11.5, "right", i === 0); g.fillStyle = f[2]; g.globalAlpha = .85; g.fillRect(L, y, w, 24); g.globalAlpha = 1;
        txt(g, fmtBytes(f[1]) + "  (" + f[3] + ")", L + w + 6, y + 12, null, 11, "left", true);
      });
      txt(g, "Same " + Math.round(st.D / 60 * 10) / 10 + "-minute recording, different formats", W / 2, 242, null, 10, "center");
      var phone = 16 * 1073741824, wifi = 10e6;
      out.innerHTML = "<p>Data rate = R × b × C = <b>" + fmtRate(rate) + "</b>. A 16 GB phone holds about <b>" + Math.floor(phone / bytes).toLocaleString() + "</b> such WAV files, or <b>" + Math.floor(phone / (128000 / 8 * st.D)).toLocaleString() + "</b> as 128 k MP3s.</p>" +
        "<p>Downloading the WAV at 10 Mbit/s takes <b>" + fmtTime(bytes * 8 / wifi) + "</b>; the MP3 takes " + fmtTime(128000 * st.D / wifi) + ". This is why streaming apps (Spotify, YouTube Music, Hamro Patro radio) use lossy compression.</p>" +
        "<p class='asim-small'>Exam tip: write the formula, substitute, give bytes, then divide by 1024 twice for MB. Ratios for MPEG and RA are the typical figures in the course text.</p>";
    }
    function fmtTime(s) { return s >= 60 ? Math.floor(s / 60) + " min " + Math.round(s % 60) + " s" : s.toFixed(1) + " s"; }
    run();
  }

  /* ================= 6. MIDI keyboard ================= */
  var PROGS = [[0, "Acoustic Grand Piano"], [12, "Marimba"], [19, "Church Organ"], [24, "Nylon Guitar"], [40, "Violin"], [56, "Trumpet"], [73, "Flute"], [123, "Bird Tweet"], [124, "Telephone Ring"]];
  var KEYMAP = "awsedftgyhujkolp;'";
  function hex(b) { return (b < 16 ? "0" : "") + b.toString(16).toUpperCase(); }
  function mtof(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function voice(prog, note, vel) { // a small synthesiser that imitates each General MIDI program
    var ctx = ac(), t = ctx.currentTime, f = mtof(note), v = Math.pow(vel / 127, 1.6) * 0.5, out = ctx.createGain(), nodes = [], sustain = false;
    out.connect(A.master); out.gain.value = 0;
    function osc(type, fr, g, dest) { var o = ctx.createOscillator(), gg = ctx.createGain(); o.type = type; o.frequency.value = fr; gg.gain.value = g; o.connect(gg); gg.connect(dest || out); o.start(t); nodes.push(o); return o; }
    function env(a, d, s) { out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(v, t + a); out.gain.setTargetAtTime(v * s, t + a, d); }
    if (prog === 0) { osc("triangle", f, .7); osc("sine", f * 2, .25); osc("sine", f * 3.01, .08); env(.004, .5, 0); }
    else if (prog === 12) { osc("sine", f, 1); osc("sine", f * 4, .25); env(.002, .18, 0); }
    else if (prog === 19) { [1, 2, 3, 4, 6, 8].forEach(function (m, i) { osc("sine", f * m, [.6, .5, .3, .25, .15, .12][i]); }); env(.03, .1, .9); sustain = true; }
    else if (prog === 24) { // Karplus-Strong plucked string
      var len = Math.round(ctx.sampleRate / f), n = Math.floor(ctx.sampleRate * 1.6), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), i;
      for (i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      for (i = len; i < n; i++) d[i] = 0.497 * (d[i - len] + d[i - len + 1]);
      var s = ctx.createBufferSource(); s.buffer = b; s.connect(out); s.start(t); nodes.push(s); out.gain.setValueAtTime(v * 1.4, t);
    }
    else if (prog === 40 || prog === 56 || prog === 73) {
      var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.connect(out);
      var o2 = osc(prog === 73 ? "sine" : "sawtooth", f, prog === 73 ? 1 : .6, lp);
      var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.5; lg.gain.value = prog === 56 ? 0 : f * .006; lfo.connect(lg); lg.connect(o2.frequency); lfo.start(t); nodes.push(lfo);
      if (prog === 40) { lp.frequency.value = 3500; lp.Q.value = 2; env(.12, .2, .85); }
      if (prog === 56) { lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(f * 6, t + .06); lp.Q.value = 1; env(.04, .15, .8); }
      if (prog === 73) { var nb = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng2 = ctx.createGain(); nb.buffer = noiseBuffer(1); nb.loop = true; nf.type = "bandpass"; nf.frequency.value = f * 2; nf.Q.value = 3; ng2.gain.value = .12; nb.connect(nf); nf.connect(ng2); ng2.connect(out); nb.start(t); nodes.push(nb); lp.frequency.value = 5000; env(.08, .2, .8); }
      sustain = true;
    }
    else if (prog === 123) { var o3 = osc("sine", f * 2, 1); for (var k = 0; k < 8; k++) { o3.frequency.setValueAtTime(f * 2, t + k * .09); o3.frequency.exponentialRampToValueAtTime(f * 3.2, t + k * .09 + .06); } env(.01, .8, 0); }
    else if (prog === 124) { osc("sine", 440 * f / 523, .5); osc("sine", 480 * f / 523, .5); var am = ctx.createOscillator(), ag = ctx.createGain(); am.type = "square"; am.frequency.value = 20; ag.gain.value = v / 2; am.connect(ag); ag.connect(out.gain); am.start(t); nodes.push(am); out.gain.setValueAtTime(v / 2, t); sustain = true; }
    var gone = false;
    return {
      off: function () {
        if (gone) return; gone = true; var now = ctx.currentTime; out.gain.cancelScheduledValues(now); out.gain.setTargetAtTime(0, now, sustain ? .06 : .25);
        setTimeout(function () { nodes.forEach(function (n) { try { n.stop(); } catch (e) { /* ignore */ } }); out.disconnect(); }, 1500);
      }
    };
  }
  function sPiano(root) {
    var st = { ch: 1, prog: 0, vel: 100, bytes: 0, t0: 0 }, held = {}, log = [];
    var c1 = row(), kb = h("div", { "class": "asim-piano", tabindex: "0", "aria-label": "Two-octave MIDI keyboard. Click a key or type the letters shown." }), logBox = h("div", { "class": "asim-log", "aria-live": "polite" }), out = note("");
    select(c1, "Channel", Array.from({ length: 16 }, function (_, i) { return [i + 1, (i + 1) + (i === 9 ? " (drums in GM)" : "")]; }), 1, function (v) { st.ch = +v; send([0xC0 + st.ch - 1, st.prog], "Program Change"); });
    select(c1, "Instrument (program)", PROGS.map(function (p) { return [p[0], p[0] + " " + p[1]]; }), 0, function (v) { st.prog = +v; send([0xC0 + st.ch - 1, st.prog], "Program Change → " + progName(st.prog)); });
    slider(c1, "Velocity", 10, 127, 100, 1, null, function (v) { st.vel = v; });
    c1.appendChild(btn("▶ Demo phrase", demo, true)); c1.appendChild(btn("Clear log", function () { log = []; st.bytes = 0; st.t0 = 0; showLog(); }));
    var whites = [], white = [0, 2, 4, 5, 7, 9, 11];
    for (var n = 60; n < 84; n++) {
      var isW = white.indexOf(n % 12) >= 0, k = h("div", { "class": "asim-key " + (isW ? "w" : "b"), "data-n": n });
      var ki = n - 60; k.appendChild(h("span", { text: (ki < KEYMAP.length ? KEYMAP[ki].toUpperCase() : "") + (isW && n % 12 === 0 ? "\nC" + (n / 12 - 1) : "") }));
      if (isW) whites.push(k); else k.style.left = "calc(" + (whites.length / 14 * 100) + "% - 3.2%)";
      kb.appendChild(k);
      (function (nn, el) {
        el.addEventListener("pointerdown", function (e) { e.preventDefault(); kb.focus(); on(nn); el.setPointerCapture(e.pointerId); });
        el.addEventListener("pointerup", function () { off(nn); }); el.addEventListener("pointercancel", function () { off(nn); });
      })(n, k);
    }
    whites.forEach(function (w, i) { w.style.left = (i / 14 * 100) + "%"; });
    kb.addEventListener("keydown", function (e) { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; var i = KEYMAP.indexOf(e.key.toLowerCase()); if (i >= 0) { e.preventDefault(); on(60 + i); } });
    kb.addEventListener("keyup", function (e) { var i = KEYMAP.indexOf(e.key.toLowerCase()); if (i >= 0) off(60 + i); });
    kb.addEventListener("blur", function () { Object.keys(held).forEach(function (n) { off(+n); }); });
    onStop(function () { Object.keys(held).forEach(function (n) { off(+n); }); });
    [c1, kb, h("p", { "class": "asim-small", text: "Click a key, or click the keyboard once and type A W S E D F T G Y H U J K O L P ; '. Each action sends a tiny MIDI message, shown below in hexadecimal." }), logBox, out].forEach(function (e) { root.appendChild(e); });
    function progName(p) { for (var i = 0; i < PROGS.length; i++) if (PROGS[i][0] === p) return PROGS[i][1]; return "program " + p; }
    function nName(n) { return NOTE[n % 12] + (Math.floor(n / 12) - 1); }
    function on(n) { if (held[n]) return; held[n] = voice(st.prog, n, st.vel); mark(n, true); send([0x90 + st.ch - 1, n, st.vel], "Note On " + nName(n) + " (" + Math.round(mtof(n)) + " Hz), velocity " + st.vel); }
    function off(n) { if (!held[n]) return; held[n].off(); delete held[n]; mark(n, false); send([0x80 + st.ch - 1, n, 64], "Note Off " + nName(n)); }
    function mark(n, d) { var el = kb.querySelector("[data-n='" + n + "']"); if (el) el.classList.toggle("down", d); }
    function send(bytes, what) {
      if (!st.t0) st.t0 = performance.now(); st.bytes += bytes.length;
      log.unshift([bytes, what]); if (log.length > 9) log.pop(); showLog();
    }
    function showLog() {
      logBox.innerHTML = log.length ? log.map(function (l, i) {
        var b = l[0], bin = b.map(function (x, j) { var s = x.toString(2); while (s.length < 8) s = "0" + s; return "<span class='" + (j ? "d" : "s") + "'>" + s + "</span>"; }).join(" ");
        return "<div class='" + (i ? "" : "new") + "'><code>" + b.map(hex).join(" ") + "</code><span>" + l[1] + " · channel " + ((b[0] & 15) + 1) + "</span>" + (i ? "" : "<small>binary: " + bin + " — status byte starts with 1, data bytes with 0</small>") + "</div>";
      }).join("") : "<div><span>Play a note to see the MIDI messages…</span></div>";
      var secs = st.t0 ? Math.max(0.5, (performance.now() - st.t0) / 1000) : 0;
      out.innerHTML = st.t0 ? "<p>You have sent <b>" + st.bytes + " bytes</b> of MIDI in about " + secs.toFixed(1) + " s. The same performance recorded as CD-quality WAV would need ≈ <b>" + fmtBytes(secs * 176400) + "</b> (44,100 × 2 bytes × 2 channels per second). MIDI stores <i>instructions</i>, not sound, so the playing device chooses the actual voice.</p>" : "";
    }
    function demo() {
      stopAll(); var seq = [[67, 0, .3], [69, .3, .3], [72, .6, .45], [74, 1.05, .3], [76, 1.35, .6], [74, 2, .3], [72, 2.3, .3], [69, 2.6, .3], [67, 2.9, .9], [60, 0, 1.2], [64, 1.35, 1.2], [55, 2.6, 1.3]];
      seq.forEach(function (s) { setTimeout(function () { on(s[0]); }, s[1] * 1000); setTimeout(function () { off(s[0]); }, (s[1] + s[2]) * 1000); });
    }
    showLog();
  }

  /* ================= 7. SMPTE timecode and MIDI clock ================= */
  function timecode(t, fps) { // t = real seconds
    var drop = fps === "df", nd = fps === "ndf", rate = drop || nd ? 30000 / 1001 : +fps, base = drop || nd ? 30 : +fps;
    var fr = Math.floor(t * rate + 1e-6);
    if (drop) { var D = Math.floor(fr / 17982), M = fr % 17982; fr += 18 * D + (M > 1 ? 2 * Math.floor((M - 2) / 1798) : 0); }
    var ff = fr % base, s = Math.floor(fr / base), p = function (v) { return (v < 10 ? "0" : "") + v; };
    return p(Math.floor(s / 3600)) + ":" + p(Math.floor(s / 60) % 60) + ":" + p(s % 60) + (drop ? ";" : ":") + p(ff);
  }
  function sSmpte(root) {
    var st = { fps: "25", bpm: 120, run: false, t: 0, last: 0, speed: 1, click: false, beat: -1 };
    var c1 = row(), c2 = row(), disp = h("div", { "class": "asim-tc" }), cv = canvas(720, 120, "MIDI clock: 24 ticks per quarter note"), out = note(""), calc = row();
    select(c1, "Frame rate", [["24", "24 fps (cinema)"], ["25", "25 fps (PAL: Nepal TV, Europe)"], ["ndf", "29.97 fps non-drop (NTSC)"], ["df", "29.97 fps drop-frame (NTSC)"], ["30", "30 fps (B/W NTSC, audio)"]], "25", function (v) { st.fps = v; draw(); calcRun(); });
    slider(c1, "Tempo", 40, 200, 120, 1, function (v) { return v + " BPM"; }, function (v) { st.bpm = v; draw(); });
    var goB = btn("▶ Start", function () { st.run = !st.run; goB.textContent = st.run ? "❚❚ Pause" : "▶ Start"; st.last = performance.now(); if (st.run) loop(); }, true);
    c2.appendChild(goB); c2.appendChild(btn("⟲ Reset", function () { st.t = 0; st.beat = -1; draw(); }));
    var spd = btn("Fast-forward ×60", function () { st.speed = st.speed === 1 ? 60 : 1; spd.textContent = st.speed === 1 ? "Fast-forward ×60" : "Normal speed"; }); c2.appendChild(spd);
    c2.appendChild(btn("Jump to 1 hour", function () { st.t = 3600; st.beat = -1; draw(); }));
    var ck = h("label", { "class": "sim-ctl" }), cb = h("input", { type: "checkbox" }); cb.addEventListener("change", function () { st.click = cb.checked; if (cb.checked) ac(); }); ck.appendChild(cb); ck.appendChild(h("span", null, ["Metronome click"])); c2.appendChild(ck);
    var secI = h("input", { type: "number", "class": "sim-text", value: "754.5", step: "0.1", min: "0", "aria-label": "seconds" }), calcOut = h("span", { "class": "asim-small" });
    calc.appendChild(h("span", { "class": "sim-ctl", text: "Convert seconds → timecode:" })); calc.appendChild(secI); calc.appendChild(calcOut); secI.addEventListener("input", calcRun);
    onStop(function () { st.run = false; goB.textContent = "▶ Start"; });
    [c1, c2, disp, cv.c, out, calc].forEach(function (e) { root.appendChild(e); });
    function calcRun() { var s = Math.max(0, +secI.value || 0), rate = st.fps === "df" || st.fps === "ndf" ? 30000 / 1001 : +st.fps; calcOut.innerHTML = " = <b>" + timecode(s, st.fps) + "</b> (frame number " + Math.floor(s * rate).toLocaleString() + ")"; }
    function loop() {
      if (!st.run || !root.isConnected) { st.run = false; return; }
      var now = performance.now(); st.t += (now - st.last) / 1000 * st.speed; st.last = now; draw(); requestAnimationFrame(loop);
    }
    function draw() {
      var clocks = Math.floor(st.t * st.bpm * 24 / 60), beat = Math.floor(clocks / 24), real = st.t, p = function (v) { return (v < 10 ? "0" : "") + v; };
      if (beat !== st.beat) { if (st.run && st.click && st.speed === 1 && st.beat >= 0) tick(beat % 4 === 0); st.beat = beat; }
      var realStr = p(Math.floor(real / 3600)) + ":" + p(Math.floor(real / 60) % 60) + ":" + p(Math.floor(real) % 60) + "." + Math.floor((real % 1) * 10);
      disp.innerHTML = "<div><small>SMPTE timecode (HH:MM:SS:FF)</small><b>" + timecode(st.t, st.fps) + "</b></div><div><small>Real time on the wall clock</small><b class='real'>" + realStr + "</b></div><div><small>Bar · beat</small><b class='beat" + (clocks % 24 < 4 && st.run ? " on" : "") + "'>" + (Math.floor(beat / 4) + 1) + " · " + (beat % 4 + 1) + "</b></div>";
      var g = cv.g, W = cv.W, L = 20, R = W - 20; cv.clear();
      for (var b = 0; b < 4; b++) for (var k = 0; k < 24; k++) {
        var idx = b * 24 + k, x = L + (R - L) * idx / 96, cur = clocks % 96, done = idx <= cur;
        seg(g, x, 30, x, k ? 52 : 70, done ? (k ? COL.a : COL.b) : COL.grid, k ? 2 : 3);
      }
      for (b = 0; b < 4; b++) txt(g, "beat " + (b + 1), L + (R - L) * b / 4 + 4, 82, null, 11, "left", true);
      txt(g, "MIDI clock 0xF8: 24 per quarter note → " + (st.bpm * 24 / 60).toFixed(1) + " per second, one every " + (60000 / st.bpm / 24).toFixed(1) + " ms", W / 2, 14, null, 11.5, "center", true);
      txt(g, "clocks sent: " + clocks.toLocaleString(), W / 2, 104, COL.a, 11, "center");
      var rate = st.fps === "df" || st.fps === "ndf" ? 29.97 : +st.fps, drift = "";
      if (st.fps === "ndf") drift = "<p><b>Why drop-frame exists:</b> NTSC really runs at 29.97 fps, but non-drop timecode counts 30 labels per second, so it falls behind the wall clock by 3.6 s every hour (108 frames). Press “Jump to 1 hour” and compare the two clocks. Drop-frame skips the labels :00 and :01 at the start of each minute, except every tenth minute, to stay in step.</p>";
      if (st.fps === "df") drift = "<p><b>Drop-frame:</b> no frames are thrown away, only <i>numbers</i>. Watch a minute change: the label jumps from …;59;29 to …;00;02. After 1 hour the timecode matches the wall clock. The semicolon marks drop-frame.</p>";
      out.innerHTML = "<p><b>SMPTE</b> gives every frame an absolute address, so a video at " + rate + " fps and a sound track can be locked together: one frame lasts " + (1000 / rate).toFixed(2) + " ms. <b>MIDI clock</b> is relative: it only says “tick”, 24 times per beat, so changing the tempo changes how fast the ticks come, not where you are in the song.</p>" + drift;
    }
    function tick(down) { var ctx = ac(), o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.frequency.value = down ? 1600 : 1000; g.gain.setValueAtTime(.4, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g); g.connect(A.master); o.start(t); o.stop(t + .06); }
    draw(); calcRun();
  }

  /* ================= 8. formant (source–filter) vowel synthesiser ================= */
  var VCHART = [["इ", "i", 270, 2290, 3010], ["ए", "e", 530, 1840, 2480], ["आ", "a", 730, 1090, 2440], ["ओ", "o", 570, 840, 2410], ["उ", "u", 300, 870, 2240], ["अ", "ʌ", 640, 1190, 2390]];
  function sFormant(root) {
    var st = { f0: 120, F: [730, 1090, 2440], src: "voiced", on: false }, nodes = null, anim = null;
    var c1 = row(), c2 = row(), box = h("div", { "class": "asim-2col" }), ch = canvas(360, 290, "Vowel chart: F2 across, F1 down. Click to choose formants"), sp = canvas(360, 290, "Source harmonics shaped by the vocal-tract filter"), out = note("");
    var pS = slider(c1, "Pitch f₀ (source)", 70, 400, 120, 1, function (v) { return v + " Hz"; }, function (v) { st.f0 = v; apply(); });
    [["Man 120 Hz", 120], ["Woman 220 Hz", 220], ["Child 300 Hz", 300]].forEach(function (p) { c1.appendChild(btn(p[0], function () { pS.set(p[1]); st.f0 = p[1]; apply(); })); });
    select(c2, "Source", [["voiced", "Voiced (vocal folds vibrate)"], ["whisper", "Whispered / unvoiced (noise)"]], "voiced", function (v) { st.src = v; if (st.on) { stop(); start(); } draw(); });
    var pB = btn("▶ Speak vowel", function () { if (st.on) stop(); else start(); }, true); c2.appendChild(pB);
    [["आ → इ (\"ai\")", ["a", "i"]], ["उ → आ → इ (\"wai\")", ["u", "a", "i"]], ["इ → उ", ["i", "u"]], ["अ → ओ → उ", ["ʌ", "o", "u"]]].forEach(function (g) { c2.appendChild(btn(g[0], function () { glide(g[1]); })); });
    box.appendChild(h("figure", { "class": "asim-fig" }, [ch.c, h("figcaption", { text: "Vowel chart (tongue front ← → back; high ↑ ↓ low). Click anywhere." })]));
    box.appendChild(h("figure", { "class": "asim-fig" }, [sp.c, h("figcaption", { text: "Spectrum: harmonics of f₀ (bars) under the filter envelope (curve)" })]));
    [c1, c2, box, out].forEach(function (e) { root.appendChild(e); });
    ch.c.style.cursor = "crosshair";
    ch.c.addEventListener("click", function (e) { var r = ch.c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * ch.W, y = (e.clientY - r.top) / r.height * ch.H; st.F[1] = Math.round(F2of(x)); st.F[0] = Math.round(F1of(y)); st.F[2] = 2500; apply(); if (!st.on) start(); });
    function X2(f2) { return 30 + (ch.W - 50) * (2600 - f2) / (2600 - 700); } function F2of(x) { return clamp(2600 - (x - 30) / (ch.W - 50) * 1900, 700, 2600); }
    function Y1(f1) { return 20 + (ch.H - 50) * (f1 - 200) / 700; } function F1of(y) { return clamp(200 + (y - 20) / (ch.H - 50) * 700, 200, 900); }
    function start() {
      stopAll(); var ctx = ac(), s, pre = ctx.createBiquadFilter(), sum = ctx.createGain();
      if (st.src === "voiced") { s = ctx.createOscillator(); s.type = "sawtooth"; s.frequency.value = st.f0; var vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5; vg.gain.value = st.f0 * .01; vib.connect(vg); vg.connect(s.frequency); vib.start(); }
      else { s = ctx.createBufferSource(); s.buffer = noiseBuffer(2); s.loop = true; }
      pre.type = "lowpass"; pre.frequency.value = 900; pre.Q.value = .5; s.connect(pre);
      var bp = [0, 1, 2].map(function (i) { var b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = "bandpass"; g.gain.value = [1, .7, .4][i] * (st.src === "voiced" ? 3 : 5); pre.connect(b); b.connect(g); g.connect(sum); return b; });
      sum.gain.value = 0; sum.connect(A.master); sum.gain.setTargetAtTime(.5, ctx.currentTime, .03); s.start();
      nodes = { s: s, bp: bp, sum: sum, vib: vib }; st.on = true; pB.textContent = "■ Stop"; apply();
    }
    function stop() { if (!nodes) return; var n = nodes; n.sum.gain.setTargetAtTime(0, A.ctx.currentTime, .03); setTimeout(function () { try { n.s.stop(); if (n.vib) n.vib.stop(); n.sum.disconnect(); } catch (e) { /* ignore */ } }, 150); nodes = null; st.on = false; pB.textContent = "▶ Speak vowel"; }
    onStop(stop);
    function apply() {
      if (nodes) { var t = A.ctx.currentTime; if (nodes.s.frequency) nodes.s.frequency.setTargetAtTime(st.f0, t, .03); nodes.bp.forEach(function (b, i) { b.frequency.setTargetAtTime(st.F[i], t, .03); b.Q.setTargetAtTime(st.F[i] / [80, 100, 150][i], t, .03); }); }
      draw();
    }
    function glide(seq) {
      if (!st.on) start(); var pts = seq.map(function (k) { for (var i = 0; i < VCHART.length; i++) if (VCHART[i][1] === k) return VCHART[i]; }), T = 450 * (seq.length - 1) + 300, t0 = performance.now();
      if (anim) cancelAnimationFrame(anim);
      (function step() { var e = Math.min(1, (performance.now() - t0) / T), pos = e * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(pos)), f = pos - i, ease = f * f * (3 - 2 * f);
        for (var j = 0; j < 3; j++) st.F[j] = Math.round(pts[i][j + 2] + (pts[i + 1][j + 2] - pts[i][j + 2]) * ease); apply(); if (e < 1) anim = requestAnimationFrame(step); })();
    }
    function env(f) { var s = 0; for (var i = 0; i < 3; i++) { var bw = [80, 100, 150][i], d = (f - st.F[i]) / (bw / 2); s += [1, .7, .4][i] / (1 + d * d); } return s; }
    function draw() {
      var g = ch.g, W = ch.W, H = ch.H; ch.clear(); g.fillStyle = COL.soft; g.fillRect(30, 20, W - 50, H - 50);
      [800, 1200, 1600, 2000, 2400].forEach(function (f) { seg(g, X2(f), 20, X2(f), H - 30, COL.grid, 1); txt(g, f + "", X2(f), H - 20, null, 9, "center"); });
      [300, 500, 700, 900].forEach(function (f) { seg(g, 30, Y1(f), W - 20, Y1(f), COL.grid, 1); txt(g, f + "", 26, Y1(f), null, 9, "right"); });
      txt(g, "← F2 (Hz): front … back", W / 2, H - 6, null, 10, "center"); txt(g, "F1 ↓", 4, 12, null, 10);
      VCHART.forEach(function (v) { var x = X2(v[3]), y = Y1(v[2]); g.fillStyle = COL.a; g.globalAlpha = .18; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); g.globalAlpha = 1; txt(g, v[0], x, y - 1, COL.a, 15, "center", true); txt(g, "/" + v[1] + "/", x, y + 23, null, 10, "center"); });
      var cx = X2(st.F[1]), cy = Y1(st.F[0]); g.strokeStyle = COL.b; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.stroke(); seg(g, cx - 13, cy, cx + 13, cy, COL.b, 1.5); seg(g, cx, cy - 13, cx, cy + 13, COL.b, 1.5);
      // spectrum
      var gs = sp.g, Ws = sp.W, Hs = sp.H, fmax = 4000, base = Hs - 30, top = 16; sp.clear(); gs.fillStyle = COL.soft; gs.fillRect(20, top, Ws - 30, base - top);
      function X(f) { return 20 + (Ws - 30) * f / fmax; } var mx = 0, f; for (f = 50; f < fmax; f += 10) mx = Math.max(mx, env(f));
      if (st.src === "voiced") for (var k = 1; k * st.f0 < fmax; k++) { f = k * st.f0; var a = env(f) / mx * Math.min(1, 600 / f + .15); seg(gs, X(f), base, X(f), base - a * (base - top - 6), COL.a, 2.5); }
      else { gs.fillStyle = "rgba(99,102,241,.25)"; for (f = 50; f < fmax; f += 20) { var a2 = env(f) / mx * (.5 + Math.random() * .5); gs.fillRect(X(f), base - a2 * (base - top - 6), 3, a2 * (base - top - 6)); } }
      var pts = []; for (f = 20; f < fmax; f += 10) pts.push([X(f), base - env(f) / mx * (base - top - 6)]); lineP(gs, pts, COL.b, 2);
      for (var i = 0; i < 3; i++) { txt(gs, "F" + (i + 1), X(st.F[i]), top + 8 + i * 0, COL.b, 11, "center", true); seg(gs, X(st.F[i]), top + 16, X(st.F[i]), base, COL.b, 1, [3, 3]); }
      [0, 1000, 2000, 3000, 4000].forEach(function (f2) { txt(gs, f2 / 1000 + "k", X(f2), base + 12, null, 9, "center"); });
      var near = VCHART.map(function (v) { return [Math.hypot((v[2] - st.F[0]) / 3, (v[3] - st.F[1]) / 10), v]; }).sort(function (a, b) { return a[0] - b[0]; })[0];
      out.innerHTML = "<p><b>Formants</b> F1 = " + st.F[0] + " Hz, F2 = " + st.F[1] + " Hz, F3 = " + st.F[2] + " Hz → sounds closest to <b>" + near[1][0] + " /" + near[1][1] + "/</b>. Source pitch f₀ = " + st.f0 + " Hz" + (st.src === "voiced" ? "" : " (ignored: whispered speech has no pitch, only noise)") + ".</p>" +
        "<p>Change only the <b>pitch</b> and the vowel stays the same; change only the <b>formants</b> and the vowel changes. That is the <b>source–filter idea</b> behind frequency-dependent (formant) synthesis: a source (vocal folds or noise) passes through a filter (the shape of your mouth and throat).</p>";
    }
    draw();
  }

  /* ================= 9. concatenation units + two-step TTS ================= */
  var DICT = {
    crumb: [["k", "r", "ʌ", "m"], ["crumb"]], namaste: [["n", "ʌ", "m", "ʌ", "s", "t", "e"], ["na", "ma", "ste"]], kathmandu: [["k", "ʌ", "ʈʰ", "m", "ɑ", "n", "ɖ", "u"], ["kath", "man", "du"]],
    computer: [["k", "ə", "m", "p", "j", "uː", "t", "ə", "r"], ["com", "pu", "ter"]], hello: [["h", "ə", "l", "oʊ"], ["hel", "lo"]],
    dhanyabad: [["dʰ", "ʌ", "n", "j", "ʌ", "b", "aː", "d"], ["dhan", "ya", "bad"]], multimedia: [["m", "ʌ", "l", "t", "i", "m", "iː", "d", "i", "ə"], ["mul", "ti", "me", "di", "a"]]
  };
  function lts(w) { // tiny letter-to-sound fallback
    var map = { a: "ʌ", e: "e", i: "i", o: "o", u: "u", y: "j", c: "k", q: "k", x: "ks" }, ph = [], syl = [], cur = "";
    w.replace(/[^a-z]/g, "").split("").forEach(function (ch, i, arr) {
      var p = map[ch] || ch; if (ch === "h" && ph.length && /[ktdpbgcs]/.test(arr[i - 1])) ph[ph.length - 1] += "ʰ"; else ph.push(p);
      cur += ch; if (/[aeiou]/.test(ch) && !/[aeiou]/.test(arr[i + 1] || "") && i < arr.length - 2) { syl.push(cur); cur = ""; }
    });
    if (cur) syl.push(cur); return [ph, syl];
  }
  function sConcat(root) {
    var st = { text: "namaste", level: "diphone" }, c1 = row(), c2 = row(), pipe = h("div", { "class": "asim-pipe" }), cv = canvas(720, 200, "Speech units and where they are joined"), meters = h("div", { "class": "asim-meters" }), out = note("");
    var inp = h("input", { type: "text", "class": "sim-text", value: st.text, "aria-label": "Text to speak", maxlength: "60" }); inp.addEventListener("input", function () { st.text = inp.value; draw(); });
    var wl = h("label", { "class": "sim-ctl" }); wl.appendChild(h("span", null, ["Text"])); wl.appendChild(inp); c1.appendChild(wl);
    Object.keys(DICT).forEach(function (w) { c1.appendChild(btn(w, function () { inp.value = st.text = w; draw(); })); });
    select(c2, "Unit size", [["phone", "Phones (sounds)"], ["diphone", "Diphones (sound-to-sound transitions)"], ["syllable", "Syllables"], ["word", "Whole words"]], "diphone", function (v) { st.level = v; draw(); });
    var rate = slider(c2, "Rate", 5, 15, 9, 1, function (v) { return (v / 10).toFixed(1) + "×"; }, function () {}), pitch = slider(c2, "Pitch", 5, 20, 10, 1, function (v) { return (v / 10).toFixed(1); }, function () {});
    var vSel = select(c2, "Voice", [["", "default"]], "", function () {});
    c2.appendChild(btn("▶ Speak smoothly (step 2)", function () { speak([st.text]); }, true));
    c2.appendChild(btn("▶ Speak unit by unit", function () { var u = units(); speak(st.level === "word" ? words() : u.syl); }, false, "Joins recorded-style units with gaps so you hear the seams"));
    [c1, c2, pipe, cv.c, meters, out].forEach(function (e) { root.appendChild(e); });
    var tts = window.speechSynthesis;
    function loadVoices() { if (!tts) return; var vs = tts.getVoices().filter(function (v) { return /^(en|hi|ne)/i.test(v.lang); }); vSel.innerHTML = ""; vSel.appendChild(h("option", { value: "" }, ["default"])); vs.forEach(function (v, i) { vSel.appendChild(h("option", { value: v.name }, [v.name + " (" + v.lang + ")"])); }); }
    if (tts) { loadVoices(); tts.addEventListener ? tts.addEventListener("voiceschanged", loadVoices) : (tts.onvoiceschanged = loadVoices); }
    onStop(function () { if (tts) tts.cancel(); });
    function speak(list) {
      if (!tts) { out.insertAdjacentHTML("afterbegin", "<p class='bad'>This browser has no speech synthesis.</p>"); return; }
      stopAll(); var voice = tts.getVoices().filter(function (v) { return v.name === vSel.value; })[0];
      list.forEach(function (s, i) { var u = new SpeechSynthesisUtterance(s); u.rate = rate.value / 10 * (list.length > 1 ? .8 : 1); u.pitch = pitch.value / 10; if (voice) u.voice = voice; u.onstart = function () { flash(i, list.length); }; tts.speak(u); });
    }
    function flash(i, n) { var steps = pipe.querySelectorAll(".st"); steps.forEach(function (s) { s.classList.remove("on"); }); if (steps[3]) steps[3].classList.add("on"); }
    function words() { return st.text.toLowerCase().split(/\s+/).filter(Boolean); }
    function units() {
      var ph = [], syl = [], src = [];
      words().forEach(function (w, wi) { var d = DICT[w.replace(/[^a-z]/g, "")], r = d || lts(w); src.push(d ? "dictionary" : "letter-to-sound rules"); if (wi) ph.push("_"); ph = ph.concat(r[0]); syl = syl.concat(r[1]); });
      return { ph: ph, syl: syl, src: src };
    }
    function draw() {
      var u = units(), ph = u.ph.filter(function (p) { return p !== "_"; }), W = cv.W, g = cv.g, L = 16, R = W - 16; cv.clear();
      pipe.innerHTML = "<div class='st'><small>Input text</small><b>" + esc(st.text || "…") + "</b></div><i>→</i><div class='st'><small>Step 1 · transcription</small><b>" + (u.src.join(", ") || "-") + "</b></div><i>→</i><div class='st'><small>Phonetic string</small><b>/" + esc(u.ph.join(" ").replace(/ _ /g, " | ")) + "/</b></div><i>→</i><div class='st'><small>Step 2 · synthesis</small><b>join units → 🔊</b></div>";
      if (!ph.length) return;
      var n = ph.length, w = (R - L) / n, y = 50;
      txt(g, "Phones on a time line (each box = one sound; transitions happen at the edges)", W / 2, 14, null, 11, "center", true);
      ph.forEach(function (p, i) { g.fillStyle = i % 2 ? "rgba(99,102,241,.18)" : "rgba(99,102,241,.3)"; g.fillRect(L + i * w + 1, y, w - 2, 34); txt(g, p, L + i * w + w / 2, y + 17, null, 14, "center", true); });
      var blocks = [], seams = [];
      if (st.level === "phone") { ph.forEach(function (p, i) { blocks.push([i, i + 1, p]); if (i) seams.push(i); }); }
      else if (st.level === "diphone") { blocks.push([0, .5, "#–" + ph[0]]); for (var i = 0; i < n - 1; i++) { blocks.push([i + .5, i + 1.5, ph[i] + "–" + ph[i + 1]]); seams.push(i + .5); } seams.push(n - .5); blocks.push([n - .5, n, ph[n - 1] + "–#"]); }
      else if (st.level === "syllable") { var per = n / u.syl.length; u.syl.forEach(function (s, i) { blocks.push([i * per, (i + 1) * per, s]); if (i) seams.push(i * per); }); }
      else { var ws = words(), pw = n / ws.length; ws.forEach(function (s, i) { blocks.push([i * pw, (i + 1) * pw, s]); if (i) seams.push(i * pw); }); }
      var cols = [COL.b, COL.c, COL.d, COL.e];
      blocks.forEach(function (b, i) { var x1 = L + b[0] * w, x2 = L + b[1] * w, yy = 104 + (i % 2) * 30; g.fillStyle = cols[i % 4]; g.globalAlpha = .3; g.fillRect(x1 + 1, yy, x2 - x1 - 2, 24); g.globalAlpha = 1; g.strokeStyle = cols[i % 4]; g.lineWidth = 1.5; g.strokeRect(x1 + 1, yy, x2 - x1 - 2, 24); txt(g, b[2], (x1 + x2) / 2, yy + 12, null, 11, "center", true); });
      seams.forEach(function (s) { var x = L + s * w; seg(g, x, y - 6, x, 168, COL.r, 2, [5, 3]); });
      txt(g, "red dashed lines = seams where two stored pieces are glued together · " + seams.length + " seam" + (seams.length === 1 ? "" : "s"), W / 2, 186, COL.r, 11, "center", true);
      var INV = { phone: ["≈ 40 units", 5, 1, "Seams fall exactly on the hard transitions between sounds, so the joins are audible and speech sounds robotic."], diphone: ["≈ 1,500–1,600 units (40 × 40)", 25, 3, "Each unit runs from the middle of one sound to the middle of the next, so the difficult transition is recorded naturally and the seam falls in a steady part. The course example: “crumb” = /kr/ + /rʌ/ + /ʌm/."], syllable: ["≈ 10,000+ units", 60, 4, "Few seams and natural transitions inside each syllable, but many units to record and store."], word: ["≈ 100,000+ units", 100, 5, "Perfect inside each word, but impossible for new words or names (Dhangadhi? Bhaktapur?), and the word-to-word melody still breaks."] }[st.level];
      meters.innerHTML = "<div><small>Inventory to store</small><b>" + INV[0] + "</b><span><i style='width:" + INV[1] + "%;background:#f59e0b'></i></span></div><div><small>Naturalness</small><b>" + "★".repeat(INV[2]) + "☆".repeat(5 - INV[2]) + "</b><span><i style='width:" + INV[2] * 20 + "%;background:#10b981'></i></span></div>";
      out.innerHTML = "<p>" + INV[3] + "</p><p>The browser's voice in step 2 uses a much larger modern unit database, but the two-step idea is the same: <b>text → phonetic transcription (dictionary + rules) → sound</b>. “Speak unit by unit” plays " + (st.level === "word" ? "the words" : "the syllables") + " separately so you can hear what poor joining does to the flow and melody.</p>";
    }
    function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }
    draw();
  }

  /* ================= 10. live speech analysis ================= */
  function heat(v) { // 0..1 → colour (dark blue → violet → pink → yellow)
    var stops = [[13, 17, 40], [76, 29, 149], [219, 39, 119], [249, 115, 22], [253, 230, 138]], p = clamp(v, 0, 1) * 4, i = Math.min(3, Math.floor(p)), f = p - i, a = stops[i], b = stops[i + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * f) + "," + Math.round(a[1] + (b[1] - a[1]) * f) + "," + Math.round(a[2] + (b[2] - a[2]) * f) + ")";
  }
  function sSpectro(root) {
    var st = { on: false, mode: "", hist: [] }, nodes = null, raf = 0, frame = 0;
    var c1 = row(), wv = canvas(720, 90, "Live waveform"), sg = canvas(720, 220, "Scrolling spectrogram 0 to 5 kHz"), pc = canvas(720, 90, "Pitch contour"), stats = h("div", { "class": "asim-meters" }), out = note("");
    var micB = btn("🎙 Live microphone", function () { go("mic"); }, true), demB = btn("▶ Demo voice: “namaste? namaste.”", function () { go("demo"); }), stB = btn("■ Stop", stopIt);
    [micB, demB, stB].forEach(function (b) { c1.appendChild(b); });
    [c1, wv.c, sg.c, pc.c, stats, out].forEach(function (e) { root.appendChild(e); });
    onStop(stopIt);
    function go(mode) {
      stopAll(); var ctx = ac(), an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0; an.minDecibels = -100; an.maxDecibels = -25;
      if (mode === "demo") {
        var x = clip("namaste"), b = ctx.createBuffer(1, x.length, SR); b.getChannelData(0).set(x);
        var s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(an); s.connect(A.master); s.start(); nodes = { an: an, src: s }; begin(mode);
      } else {
        if (!navigator.mediaDevices) { out.innerHTML = "<p class='bad'>Microphone is not available here (it needs HTTPS).</p>"; return; }
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }).then(function (stream) {
          var s2 = ctx.createMediaStreamSource(stream); s2.connect(an); nodes = { an: an, src: s2, stream: stream }; begin(mode);
        }).catch(function () { out.innerHTML = "<p class='bad'>Microphone permission was refused. Try the demo voice instead.</p>"; });
      }
    }
    var off = document.createElement("canvas"); off.width = 720; off.height = 206;
    function blank() { var og = off.getContext("2d"); og.fillStyle = heat(0); og.fillRect(0, 0, off.width, off.height); sg.clear(); sg.g.drawImage(off, 0, 0, sg.W, sg.H - 14); txt(sg.g, "Press a button above to start the spectrogram", sg.W / 2, (sg.H - 14) / 2, "rgba(255,255,255,.8)", 13, "center", true); }
    blank();
    function begin(mode) { st.on = true; st.mode = mode; st.hist = []; blank(); loop(); }
    function stopIt() {
      if (!nodes) return; cancelAnimationFrame(raf); try { if (nodes.src.stop) nodes.src.stop(); nodes.src.disconnect(); } catch (e) { /* ignore */ }
      if (nodes.stream) nodes.stream.getTracks().forEach(function (t) { t.stop(); }); nodes = null; st.on = false;
    }
    var td = new Float32Array(2048), fd = null;
    function loop() {
      if (!nodes || !root.isConnected) { stopIt(); return; }
      raf = requestAnimationFrame(loop); var an = nodes.an, sr = A.ctx.sampleRate; frame++;
      an.getFloatTimeDomainData(td); if (!fd) fd = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(fd);
      // waveform
      var g = wv.g; wv.clear(); g.fillStyle = COL.soft; g.fillRect(0, 0, wv.W, wv.H); var pts = []; for (var i = 0; i < 1024; i += 2) pts.push([wv.W * i / 1024, wv.H / 2 - td[i] * wv.H * .45]); lineP(g, pts, COL.c, 1.5);
      // spectrogram: shift left 2 px, draw new column
      var gs = sg.g, og = off.getContext("2d"), fmax = 5000, bins = Math.floor(fmax / (sr / 2048)), Hh = sg.H - 14, ow = off.width, oh = off.height;
      og.drawImage(off, -3, 0);
      for (var y = 0; y < oh; y++) { var k = Math.floor((1 - y / oh) * bins); og.fillStyle = heat(fd[k] / 255); og.fillRect(ow - 3, y, 3, 1); }
      sg.clear(); gs.drawImage(off, 0, 0, sg.W, Hh);
      [0, 1000, 2000, 3000, 4000].forEach(function (f) { txt(gs, f / 1000 + " kHz", 4, Hh - Hh * f / fmax - 6, "rgba(255,255,255,.85)", 10); });
      txt(gs, "time →  (bright = strong energy; horizontal bright bands in vowels are the formants)", sg.W / 2, Hh + 7, null, 10, "center");
      // features
      var e = 0, z = 0; for (i = 0; i < td.length; i++) { e += td[i] * td[i]; if (i && (td[i] >= 0) !== (td[i - 1] >= 0)) z++; }
      var rmsv = Math.sqrt(e / td.length), db = 20 * Math.log10(rmsv + 1e-9), zcr = z / (td.length / sr) / 2;
      var f0 = frame % 2 ? (st.hist.length ? st.hist[st.hist.length - 1] : 0) : (db > -45 ? pitchOf(td, 0, 1024, sr, 70, 420) : 0);
      var cls = db < -45 ? "silence" : f0 && zcr < 2500 ? "voiced" : "unvoiced";
      st.hist.push(cls === "voiced" ? f0 : 0); if (st.hist.length > 360) st.hist.shift();
      // pitch contour
      var gp = pc.g; pc.clear(); gp.fillStyle = COL.soft; gp.fillRect(0, 0, pc.W, pc.H);
      [100, 200, 300].forEach(function (f) { var yy = pc.H - (f - 50) / 350 * (pc.H - 10) - 5; seg(gp, 0, yy, pc.W, yy, COL.grid, 1); txt(gp, f + " Hz", 4, yy - 7, null, 9); });
      gp.fillStyle = COL.b; st.hist.forEach(function (f, j) { if (f) { gp.beginPath(); gp.arc(pc.W - (st.hist.length - j) * 2, pc.H - (f - 50) / 350 * (pc.H - 10) - 5, 2, 0, 7); gp.fill(); } });
      txt(gp, "pitch contour (intonation): rising = question, falling = statement", pc.W - 6, 10, null, 10, "right");
      if (frame % 6) return;
      var voicedF = st.hist.filter(Boolean), mean = voicedF.reduce(function (a, b) { return a + b; }, 0) / (voicedF.length || 1), sd = Math.sqrt(voicedF.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (voicedF.length || 1));
      var who = !voicedF.length ? "–" : mean < 165 ? "low voice (typical of a man)" : mean < 255 ? "middle voice (typical of a woman)" : "high voice (typical of a child)";
      var how = !voicedF.length ? "–" : sd < 12 ? "flat, monotone" : sd < 35 ? "normal expression" : "lively / emotional or a question";
      var c = { voiced: "#10b981", unvoiced: "#f59e0b", silence: "#94a3b8" }[cls];
      stats.innerHTML = "<div><small>Frame type</small><b style='color:" + c + "'>" + cls + "</b><span><i style='width:100%;background:" + c + "'></i></span></div>" +
        "<div><small>Pitch f₀</small><b>" + (cls === "voiced" ? Math.round(f0) + " Hz" : "–") + "</b><span><i style='width:" + (cls === "voiced" ? clamp((f0 - 60) / 3.4, 0, 100) : 0) + "%;background:#ec4899'></i></span></div>" +
        "<div><small>Level</small><b>" + Math.round(db) + " dBFS</b><span><i style='width:" + clamp((db + 70) / 70 * 100, 0, 100) + "%;background:#6366f1'></i></span></div>" +
        "<div><small>Zero crossings</small><b>" + Math.round(zcr) + " /s</b><span><i style='width:" + clamp(zcr / 60, 0, 100) + "%;background:#06b6d4'></i></span></div>";
      out.innerHTML = "<p><b>Who is speaking?</b> Average pitch " + (voicedF.length ? Math.round(mean) + " Hz" : "–") + " → " + who + ". Real speaker recognition compares many more features (formants, spectrum shape) with stored voice prints.</p>" +
        "<p><b>How was it said?</b> Pitch variation ±" + Math.round(sd) + " Hz → " + how + ". In the demo the first “namaste” falls (statement) and the second rises (question).</p>" +
        "<p><b>What was said?</b> Recognition needs the steps on this page: extract features like these every 10–20 ms, match them to stored patterns (phones / words), then apply grammar. Voiced frames have a pitch and a low zero-crossing rate; unvoiced sounds like “s” have no pitch and many zero crossings.</p>";
    }
    out.innerHTML = "<p>Press <b>Live microphone</b> and say “namaste”, then “namaste?” as a question; try “ssss” and “aaaa”. Audio is analysed in your browser only. Or use the demo voice.</p>";
  }

  /* ================= 11. speech transmission: PCM, ADPCM, vocoder, recognition ================= */
  function muLaw(x) {
    var y = new Float32Array(x.length), L = 256;
    for (var i = 0; i < x.length; i++) { var v = clamp(x[i], -1, 1), c = Math.sign(v) * Math.log(1 + 255 * Math.abs(v)) / Math.log(256), q = (Math.floor(clamp(c, -1, 1 - 1e-9) * L / 2) + .5) / (L / 2); y[i] = Math.sign(q) * (Math.pow(256, Math.abs(q)) - 1) / 255; }
    return y;
  }
  function linPCM(x, bits) { var q = 2 / Math.pow(2, bits), y = new Float32Array(x.length); for (var i = 0; i < x.length; i++) y[i] = (Math.floor(clamp(x[i], -1, 1 - 1e-9) / q) + .5) * q; return y; }
  var IMA_STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
  var IMA_IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
  function adpcm(x) { // encode to 4-bit codes and decode again
    var y = new Float32Array(x.length), pred = 0, idx = 0;
    for (var i = 0; i < x.length; i++) {
      var s = Math.round(clamp(x[i], -1, 1) * 32767), step = IMA_STEP[idx], diff = s - pred, code = 0;
      if (diff < 0) { code = 8; diff = -diff; }
      if (diff >= step) { code |= 4; diff -= step; } if (diff >= step >> 1) { code |= 2; diff -= step >> 1; } if (diff >= step >> 2) code |= 1;
      var dq = step >> 3; if (code & 4) dq += step; if (code & 2) dq += step >> 1; if (code & 1) dq += step >> 2;
      pred = clamp(code & 8 ? pred - dq : pred + dq, -32768, 32767); idx = clamp(idx + IMA_IDX[code & 7], 0, 88); y[i] = pred / 32768;
    }
    return y;
  }
  function silence(x) {
    var F = 160, n = Math.floor(x.length / F), r = [], mx = 0, i, j;
    for (i = 0; i < n; i++) { var e = 0; for (j = 0; j < F; j++) e += x[i * F + j] * x[i * F + j]; r.push(Math.sqrt(e / F)); mx = Math.max(mx, r[i]); }
    var y = muLaw(x), act = 0, hang = 0;
    for (i = 0; i < n; i++) { var on = r[i] > mx * .06; hang = on ? 3 : Math.max(0, hang - 1); if (on || hang) act++; else for (j = 0; j < F; j++) y[i * F + j] = 0; }
    return { y: y, frac: act / Math.max(n, 1) };
  }
  function vocoder(x) { // 16-band channel vocoder at 8 kHz, 20 ms frames, 55 bits/frame
    var sr = 8000, F = 160, n = Math.floor(x.length / F), B = 16, fc = [], i, b, j;
    for (b = 0; b < B; b++) fc.push(250 * Math.pow(3400 / 250, b / (B - 1)));
    var env = []; for (b = 0; b < B; b++) { var y = bqRun(bq("bp", fc[b], 5, sr), x), e = []; for (i = 0; i < n; i++) { var s = 0; for (j = 0; j < F; j++) s += y[i * F + j] * y[i * F + j]; e.push(10 * Math.log10(s / F + 1e-12)); } env.push(e); }
    var top = -Infinity; env.forEach(function (e) { e.forEach(function (v) { top = Math.max(top, v); }); });
    var amp = env.map(function (e) { return e.map(function (v) { var lv = clamp(Math.round((v - (top - 42)) / 6), 0, 7); return lv ? Math.pow(10, (top - 42 + lv * 6) / 20) : 0; }); });
    var f0s = []; for (i = 0; i < n; i++) { var p = pitchOf(x, Math.max(0, i * F - 80), 320, sr, 70, 400); if (p) p = 60 * Math.pow(400 / 60, Math.round(63 * Math.log(p / 60) / Math.log(400 / 60)) / 63); f0s.push(p); }
    var ex = new Float32Array(n * F), ph = 0, seed = 11; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; }
    for (i = 0; i < n; i++) for (j = 0; j < F; j++) { var k = i * F + j; if (f0s[i]) { ph += f0s[i] / sr; if (ph >= 1) { ph -= 1; ex[k] = Math.sqrt(sr / f0s[i]); } } else ex[k] = rnd(); }
    var out = new Float32Array(n * F);
    for (b = 0; b < B; b++) { var z = bqRun(bq("bp", fc[b], 5, sr), ex); for (i = 0; i < n; i++) for (j = 0; j < F; j++) { var a0 = amp[b][i], a1 = i + 1 < n ? amp[b][i + 1] : a0; out[i * F + j] += z[i * F + j] * (a0 + (a1 - a0) * j / F); } }
    return normalize(out, .8);
  }
  function sTx(root) {
    var st = { src: null, label: "namaste", text: "namaste" }, c1 = row(), grid = h("div", { "class": "asim-tx" }), chart = canvas(720, 230, "Bit rate of each method, logarithmic scale"), out = note(""), status = h("span", { "class": "asim-small" });
    c1.appendChild(btn("Use synthetic 'namaste'", function () { st.src = null; st.text = "namaste"; txtI.value = "namaste"; build(); }));
    c1.appendChild(btn("● Record my voice (5 s)", function () { stopAll(); record(5, function (s) { status.textContent = s; }).then(function (x) { st.src = x; status.textContent = "Recorded ✓ — type what you said for the last method"; build(); }).catch(function (e) { status.textContent = e.message; }); }));
    var txtI = h("input", { type: "text", "class": "sim-text", value: "namaste", "aria-label": "Recognised text" }); txtI.addEventListener("input", function () { st.text = txtI.value; build(); });
    var tl = h("label", { "class": "sim-ctl" }); tl.appendChild(h("span", null, ["Text (for method 7)"])); tl.appendChild(txtI); c1.appendChild(tl); c1.appendChild(status);
    [c1, grid, chart.c, out].forEach(function (e) { root.appendChild(e); });
    function build() {
      var x48 = st.src || clip("namaste"), x = normalize(resampleDown(x48, SR, 8000), .8), dur = x.length / 8000, sil = silence(x), bitsTxt = (st.text.length + 1) * 8;
      var M = [
        ["Original (8 kHz, 16-bit)", "reference", 128000, x, "Linear PCM, 65,536 levels: what the microphone gives after telephone band-limiting."],
        ["1 · PCM, linear 8-bit", "PCM", 64000, linPCM(x, 8), "Every sample coded with 256 equal steps. Quiet parts become noisy because the steps are too coarse for them."],
        ["1 · PCM, μ-law 8-bit (G.711)", "PCM", 64000, muLaw(x), "The telephone standard: 256 steps that are fine for quiet sounds and coarse for loud ones. Same 64 kbit/s, clearly better."],
        ["2 · Source coding: ADPCM 4-bit", "Source", 32000, adpcm(x), "Sends only the change from a predicted value with 4 bits. Half the rate of PCM with nearly the same quality."],
        ["2 · Source coding: silence suppression", "Source", Math.round(64000 * sil.frac), sil.y, "Frames with no speech are not sent at all (" + Math.round((1 - sil.frac) * 100) + "% here). Mobile phones and VoIP do this."],
        ["2 · Source coding: channel vocoder", "Source", 2750, vocoder(x), "Sends only 16 band loudness values (3 bits each) + pitch (6 bits) + voiced flag every 20 ms = 55 bits/20 ms. Sounds robotic but intelligible."],
        ["3 · Recognition / synthesis", "Recog", Math.round(bitsTxt / dur), null, "Recognise the words, send only the text (" + bitsTxt + " bits), speak them again at the receiver. Tiny rate, but the speaker's own voice and emotion are lost."]
      ];
      grid.innerHTML = "";
      M.forEach(function (m, i) {
        var card = h("div", { "class": "asim-card" }), th = canvas(220, 40, "Waveform of " + m[0]);
        card.appendChild(h("div", { "class": "t" }, [h("b", { text: m[0] }), h("span", { "class": "rate", text: fmtRate(m[2]) })]));
        if (m[3]) thumb(th, m[3], [COL.a, COL.b, COL.c, COL.d, COL.e, COL.r, COL.a][i]); else { th.clear(); txt(th.g, "“" + st.text + "” → text only", 110, 20, null, 11, "center", true); }
        card.appendChild(th.c); card.appendChild(h("p", { text: m[4] }));
        card.appendChild(btn("▶ Listen", function () { if (m[3]) playClip(m[3], 8000); else sayIt(st.text); }, i === 0));
        grid.appendChild(card);
      });
      var g = chart.g, W = chart.W, L = 230, R = W - 70; chart.clear();
      function X(r) { return L + (R - L) * (Math.log10(r) - 1) / 4.2; }
      [10, 100, 1000, 10000, 100000].forEach(function (r) { seg(g, X(r), 6, X(r), 206, COL.grid, 1); txt(g, fmtRate(r), X(r), 218, null, 10, "center"); });
      M.forEach(function (m, i) { var y = 8 + i * 28; txt(g, m[0].replace(/^\d · /, ""), L - 8, y + 11, null, 11, "right", !i); g.fillStyle = [COL.a, COL.b, COL.b, COL.c, COL.c, COL.c, COL.d][i]; g.globalAlpha = .85; g.fillRect(L, y, Math.max(2, X(m[2]) - L), 22); g.globalAlpha = 1; txt(g, fmtRate(m[2]), X(m[2]) + 6, y + 11, null, 11, "left", true); });
      out.innerHTML = "<p>Bit rates on a logarithmic scale: from PCM to recognition/synthesis the rate falls by a factor of about <b>" + Math.round(64000 / Math.max(1, M[6][2])).toLocaleString() + "</b>. The lower the rate, the more the receiver must <i>know</i> about speech, and the more of the speaker's personality is lost.</p><p class='asim-small'>All coding runs in your browser on " + dur.toFixed(1) + " s of audio at 8 kHz, the telephone bandwidth (300–3,400 Hz).</p>";
    }
    function sayIt(t) { if (!window.speechSynthesis) return; stopAll(); var u = new SpeechSynthesisUtterance(t); u.rate = .9; speechSynthesis.speak(u); }
    onStop(function () { if (window.speechSynthesis) speechSynthesis.cancel(); });
    build();
  }

  /* ================= registry ================= */
  var REG = { wave: sWave, harmonics: sHarm, db: sDb, adc: sAdc, filesize: sSize, piano: sPiano, smpte: sSmpte, formant: sFormant, concat: sConcat, spectro: sSpectro, speechtx: sTx };
  function init() {
    stopAll();
    document.querySelectorAll(".sim[data-asim]").forEach(function (r) {
      if (r.dataset.ready) return; r.dataset.ready = 1; var fn = REG[r.dataset.asim];
      if (!fn) { r.textContent = "Unknown simulation: " + r.dataset.asim; return; }
      r.classList.add("asim");
      if (r.dataset.title) r.appendChild(h("div", { "class": "asim-head" }, [h("b", { text: r.dataset.title }), h("span", { text: "🔊 sound on · moderate volume" })]));
      try { fn(r); } catch (e) { r.appendChild(h("p", { "class": "bad", text: "Simulation failed to load: " + e.message })); }
    });
  }
  window.addEventListener("pagehide", stopAll);
  if (window.document$) window.document$.subscribe(init); else if (document.readyState !== "loading") init(); else document.addEventListener("DOMContentLoaded", init);
})();
