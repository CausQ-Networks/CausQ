/* CausQ glass motion: iridescent field plus a pre-rendered ice-blue glass sequence.
   Frames are original CausQ renders. Playback is scroll-linked, with a short idle loop. */
(function(){
  'use strict';

  var COUNT = 96;
  var IDLE = 14;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var heroCanvas = document.getElementById('heroGlass');
  var hero = document.getElementById('hero');
  var poster = document.querySelector('.hv-glass-poster');
  var frames = new Array(COUNT + 1);
  var loaded = 0;

  function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
  function smooth(t){ t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t){ return a + (b - a) * t; }

  function frameSrc(i){
    return 'assets/img/motion/hero/' + String(i).padStart(4, '0') + '.webp';
  }

  function heroProgress(){
    if (!hero) return 0;
    var total = Math.max(1, hero.offsetHeight - window.innerHeight);
    var top = -hero.getBoundingClientRect().top;
    return clamp(top / total, 0, 1);
  }

  /* Map sticky-hero scroll onto the baked stages so the assembly reads like Hevn:
     idle rings, capsule seat, column push, float, recede. */
  function frameForProgress(p, now, t0){
    if (p < 0.02) {
      return 1 + Math.floor(((now - t0) / 120) % IDLE);
    }
    if (p < 0.28) return lerp(IDLE, 40, smooth((p - 0.02) / 0.26));
    if (p < 0.58) return lerp(40, 62, smooth((p - 0.28) / 0.30));
    if (p < 0.82) return lerp(62, 80, smooth((p - 0.58) / 0.24));
    return lerp(80, COUNT, smooth((p - 0.82) / 0.18));
  }

  function nearest(index){
    index = clamp(Math.round(index), 1, COUNT);
    if (frames[index]) return frames[index];
    for (var d = 1; d < COUNT; d++) {
      if (frames[index - d]) return frames[index - d];
      if (frames[index + d]) return frames[index + d];
    }
    return null;
  }

  var loading = {};
  function loadFrame(i){
    if (frames[i] || loading[i] || i < 1 || i > COUNT) return;
    loading[i] = true;
    var img = new Image();
    img.decoding = 'async';
    img.onload = function(){
      frames[i] = img;
      loaded += 1;
    };
    img.onerror = function(){ loading[i] = false; };
    img.src = frameSrc(i);
  }

  function fitBox(img, w, h){
    var scale = Math.min(w / img.width, h / img.height);
    var dw = img.width * scale;
    var dh = img.height * scale;
    return { dw: dw, dh: dh, dx: (w - dw) * 0.5, dy: (h - dh) * 0.5 };
  }

  function drawHero(ctx, img, w, h){
    var box = fitBox(img, w, h);
    ctx.drawImage(img, box.dx, box.dy, box.dw, box.dh);
  }

  function drawMobileHero(ctx, img, w, h, p){
    var assembled = smooth(clamp((p - 0.04) / 0.30, 0, 1));
    var restW = Math.min(w * 1.18, 460);
    var restH = restW * (img.height / img.width);
    var full = fitBox(img, w, h);
    var dw = restW + (full.dw - restW) * assembled;
    var dh = restH + (full.dh - restH) * assembled;
    var dx = (w - dw) * 0.5;
    var restTop = 52;
    var dy = restTop + (full.dy - restTop) * assembled;

    if (assembled < 0.98) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, 168 + assembled * (h - 168));
      ctx.clip();
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, h - (132 + assembled * (h - 132)), w, 132 + assembled * (h - 132));
      ctx.clip();
      ctx.drawImage(img, dx, h - restH - 4 + (full.dy - (h - restH - 4)) * assembled, dw, dh);
      ctx.restore();
    }
    if (assembled > 0.02) {
      ctx.save();
      ctx.globalAlpha = assembled;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    }
  }

  function paintIris(ctx, w, h, t, scroll){
    var g = ctx.createLinearGradient(0, 0, w * 0.2, h);
    g.addColorStop(0, '#eaf4fb');
    g.addColorStop(0.42, '#f7fbfe');
    g.addColorStop(1, '#f6f1ea');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    function blob(x, y, r, color){
      var rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    var dx = Math.sin(t * 0.12) * 46;
    var dy = Math.cos(t * 0.09) * 28;
    var span = Math.max(w, h);
    blob(w * 0.02 + dx, h * 0.18 + dy, span * 0.58, 'rgba(120, 196, 236, 0.55)');
    blob(w * 0.98 - dx, h * 0.12, span * 0.52, 'rgba(255, 196, 164, 0.48)');
    blob(w * 0.18, h * 0.08, span * 0.28, 'rgba(255, 214, 150, 0.22)');
    blob(w * 0.78, h * 0.22, span * 0.26, 'rgba(186, 168, 240, 0.24)');
    blob(w * 0.62, h * 0.48 + scroll * 18, span * 0.30, 'rgba(146, 220, 206, 0.22)');
    blob(w * 0.34, h * 0.72, span * 0.34, 'rgba(168, 206, 240, 0.20)');
    blob(w * 0.88, h * 0.70, span * 0.28, 'rgba(255, 176, 196, 0.16)');
    blob(w * 0.50, h * 0.40, span * 0.36, 'rgba(255, 255, 255, 0.28)');
  }

  function initHero(){
    if (!heroCanvas) return;
    if (reduce) {
      document.documentElement.classList.add('reduce-motion');
      return;
    }
    var ctx = heroCanvas.getContext('2d', { alpha: false });
    if (!ctx) {
      document.documentElement.classList.add('no-webgl');
      return;
    }

    var dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 820 ? 1.25 : 1.6);
    var lead = hero ? hero.querySelector('.hv-hero-lead') : null;
    var stats = hero ? hero.querySelector('.hv-stats') : null;
    var running = true;
    var visible = true;
    var t0 = performance.now();
    var first = true;

    function resize(){
      var w = heroCanvas.clientWidth || window.innerWidth;
      var h = heroCanvas.clientHeight || window.innerHeight;
      heroCanvas.width = Math.round(w * dpr);
      heroCanvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    if ('IntersectionObserver' in window && hero) {
      new IntersectionObserver(function(entries){
        visible = !!(entries[0] && entries[0].isIntersecting);
      }, { threshold: 0.02 }).observe(hero);
    }
    document.addEventListener('visibilitychange', function(){
      running = !document.hidden;
    });

    loadFrame(1);
    var next = 2;
    function pump(){
      var budget = next <= IDLE ? 2 : 1;
      while (budget-- && next <= COUNT) loadFrame(next++);
      if (next <= COUNT) setTimeout(pump, next <= IDLE ? 36 : 64);
    }
    if ('requestIdleCallback' in window) requestIdleCallback(pump, { timeout: 600 });
    else setTimeout(pump, 120);

    function frame(now){
      requestAnimationFrame(frame);
      if (!running || !visible) return;
      var t = (now - t0) / 1000;
      var p = heroProgress();
      var ease = smooth(p);
      var w = heroCanvas.clientWidth || window.innerWidth;
      var h = heroCanvas.clientHeight || window.innerHeight;
      var index = frameForProgress(p, now, t0);

      paintIris(ctx, w, h, t, ease);
      var img = nearest(index);
      if (img) {
        if (w < 820) drawMobileHero(ctx, img, w, h, p);
        else drawHero(ctx, img, w, h);
      }

      if (hero) {
        hero.style.setProperty('--hero-p', ease.toFixed(4));
        if (lead) {
          var fade = 1 - smooth(clamp((p - 0.03) / 0.26, 0, 1));
          lead.style.opacity = String(fade);
          lead.style.filter = 'blur(' + ((1 - fade) * 12).toFixed(2) + 'px)';
          lead.style.transform = 'translateY(' + ((1 - fade) * -18) + 'px)';
        }
        if (stats) {
          var statsStart = w < 820 ? 0.14 : 0.52;
          var sf = 1 - smooth(clamp((p - statsStart) / 0.20, 0, 1));
          stats.style.opacity = String(sf);
        }
      }

      if (first && img) {
        first = false;
        document.documentElement.classList.add('glass-ready');
        if (poster) poster.setAttribute('hidden', '');
      }
    }
    requestAnimationFrame(frame);
  }

  function initTrust(){
    var slots = document.querySelectorAll('[data-glass]');
    slots.forEach(function(el){
      var kind = el.getAttribute('data-glass') || 'orbit';
      var img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.src = 'assets/img/motion/glass-' + kind + '.webp';
      img.onerror = function(){ el.classList.add('is-fallback'); };
      el.appendChild(img);
      el.classList.add('is-ready');
    });
  }

  function boot(){
    if (reduce) document.documentElement.classList.add('reduce-motion');
    initTrust();
    initHero();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
