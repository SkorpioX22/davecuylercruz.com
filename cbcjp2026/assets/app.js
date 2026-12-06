/* ============================================================
   CBC Joint Picnic 2026 — editorial event album · interaction layer
   ============================================================ */
(function () {
  "use strict";
  var A = window.ALBUM;
  if (!A) return;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SLIDE_MS = 4000;

  function isLand(e) { return e.photo.w > e.photo.h; }

  /* pack rows to exactly 12 columns, respecting orientation */
  function computeSpans(list) {
    var spans = [], i = 0;
    while (i < list.length) {
      var a = isLand(list[i]);
      var b = i + 1 < list.length ? isLand(list[i + 1]) : null;
      if (b === null) { spans.push(a ? 6 : 5); i++; continue; }
      if (a && b) { spans.push(6, 6); i += 2; }
      else if (a) { spans.push(7, 5); i += 2; }          /* landscape, portrait */
      else if (b) { spans.push(5, 7); i += 2; }          /* portrait, landscape */
      else {                                             /* portrait, portrait */
        if (i + 2 < list.length) { spans.push(4, 4, 4); i += 3; }
        else { spans.push(5, 5); i += 2; }
      }
    }
    return spans;
  }

  var all = [];          // every entry in running order
  var sections = [];     // {meta, el, entries, leadEntry?}

  A.segments.forEach(function (s, si) {
    var entries = s.photos.map(function (p) {
      return { seg: s, segIdx: si, photo: p };
    });
    all = all.concat(entries);
    sections.push({ meta: s, idx: si, entries: entries });
  });

  var $ = function (id) { return document.getElementById(id); };
  $("photoCount").dataset.count = all.length;
  $("segmentCount").dataset.count = sections.length;

  /* ================= ticker ================= */
  (function buildTicker() {
    var track = $("tickerTrack");
    if (!track) return;
    var phrase =
      "<b>CBC JOINT PICNIC</b><i>✳</i>" +
      "<b>PHOTO ALBUM</b><i>✳</i>" +
      "<b>2026</b><i>✳</i>" +
      "<b>CBC JOINT PICNIC</b><i>✳</i>";
    var half = "<span>" + phrase + phrase + "</span>";
    track.innerHTML = half + half;
  })();

  /* ================= hero photo ================= */
  (function heroPhoto() {
    var img = $("heroImg");
    if (!img) return;
    var pick = null;
    for (var i = 0; i < all.length && !pick; i++) {
      var e = all[i];
      if (e.photo.w > e.photo.h) pick = e;
    }
    if (!pick) pick = all[0];
    if (!pick) return;
    img.src = pick.photo.display;
    img.alt = pick.seg.name + " — " + pick.photo.file;
  })();

  /* ================= programme nav ================= */
  (function buildProgramme() {
    var track = $("progTrack");
    if (!track) return;
    sections.forEach(function (sec, i) {
      var b = document.createElement("button");
      b.className = "prog-item";
      b.type = "button";
      b.dataset.idx = i;
      b.innerHTML =
        '<span class="no">' + String(i + 1).padStart(2, "0") + "</span>" +
        escape(sec.meta.name) +
        ' <span class="cnt">' + sec.meta.photos.length + "</span>";
      b.addEventListener("click", function () {
        var target = $("seg" + i);
        if (target) target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      });
      track.appendChild(b);
    });
  })();

  /* ================= gallery ================= */
  var hasIO = "IntersectionObserver" in window;

  /* prefetch observer: kick lazy images 1200px before they enter view */
  var kickIO = hasIO
    ? new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          if (e.target.__kick) e.target.__kick.loading = "eager";
          kickIO.unobserve(e.target);
        });
      }, { rootMargin: "1200px 0px 1200px 0px", threshold: 0 })
    : null;

  /* reveal observer: play the wipe only when in view AND decoded */
  var revealIO = hasIO
    ? new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          if (e.target.__enter) e.target.__enter();
          else e.target.classList.add("in");
          revealIO.unobserve(e.target);
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0 })
    : null;

  /* hand-drawn doodle variants for section heads */
  var DOODLES = [
    /* sprig */
    '<g stroke="#267F74" stroke-width="3.5" fill="#267F74" stroke-linecap="round" filter="url(#rough2)">' +
      '<path d="M4 26 Q22 22 40 6" fill="none"/>' +
      '<path d="M14 24 q2 -9 11 -9 q-1 10 -11 9 z" stroke-width="2"/>' +
      '<path d="M26 17 q3 -9 12 -8 q-2 10 -12 8 z" stroke-width="2"/></g>',
    /* sparkle */
    '<g stroke="#FFD36A" stroke-width="4.5" stroke-linecap="round" filter="url(#rough2)">' +
      '<path d="M22 4 V28"/><path d="M8 16 H36"/><path d="M34 6 L36 8" stroke-width="3.5"/>' +
      '<path d="M8 26 L10 24" stroke-width="3.5"/></g>',
    /* waves */
    '<g stroke="#308CA3" stroke-width="4.5" fill="none" stroke-linecap="round" filter="url(#rough2)">' +
      '<path d="M3 12 q7 -8 14 0 q7 8 14 0 q6 -7 12 0"/>' +
      '<path d="M6 24 q7 -8 14 0 q7 8 14 0" opacity=".7"/></g>'
  ];

  function makeTile(entry, span, order, eager) {
    var p = entry.photo;
    var t = document.createElement("div");
    t.className = "tile s" + span;
    t.tabIndex = 0;
    t.setAttribute("role", "button");
    t.setAttribute("aria-label", entry.seg.name + " " + p.file);
    t.style.aspectRatio = p.w + " / " + p.h;
    t.style.setProperty("--d", (order % 4) * 70 + "ms");

    var img = document.createElement("img");
    img.src = p.thumb;
    img.alt = entry.seg.name + " — " + p.file;
    img.decoding = "async";
    if (eager) {
      img.loading = "eager";
      img.fetchPriority = "high";
    } else {
      img.loading = "lazy";
    }
    t.appendChild(img);

    /* reveal only when BOTH in view and decoded — no black-then-pop */
    var loaded = !!(img.complete && img.naturalWidth);
    var visible = false;
    function tryShow() {
      if (loaded && visible) t.classList.add("in");
    }
    function markLoaded() { loaded = true; tryShow(); }
    if (!loaded) {
      img.addEventListener("load", markLoaded, { once: true });
      img.addEventListener("error", markLoaded, { once: true });
      setTimeout(markLoaded, 5000); /* safety net if load stalls */
    }
    t.__enter = function () { visible = true; tryShow(); };
    if (kickIO) { t.__kick = img; kickIO.observe(t); }
    if (revealIO) revealIO.observe(t);
    else { visible = true; tryShow(); }

    var cap = document.createElement("div");
    cap.className = "tile-cap";
    cap.innerHTML =
      '<span><span class="cap-seg">' + escape(entry.seg.name) + '</span>' +
      '<span class="cap-file">' + escape(p.file) + "</span></span>" +
      "<span class=\"cap-file\">↓ FULL RES</span>";
    t.appendChild(cap);

    var dl = document.createElement("a");
    dl.className = "tile-dl";
    dl.href = p.full;
    dl.download = p.file;
    dl.title = "Download full photo";
    dl.setAttribute("aria-label", "Download " + p.file);
    dl.innerHTML = "↓";
    dl.addEventListener("click", function (ev) { ev.stopPropagation(); });
    t.appendChild(dl);

    t.addEventListener("click", function () { openSection(entry); });
    t.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openSection(entry); }
    });
    if (revealIO) revealIO.observe(t); else t.classList.add("in");
    return t;
  }

  function buildGallery() {
    var root = $("gallery");
    if (!root) return;
    var eagerBudget = 16;

    sections.forEach(function (sec, i) {
      var el = document.createElement("section");
      el.className = "seg";
      el.id = "seg" + i;

      var head = document.createElement("header");
      head.className = "seg-head";
      head.innerHTML =
        '<span class="seg-no">' + String(i + 1).padStart(2, "0") + "</span>" +
        '<h2 class="seg-title">' + escape(sec.meta.name) + "</h2>" +
        '<span class="seg-count"><b>' + sec.meta.photos.length + "</b> FRAMES</span>" +
        '<svg class="seg-doodle" viewBox="0 0 44 30" aria-hidden="true">' +
        DOODLES[i % DOODLES.length] + "</svg>";
      el.appendChild(head);
      if (revealIO) revealIO.observe(head); else head.classList.add("in");

      /* interlude: sections 10+ get a full-bleed lead landscape */
      var list = sec.entries.slice();
      if (sec.entries.length >= 10) {
        var leadIdx = -1;
        for (var k = 0; k < Math.min(8, list.length); k++) {
          if (list[k].photo.w > list[k].photo.h) { leadIdx = k; break; }
        }
        if (leadIdx >= 0) {
          var lead = list.splice(leadIdx, 1)[0];
          var il = document.createElement("figure");
          il.className = "interlude";
          il.tabIndex = 0;
          il.setAttribute("role", "button");
          il.setAttribute("aria-label", "Open photo " + lead.photo.file);
          (function (entry, element) {
            element.addEventListener("click", function () { openSection(entry); });
            element.addEventListener("keydown", function (event) {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openSection(entry);
              }
            });
          })(lead, il);
          il.style.aspectRatio = lead.photo.w + " / " + lead.photo.h; /* reserve height pre-load */
          var li = document.createElement("img");
          li.src = lead.photo.display;
          li.alt = lead.seg.name + " — " + lead.photo.file;
          li.loading = "lazy";
          li.decoding = "async";
          il.appendChild(li);
          var ilt = document.createElement("figcaption");
          ilt.className = "interlude-txt";
          ilt.innerHTML =
            "<span>" + escape(lead.photo.file) + "</span>" +
            '<span class="il-no">' + String(i + 1).padStart(2, "0") + " / " +
            String(sec.meta.photos.length).padStart(2, "0") + "</span>";
          il.appendChild(ilt);
          el.appendChild(il);
          /* reveal when visible AND decoded */
          var liLoaded = li.complete && li.naturalWidth, liVis = false;
          function liTry() { if (liLoaded && liVis) il.classList.add("in"); }
          if (!liLoaded) {
            li.addEventListener("load", function () { liLoaded = true; liTry(); }, { once: true });
            li.addEventListener("error", function () { liLoaded = true; liTry(); }, { once: true });
            setTimeout(function () { liLoaded = true; liTry(); }, 5000);
          }
          il.__enter = function () { liVis = true; liTry(); };
          if (kickIO) { il.__kick = li; kickIO.observe(il); }
          if (revealIO) revealIO.observe(il); else il.classList.add("in");
          interludes.push({ el: il, img: li });
          sec.leadEntry = lead;
        }
      }

      var grid = document.createElement("div");
      grid.className = "grid";
      var packed = computeSpans(list);
      list.forEach(function (entry, j) {
        /* first ~16 photos load eagerly for instant first paint */
        grid.appendChild(makeTile(entry, packed[j], j, eagerBudget > 0));
        if (eagerBudget > 0) eagerBudget--;
      });
      el.appendChild(grid);
      root.appendChild(el);
      sec.el = el;
    });
  }
  var interludes = [];
  buildGallery();

  /* ================= reveal for titles / stats ================= */

  /* ================= counters ================= */
  (function counters() {
    var nums = document.querySelectorAll("[data-count]");
    if (!nums.length) return;
    function run(el) {
      var target = parseInt(el.dataset.count, 10) || 0;
      if (reduce) { el.textContent = target; return; }
      var t0 = null, dur = 1500;
      function tick(t) {
        if (!t0) t0 = t;
        var p = Math.min((t - t0) / dur, 1);
        el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { run(e.target); io.unobserve(e.target); } });
      }, { threshold: 0.4 });
      nums.forEach(function (n) { io.observe(n); });
    } else nums.forEach(run);
  })();

  /* ================= scroll engine ================= */
  var bar = $("progressBar");
  var heroLines = [].slice.call(document.querySelectorAll(".hero [data-speed]"));
  var heroFig = $("heroFig");
  var progTrack = $("progTrack");
  var ticking = false;
  var activeIdx = -1;

  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    var vh = window.innerHeight;
    var docH = document.documentElement.scrollHeight - vh;

    if (bar) bar.style.width = (docH > 0 ? (y / docH) * 100 : 0) + "%";

    if (!reduce) {
      if (y < vh * 1.3) {
        heroLines.forEach(function (el) {
          el.style.transform = "translate3d(0," + (y * parseFloat(el.dataset.speed || 0)).toFixed(1) + "px,0)";
        });
        if (heroFig && window.innerWidth >= 761) {
          heroFig.style.transform = "translate3d(0," + (y * -0.06).toFixed(1) + "px,0)";
        }
      }
      for (var i = 0; i < interludes.length; i++) {
        var it = interludes[i];
        var r = it.el.getBoundingClientRect();
        if (r.bottom > -100 && r.top < vh + 100) {
          var p = (r.top + r.height / 2) / vh;      /* 0 bottom → 1 top */
          var shift = (0.5 - p) * r.height * 0.10;
          it.img.style.transform = "translate3d(0," + shift.toFixed(1) + "px,0)";
        }
      }
    }

    /* scroll spy */
    var line = y + 130;
    var act = -1;
    for (var s = 0; s < sections.length; s++) {
      var el = sections[s].el;
      if (!el) continue;
      if (el.offsetTop <= line && el.offsetTop + el.offsetHeight > line) { act = s; break; }
    }
    if (act !== activeIdx && act >= 0) {
      activeIdx = act;
      var items = progTrack ? progTrack.children : [];
      for (var q = 0; q < items.length; q++) items[q].classList.toggle("on", q === act);
      var cur = items[act];
      if (cur && progTrack) {
        var targetL = cur.offsetLeft - progTrack.clientWidth / 2 + cur.offsetWidth / 2;
        progTrack.scrollTo({ left: Math.max(0, targetL), behavior: reduce ? "auto" : "smooth" });
      }
    }
    ticking = false;
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  window.addEventListener("resize", function () { requestAnimationFrame(onScroll); });

  /* ================= lightbox ================= */
  var lb = $("lightbox"),
    lbA = $("lbImgA"), lbB = $("lbImgB"),
    lbSeg = $("lbSeg"), lbFile = $("lbFile"),
    lbCount = $("lbCount"), lbBar = $("lbBar"),
    lbDl = $("lbDownload"), lbPlay = $("lbSlideshow"),
    navBtn = $("slideshowBtn");

  var list = [];       // entries in viewer
  var idx = 0;
  var front = null;    // visible img element
  var playing = false;
  var timer = null;
  var pad3 = function (n) { return String(n).padStart(3, "0"); };

  function swapTo(photo, entry) {
    var back = front === lbA ? lbB : lbA;
    back.alt = entry.seg.name + " — " + photo.file;
    function reveal() {
      back.onload = null; /* avoid re-triggering when hi-res swaps in */
      if (front) front.classList.remove("show");
      back.classList.add("show");
      front = back;
    }
    /* instant: cached grid thumb first, then swap to 1600px when decoded */
    back.onload = reveal;
    back.src = photo.thumb;
    if (back.complete && back.naturalWidth) reveal();
    var hi = new Image();
    hi.onload = function () { back.src = photo.display; }; /* decode cached: no flash */
    hi.src = photo.display;
  }

  function paintProgress(animateSlide) {
    var pct = list.length ? ((idx + 1) / list.length) * 100 : 0;
    if (playing && animateSlide) {
      lbBar.style.transition = "none";
      lbBar.style.width = "0%";
      requestAnimationFrame(function () {
        lbBar.style.transition = "width " + SLIDE_MS + "ms linear";
        lbBar.style.width = "100%";
      });
    } else {
      lbBar.style.transition = "width .35s ease";
      lbBar.style.width = pct + "%";
    }
  }

  function render(animateSlide) {
    var e = list[idx];
    if (!e) return;
    swapTo(e.photo, e);
    lbSeg.textContent = String(e.segIdx + 1).padStart(2, "0") + " — " + e.seg.name;
    lbFile.textContent = e.photo.file;
    lbCount.textContent = pad3(idx + 1) + "/" + pad3(list.length);
    lbDl.href = e.photo.full;
    lbDl.setAttribute("download", e.photo.file);
    paintProgress(!!animateSlide);
    /* neighbours preloaded ±2 */
    [idx + 1, idx - 1, idx + 2, idx - 2].forEach(function (n) {
      var nx = list[(n + list.length) % list.length];
      if (nx) { var im = new Image(); im.src = nx.photo.display; }
    });
  }

  function open(scopeList, startEntry) {
    list = scopeList;
    idx = Math.max(0, list.indexOf(startEntry));
    if (idx < 0) idx = 0;
    lb.hidden = false;
    document.body.style.overflow = "hidden";
    render(false);
  }

  function step(d) {
    if (!list.length) return;
    idx = (idx + d + list.length) % list.length;
    render(playing);
  }

  function close() {
    stopPlay();
    lb.hidden = true;
    document.body.style.overflow = "";
  }

  function openSection(entry) {
    var sec = sections[entry.segIdx];
    open(sec.entries.slice(), entry);
  }

  /* --- slideshow --- */
  function startPlay() {
    if (playing) return;
    if (lb.hidden) { open(all, null); idx = 0; render(false); }
    playing = true;
    tickLabel();
    render(true);
    timer = setInterval(function () { step(1); }, SLIDE_MS);
  }
  function stopPlay() {
    playing = false;
    if (timer) clearInterval(timer);
    timer = null;
    tickLabel();
    if (!lb.hidden) paintProgress(false);
  }
  function togglePlay() { playing ? stopPlay() : startPlay(); }
  function tickLabel() {
    if (navBtn) {
      navBtn.innerHTML = playing ? "&#10073;&#10073; PAUSE" : "&#9654; SLIDESHOW";
      navBtn.classList.toggle("live", playing);
    }
    if (lbPlay) {
      lbPlay.innerHTML = playing ? "&#10073;&#10073; PAUSE" : "&#9654; PLAY";
      lbPlay.classList.toggle("live", playing);
    }
  }

  $("lbClose").addEventListener("click", close);
  $("lbPrev").addEventListener("click", function () { step(-1); });
  $("lbNext").addEventListener("click", function () { step(1); });
  $("lbStage").addEventListener("click", function (e) {
    if (e.target === e.currentTarget) step(1);
  });
  lbPlay.addEventListener("click", togglePlay);
  if (navBtn) navBtn.addEventListener("click", togglePlay);

  document.addEventListener("keydown", function (e) {
    if (lb.hidden) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "d" || e.key === "D") lbDl.click();
    else if (e.key === " ") { e.preventDefault(); togglePlay(); }
  });

  var tx = null;
  lb.addEventListener("touchstart", function (e) { tx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener("touchend", function (e) {
    if (tx === null) return;
    var dx = e.changedTouches[0].clientX - tx;
    if (Math.abs(dx) > 55) step(dx < 0 ? 1 : -1);
    tx = null;
  });

  /* ================= misc controls ================= */
  var toTop = $("toTop");
  if (toTop) toTop.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  });

  function escape(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  tickLabel();
  onScroll();
})();
