/*
 * Suflo — After Effects Editorial (Dynamic Link) Modulu
 *
 * Premiere Pro icinden tek tikla:
 *   1. KCaptions.aeVerisi(true) kelime zaman damgalarini & *vurgu* isaretlerini okur
 *   2. Kullanicinin sectigi Vurgu Rengi, Font, Boyut ve Reels Safe Zone ayarlarini uygular
 *   3. After Effects'te duzenlenebilir kelime katmanli + Glow/Light Sweep/Rays efektli .aep uretir
 *   4. Premiere Pro'ya Dynamic Link ile importAEComps uzerinden ust kanala yerlestirir
 */
(function () {
  "use strict";

  var FONT_PAIRS = {
    Inter: { norm: "Inter-SemiBold", emp: "Inter-ExtraBold" },
    Montserrat: { norm: "Montserrat-SemiBold", emp: "Montserrat-ExtraBold" },
    Poppins: { norm: "Poppins-SemiBold", emp: "Poppins-ExtraBold" },
    NotoSansArabic: { norm: "NotoSansArabic-SemiBold", emp: "NotoSansArabic-ExtraBold" },
    Arial: { norm: "ArialMT", emp: "Arial-BoldMT" }
  };

  function populateFontSelect(famMap) {
    var sel = el("ed-ae-font");
    if (!sel) return;
    var pinned = ["Inter", "Montserrat", "Poppins", "Noto Sans Arabic", "Arial"];
    var fams = Object.keys(famMap).sort(function (a, b) {
      var ia = pinned.indexOf(a), ib = pinned.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      return a.localeCompare(b);
    });
    if (!fams.length) return;
    var prevVal = sel.value;
    sel.innerHTML = "";
    for (var fi = 0; fi < fams.length; fi++) {
      var fName = fams[fi];
      var entry = famMap[fName];
      var normPs = entry.norm || entry.all[0].ps;
      var empPs = entry.emp || entry.all[entry.all.length - 1].ps || normPs;
      var key = "SYS_" + fName;
      FONT_PAIRS[key] = { norm: normPs, emp: empPs };
      var opt = document.createElement("option");
      opt.value = key;
      opt.textContent = fName + " (" + normPs + ")";
      sel.appendChild(opt);
    }
    if (prevVal && FONT_PAIRS[prevVal]) sel.value = prevVal;
    else if (FONT_PAIRS["SYS_Inter"]) sel.value = "SYS_Inter";
  }

  function loadSystemFonts() {
    var sel = el("ed-ae-font");
    if (!sel) return;
    try {
      var cp = require("child_process");
      var jxa = [
        'ObjC.import("AppKit");',
        'var fm = $.NSFontManager.sharedFontManager;',
        'var fams = fm.availableFontFamilies;',
        'var out = [];',
        'for (var i = 0; i < fams.count; i++) {',
        '  var f = ObjC.unwrap(fams.objectAtIndex(i));',
        '  if (!f || f.charAt(0) === "." || f === "ø") continue;',
        '  var mems = fm.availableMembersOfFontFamily(f);',
        '  var arr = [];',
        '  if (mems) {',
        '    for (var j = 0; j < mems.count; j++) {',
        '      var m = mems.objectAtIndex(j);',
        '      var ps = ObjC.unwrap(m.objectAtIndex(0));',
        '      if (!ps || /^font0{4,}/i.test(ps)) continue;',
        '      arr.push({ ps: ps, style: String(ObjC.unwrap(m.objectAtIndex(1)) || "").toLowerCase(), weight: Number(ObjC.unwrap(m.objectAtIndex(2)) || 5) });',
        '    }',
        '  }',
        '  if (arr.length) out.push({ fam: f, faces: arr });',
        '}',
        'JSON.stringify(out);'
      ].join("\n");
      cp.execFile("osascript", ["-l", "JavaScript", "-e", jxa], { maxBuffer: 16 * 1024 * 1024, timeout: 15000 }, function (err, stdout) {
        if (!err && stdout) {
          try {
            var list = JSON.parse(stdout.trim());
            var famMap = {};
            for (var i = 0; i < list.length; i++) {
              var item = list[i];
              var f = String(item.fam || "").trim();
              if (!f || !item.faces || !item.faces.length) continue;
              famMap[f] = { all: item.faces, norm: "", emp: "" };
              for (var j = 0; j < item.faces.length; j++) {
                var fc = item.faces[j];
                var st = fc.style || "";
                if (!famMap[f].norm && (st.indexOf("semibold") !== -1 || st === "regular" || st === "medium" || fc.weight === 5 || fc.weight === 6)) {
                  famMap[f].norm = fc.ps;
                }
                if (!famMap[f].emp && (st.indexOf("extrabold") !== -1 || st.indexOf("black") !== -1 || st === "bold" || st.indexOf("heavy") !== -1 || fc.weight >= 9)) {
                  famMap[f].emp = fc.ps;
                }
              }
            }
            if (Object.keys(famMap).length) {
              populateFontSelect(famMap);
              return;
            }
          } catch (eJxa) {}
        }
        cp.execFile("system_profiler", ["SPFontsDataType", "-json"], { maxBuffer: 16 * 1024 * 1024, timeout: 45000 }, function (err2, stdout2) {
          if (err2 || !stdout2) return;
          try {
            var data = JSON.parse(stdout2);
            var items = data.SPFontsDataType || [];
            var famMap2 = {};
            for (var i = 0; i < items.length; i++) {
              var faces = items[i].typefaces || [];
              for (var j = 0; j < faces.length; j++) {
                var tf = faces[j];
                if (tf.enabled === "no") continue;
                var fam = String(tf.family || "").trim();
                var ps = String(tf._name || "").trim();
                var style = String(tf.style || "").toLowerCase();
                if (!fam || !ps) continue;
                if (!famMap2[fam]) famMap2[fam] = { all: [], norm: "", emp: "" };
                famMap2[fam].all.push({ ps: ps, style: style });
                if (!famMap2[fam].norm && (style.indexOf("semibold") !== -1 || style === "regular" || style === "medium")) {
                  famMap2[fam].norm = ps;
                }
                if (!famMap2[fam].emp && (style.indexOf("extrabold") !== -1 || style.indexOf("black") !== -1 || style === "bold" || style.indexOf("heavy") !== -1)) {
                  famMap2[fam].emp = ps;
                }
              }
            }
            populateFontSelect(famMap2);
          } catch (eParse) {}
        });
      });
    } catch (eSys) {}
  }

  var STOPWORDS = {
    the:1, a:1, an:1, and:1, or:1, but:1, in:1, on:1, at:1, to:1, of:1, for:1,
    is:1, are:1, was:1, were:1, be:1, been:1, that:1, this:1, it:1, you:1, we:1,
    they:1, he:1, she:1, my:1, your:1, his:1, her:1, with:1, from:1, by:1, as:1,
    ve:1, veya:1, ama:1, bir:1, bu:1, su:1, o:1, da:1, de:1, ki:1, ile:1, icin:1,
    mi:1, mu:1, ne:1, ben:1, sen:1, biz:1, siz:1
  };

  function el(id) { return document.getElementById(id); }
  function toast(m, tur, sure) { if (window.KApp && KApp.toast) KApp.toast(m, tur, sure); }
  function setStatus(m) { var s = el("ed-ae-status"); if (s) s.textContent = m || ""; }

  function hexToRgb01(hex) {
    var h = String(hex || "#FF821A").replace(/^#/, "");
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.slice(0, 2), 16) / 255;
    var g = parseInt(h.slice(2, 4), 16) / 255;
    var b = parseInt(h.slice(4, 6), 16) / 255;
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return [1.0, 0.5098, 0.102];
    return [Number(r.toFixed(4)), Number(g.toFixed(4)), Number(b.toFixed(4))];
  }

  function fixWordText(t) {
    return String(t || "").replace(/\bQuran\b/g, "Qur'an").replace(/\bquran\b/g, "Qur'an");
  }

  function isArabicText(t) {
    return /[\u0600-\u06FF]/.test(String(t || ""));
  }

  function toUpperForLang(s, isTr) {
    var str = String(s || "");
    if (!isTr) return str.toUpperCase();
    return str.replace(/i/g, "İ").replace(/ı/g, "I").toLocaleUpperCase("tr-TR");
  }

  function normSec(sec) {
    var n = Number(sec);
    if (!isFinite(n)) return 0;
    if (n < -100000) n += 400000;
    return n < 0 ? 0 : n;
  }

  var BREAK_BEFORE_WORDS = {
    and:1, but:1, or:1, so:1, because:1, yet:1, although:1, though:1, while:1,
    when:1, where:1, which:1, who:1, unless:1, until:1, since:1, than:1,
    ama:1, fakat:1, lakin:1, ancak:1, "çünkü":1, cunku:1, veya:1, yoksa:1,
    "eğer":1, eger:1, madem:1, hem:1, "üstelik":1, ustelik:1, oysa:1, halbuki:1, yani:1
  };

  var NO_TRAIL_WORDS = {
    the:1, a:1, an:1, to:1, in:1, on:1, at:1, of:1, for:1, by:1, with:1, from:1,
    into:1, onto:1, as:1, is:1, are:1, was:1, were:1, be:1, been:1, am:1,
    i:1, you:1, he:1, she:1, it:1, we:1, they:1, my:1, your:1, his:1, her:1,
    our:1, their:1, this:1, that:1, these:1, those:1, not:1, no:1, very:1, too:1, just:1,
    bir:1, bu:1, "şu":1, su:1, o:1, ve:1, ile:1, "için":1, icin:1, gibi:1, kadar:1,
    "göre":1, gore:1, "doğru":1, dogru:1, "karşı":1, karsi:1, en:1, "çok":1, cok:1,
    daha:1, pek:1, "hiç":1, hic:1, her:1, "bazı":1, bazi:1, "tüm":1, tum:1,
    "bütün":1, butun:1, ne:1, "nasıl":1, nasil:1, neden:1, "niçin":1, nicin:1,
    ben:1, sen:1, biz:1, siz:1, da:1, de:1, ki:1
  };

  function splitPhraseBalanced(phrase) {
    // 1..5 kelimeyse tek ekran
    if (phrase.length <= 5) {
      var totChars = 0;
      for (var ci = 0; ci < phrase.length; ci++) totChars += phrase[ci].text.length;
      if (phrase.length <= 4 || totChars <= 30) return [phrase];
    }
    // Dinamik programlama ile 2-5 kelimelik en dogal alt obeklere bol (5+1 yetim birakma)
    var n = phrase.length;
    var dp = new Array(n + 1);
    var prev = new Array(n + 1);
    for (var i = 0; i <= n; i++) { dp[i] = 1e9; prev[i] = -1; }
    dp[0] = 0;
    for (var endIdx = 1; endIdx <= n; endIdx++) {
      for (var len = 1; len <= 5; len++) {
        var stIdx = endIdx - len;
        if (stIdx < 0 || dp[stIdx] >= 1e9) continue;
        var chars = 0;
        for (var k = stIdx; k < endIdx; k++) chars += phrase[k].text.length + 1;
        var pen = 0;
        // Tek kelimelik bloklara yuksek ceza (cumle sonu degilse)
        if (len === 1) pen += (endIdx === n && /[.!?…]$/.test(phrase[endIdx - 1].text)) ? 14 : 60;
        else if (len === 2) pen += 6;
        else if (len === 3 || len === 4) pen += 0;
        else if (len === 5) pen += (chars > 30 ? 12 : 4);
        if (chars > 34) pen += (chars - 34) * 2;
        var lastW = phrase[endIdx - 1];
        var lastLow = lastW.cleanLow;
        // Blok sonu edat/belirtec ile bitmesin
        if (endIdx < n && NO_TRAIL_WORDS[lastLow] && !/[,;:—–.!?…]$/.test(lastW.text)) pen += 28;
        // Virgul/duraklama sonunda kesmek odullendirilir
        if (endIdx < n && /[,;:—–]$/.test(lastW.text)) pen -= 12;
        // Sonraki kelime baglacsa oncesinden kesmek odullendirilir
        if (endIdx < n && BREAK_BEFORE_WORDS[phrase[endIdx].cleanLow]) pen -= 10;
        // Kelimeler arasi bosluk (pause) varsa kesmek odullendirilir
        if (endIdx < n) {
          var gap = phrase[endIdx].start - lastW.end;
          if (gap >= 0.18) pen -= Math.min(18, gap * 40);
        }
        var cost = dp[stIdx] + pen;
        if (cost < dp[endIdx]) { dp[endIdx] = cost; prev[endIdx] = stIdx; }
      }
    }
    var chunks = [];
    var cur = n;
    while (cur > 0) {
      var p = prev[cur];
      if (p < 0) { p = Math.max(0, cur - 4); }
      chunks.unshift(phrase.slice(p, cur));
      cur = p;
    }
    return chunks;
  }

  function buildBlocksFromCues(cues, lang, styleMode) {
    var mode = styleMode || "vurgu";
    var allSample = "";
    for (var ci = 0; ci < cues.length; ci++) allSample += " " + String(cues[ci].text || "");
    var isTr = (String(lang || "").toLowerCase().indexOf("tr") === 0) || /[çğıİöşüÇĞÖŞÜ]/.test(allSample);

    // Tum cue'lardan kesintisiz kelime akisi cikar (satir kirilimi kaynakli yapay bolunmeleri onle)
    var stream = [];
    for (var i = 0; i < cues.length; i++) {
      var cue = cues[i];
      var rawText = String(cue.text || "");
      var emphMap = {};
      var matches = rawText.match(/\*([^*]+)\*/g) || [];
      for (var mi = 0; mi < matches.length; mi++) {
        var inner = matches[mi].replace(/\*/g, "").trim().toLowerCase().split(/\s+/);
        for (var ii = 0; ii < inner.length; ii++) {
          if (inner[ii]) emphMap[inner[ii].replace(/[.,!?;:"'…—–]/g, "")] = true;
        }
      }
      var hasExplicit = Object.keys(emphMap).length > 0;
      var words = (cue.words && cue.words.length) ? cue.words : null;
      if (!words) {
        var parts = rawText.replace(/\*/g, "").trim().split(/\s+/);
        var cSt = normSec(cue.start);
        var cEn = Math.max(cSt + 0.3, normSec(cue.end));
        var step = (cEn - cSt) / Math.max(1, parts.length);
        words = parts.map(function (pw, pi) {
          return { text: pw, start: cSt + pi * step, end: cSt + (pi + 1) * step };
        });
      }
      for (var wi = 0; wi < words.length; wi++) {
        var wObj = words[wi];
        var wRaw = fixWordText(String(wObj.text || wObj.word || "").replace(/\*/g, "").trim());
        if (!wRaw) continue;
        var wStart = normSec(wObj.start);
        var wEnd = Math.max(wStart + 0.05, normSec(wObj.end || (wStart + 0.25)));
        var cleanLow = wRaw.replace(/[.,!?;:"'…—–]/g, "").toLowerCase();
        stream.push({
          text: wRaw,
          cleanLow: cleanLow,
          start: wStart,
          end: wEnd,
          explicitEmp: hasExplicit ? !!emphMap[cleanLow] : null,
          isAr: isArabicText(wRaw)
        });
      }
    }
    if (!stream.length) return [];

    // 1. Asama: Sert sinirlardan (cumle sonu noktalama, >= 0.35s duraklama, dil degisimi) obeklere ayir
    var phrases = [];
    var curPhrase = [];
    for (var si = 0; si < stream.length; si++) {
      var w = stream[si];
      if (curPhrase.length > 0) {
        var prevW = curPhrase[curPhrase.length - 1];
        var pause = w.start - prevW.end;
        var hardPunct = /[.!?…]$/.test(prevW.text);
        var langSwitch = (w.isAr !== prevW.isAr);
        var clauseBreak = /[,;:—–]$/.test(prevW.text) && curPhrase.length >= 2;
        if (hardPunct || pause >= 0.35 || langSwitch || (clauseBreak && pause >= 0.12)) {
          phrases.push(curPhrase);
          curPhrase = [];
        }
      }
      curPhrase.push(w);
    }
    if (curPhrase.length) phrases.push(curPhrase);

    // 2. Asama: Uzun obekleri DP ile 2-5 kelimelik dengeli ekranlara bol
    var slices = [];
    for (var pi = 0; pi < phrases.length; pi++) {
      var sub = splitPhraseBalanced(phrases[pi]);
      for (var qi = 0; qi < sub.length; qi++) {
        if (sub[qi].length) slices.push(sub[qi]);
      }
    }

    // 3. Asama: Bloklari olustur ve vurgu kelimelerini sec
    var blocks = [];
    var idx = 1;
    for (var bi = 0; bi < slices.length; bi++) {
      var slice = slices[bi];
      var bStart = slice[0].start;
      var bEnd = Math.max(bStart + 0.15, slice[slice.length - 1].end);
      if (bi + 1 < slices.length) {
        var nextStart = slices[bi + 1][0].start;
        if (nextStart > bStart) bEnd = Math.min(bEnd + 0.08, Math.max(bStart + 0.15, nextStart - 0.02));
      } else {
        bEnd = bEnd + 0.25;
      }

      var hasExplicitAny = false;
      for (var ei = 0; ei < slice.length; ei++) {
        if (slice[ei].explicitEmp !== null) { hasExplicitAny = true; break; }
      }
      var autoEmp = {};
      if (!hasExplicitAny) {
        var scored = [];
        for (var ai = 0; ai < slice.length; ai++) {
          var cl = slice[ai].cleanLow;
          if (!cl || STOPWORDS[cl] || NO_TRAIL_WORDS[cl]) continue;
          var sc = cl.length + (/[0-9]/.test(cl) ? 6 : 0) + (/[.!?]$/.test(slice[ai].text) ? 3 : 0);
          scored.push({ idx: ai, sc: sc });
        }
        scored.sort(function (a, b) { return b.sc - a.sc; });
        if (scored.length > 0) autoEmp[scored[0].idx] = true;
        if (scored.length > 1 && slice.length >= 4) autoEmp[scored[1].idx] = true;
      }

      var blockWords = [];
      var blockSample = "";
      for (var wi2 = 0; wi2 < slice.length; wi2++) {
        var sw = slice[wi2];
        blockSample += " " + sw.text;
        var isEmp = (mode === "uniform") ? false : (hasExplicitAny ? !!sw.explicitEmp : !!autoEmp[wi2]);
        var wTxt = (mode === "vurgu" && isEmp && !sw.isAr) ? toUpperForLang(sw.text, isTr) : sw.text;
        blockWords.push({
          text: wTxt,
          start: Number(Math.max(bStart, sw.start).toFixed(3)),
          is_vurgu: isEmp,
          rays: (mode === "vurgu") && isEmp && wi2 === slice.length - 1
        });
      }
      if (blockWords.length) {
        blocks.push({
          id: "B" + (idx < 10 ? "0" : "") + idx,
          lang: isArabicText(blockSample) ? "ar" : (lang || "en"),
          end: Number(bEnd.toFixed(3)),
          words: blockWords
        });
        idx++;
      }
    }
    return blocks;
  }

  function buildAeJsxScript(opts) {
    return [
      "#target aftereffects",
      "(function () {",
      "  var jsonFile = new File(" + JSON.stringify(opts.cuesPath) + ");",
      "  jsonFile.encoding = 'UTF-8';",
      "  jsonFile.open('r');",
      "  var raw = jsonFile.read();",
      "  jsonFile.close();",
      "  var blocks = eval('(' + raw + ')');",
      "",
      "  var targetAep = " + JSON.stringify(opts.aepPath) + ";",
      "  var aepFile = new File(targetAep);",
      "  var hasOpenProject = (app.project && (app.project.file !== null || app.project.numItems > 0));",
      "  if (!hasOpenProject) {",
      "    if (aepFile.exists) { app.open(aepFile); } else { app.newProject(); }",
      "  }",
      "",
      "  var compName = " + JSON.stringify(opts.compName) + ";",
      "  for (var i = app.project.numItems; i >= 1; i--) {",
      "    var it = app.project.item(i);",
      "    if (it instanceof CompItem && it.name === compName) it.remove();",
      "  }",
      "",
      "  var COMP_W = " + opts.width + ";",
      "  var COMP_H = " + opts.height + ";",
      "  var FPS = " + opts.fps + ";",
      "  var COMP_DUR = " + opts.duration + ";",
      "  var SAFE_ZONE_ON = " + (opts.safeZone ? "true" : "false") + ";",
      "  var ASPECT = COMP_W / Math.max(1, COMP_H);",
      "  var IS_LANDSCAPE = (ASPECT > 1.15);",
      "  var IS_SQUARE = (ASPECT >= 0.85 && ASPECT <= 1.15);",
      "  var SCALE_F = Math.min(COMP_W, COMP_H) / 2160.0;",
      "  var SAFE_MAX_W = SAFE_ZONE_ON ? Math.round(COMP_W * (IS_LANDSCAPE ? 0.78 : (IS_SQUARE ? 0.82 : 0.73))) : Math.round(COMP_W * 0.90);",
      "  var SAFE_LEFT_MIN = SAFE_ZONE_ON ? Math.round(COMP_W * (IS_LANDSCAPE ? 0.11 : (IS_SQUARE ? 0.09 : 0.12))) : Math.round(COMP_W * 0.05);",
      "  var SAFE_TOP_MIN = SAFE_ZONE_ON ? Math.round(COMP_H * (IS_LANDSCAPE ? 0.08 : (IS_SQUARE ? 0.08 : 0.14))) : Math.round(COMP_H * 0.05);",
      "  var SAFE_BOTTOM_MAX = SAFE_ZONE_ON ? Math.round(COMP_H * (IS_LANDSCAPE ? 0.89 : (IS_SQUARE ? 0.88 : 0.775))) : Math.round(COMP_H * 0.93);",
      "  var RAW_Y_PCT = " + opts.yPct + ";",
      "  var EFF_Y_PCT = (SAFE_ZONE_ON && IS_LANDSCAPE && Math.abs(RAW_Y_PCT - 66.7) < 0.2) ? 78.0 : RAW_Y_PCT;",
      "  var BASE_CENTER_Y = Math.round(COMP_H * (EFF_Y_PCT / 100.0));",
      "  var MAX_WORDS_LINE = IS_LANDSCAPE ? 6 : 4;",
      "",
      "  var comp = app.project.items.addComp(compName, COMP_W, COMP_H, 1.0, COMP_DUR, FPS);",
      "  comp.bgColor = [0, 0, 0];",
      "  var COLOR_WHITE = [1.0, 1.0, 1.0];",
      "  var COLOR_EMP = " + JSON.stringify(opts.empRgb) + ";",
      "  var FADE_DUR = 5.0 / FPS;",
      "  var ANIM_MODE = " + JSON.stringify(opts.animMode || "blur-fade") + ";",
      "  var STYLE_MODE = " + JSON.stringify(opts.styleMode || "vurgu") + ";",
      "  var UNIFORM_SIZE = (STYLE_MODE !== 'vurgu');",
      "  var SIZE_NORM = Math.max(24, Math.round(" + opts.sizeNorm + " * SCALE_F));",
      "  var SIZE_EMP = UNIFORM_SIZE ? SIZE_NORM : Math.max(32, Math.round(" + opts.sizeEmp + " * SCALE_F));",
      "  var FONT_NORM = " + JSON.stringify(opts.fontNorm) + ";",
      "  var FONT_EMP = UNIFORM_SIZE ? FONT_NORM : " + JSON.stringify(opts.fontEmp) + ";",
      "",
      "  function setEase(prop, k1, k2, dims) {",
      "    var e1 = new KeyframeEase(0, 33.33), e2 = new KeyframeEase(0, 65.0);",
      "    var d = dims || 1;",
      "    try {",
      "      if (prop.isSpatial) { d = 1; }",
      "      else if (prop.propertyValueType === PropertyValueType.ThreeD) { d = 3; }",
      "      else if (prop.propertyValueType === PropertyValueType.TwoD) { d = 2; }",
      "    } catch (eDim) {}",
      "    var a1 = [], a2 = [];",
      "    for (var di = 0; di < d; di++) { a1.push(e1); a2.push(e2); }",
      "    prop.setInterpolationTypeAtKey(k1, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);",
      "    prop.setInterpolationTypeAtKey(k2, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);",
      "    try {",
      "      prop.setTemporalEaseAtKey(k1, a1, a2);",
      "      prop.setTemporalEaseAtKey(k2, a2, a1);",
      "    } catch (eEase) {}",
      "  }",
      "",
      "  function addBaseEffects(layer, tStart, basePos) {",
      "    var tr = layer.property('Transform');",
      "    if (ANIM_MODE !== 'instant' && ANIM_MODE !== 'typewriter') {",
      "      var op = tr.property('Opacity');",
      "      var k1 = op.addKey(tStart), k2 = op.addKey(tStart + FADE_DUR);",
      "      op.setValueAtKey(k1, 0); op.setValueAtKey(k2, 100); setEase(op, k1, k2, 1);",
      "    }",
      "    if (ANIM_MODE === 'blur-fade' || ANIM_MODE === 'slide-up' || ANIM_MODE === 'slide-down' || ANIM_MODE === 'punch-zoom') {",
      "      var blur = layer.property('Effects').addProperty('ADBE Gaussian Blur 2');",
      "      var bv = blur.property('Blurriness');",
      "      var bDur = (ANIM_MODE === 'slide-up' || ANIM_MODE === 'slide-down') ? (6.0 / FPS) : FADE_DUR;",
      "      var bk1 = bv.addKey(tStart), bk2 = bv.addKey(tStart + bDur);",
      "      bv.setValueAtKey(bk1, (ANIM_MODE === 'slide-up' || ANIM_MODE === 'slide-down' || ANIM_MODE === 'punch-zoom') ? 8 : 14); bv.setValueAtKey(bk2, 0); setEase(bv, bk1, bk2, 1);",
      "    }",
      "    if ((ANIM_MODE === 'slide-up' || ANIM_MODE === 'slide-down') && basePos) {",
      "      var pos = tr.property('Position');",
      "      var dy = (ANIM_MODE === 'slide-up') ? 48 : -48;",
      "      var pk1 = pos.addKey(tStart), pk2 = pos.addKey(tStart + 6.0 / FPS);",
      "      pos.setValueAtKey(pk1, [basePos[0], basePos[1] + dy]);",
      "      pos.setValueAtKey(pk2, [basePos[0], basePos[1]]);",
      "      setEase(pos, pk1, pk2, 1);",
      "    }",
      "    if (ANIM_MODE === 'pop-scale') {",
      "      var sc = tr.property('Scale');",
      "      var sk1 = sc.addKey(tStart), sk2 = sc.addKey(tStart + 4.0 / FPS), sk3 = sc.addKey(tStart + 6.0 / FPS);",
      "      sc.setValueAtKey(sk1, [72, 72]); sc.setValueAtKey(sk2, [108, 108]); sc.setValueAtKey(sk3, [100, 100]);",
      "      setEase(sc, sk1, sk2, 3); setEase(sc, sk2, sk3, 3);",
      "    }",
      "    if (ANIM_MODE === 'punch-zoom') {",
      "      var sc2 = tr.property('Scale');",
      "      var zk1 = sc2.addKey(tStart), zk2 = sc2.addKey(tStart + 5.0 / FPS);",
      "      sc2.setValueAtKey(zk1, [135, 135]); sc2.setValueAtKey(zk2, [100, 100]);",
      "      setEase(sc2, zk1, zk2, 3);",
      "    }",
      "    if (ANIM_MODE === 'tracking-in') {",
      "      try {",
      "        var animT = layer.property('Text').property('Animators').addProperty('ADBE Text Animator');",
      "        var trkProp = animT.property('Properties').addProperty('ADBE Text Tracking Amount');",
      "        var tk1 = trkProp.addKey(tStart), tk2 = trkProp.addKey(tStart + 7.0 / FPS);",
      "        trkProp.setValueAtKey(tk1, 60); trkProp.setValueAtKey(tk2, 0); setEase(trkProp, tk1, tk2, 1);",
      "      } catch (eTrk) {}",
      "    }",
      "    if (ANIM_MODE === 'typewriter') {",
      "      try {",
      "        var animW = layer.property('Text').property('Animators').addProperty('ADBE Text Animator');",
      "        animW.property('Properties').addProperty('ADBE Text Opacity').setValue(0);",
      "        var selW = animW.property('Selectors').addProperty('ADBE Text Selector');",
      "        var stProp = selW.property('Start');",
      "        var wk1 = stProp.addKey(tStart), wk2 = stProp.addKey(tStart + 6.0 / FPS);",
      "        stProp.setValueAtKey(wk1, 0); stProp.setValueAtKey(wk2, 100);",
      "      } catch (eTw) {}",
      "    }",
      "    var ds = layer.property('Effects').addProperty('ADBE Drop Shadow');",
      "    ds.property('Opacity').setValue(140); ds.property('Distance').setValue(8); ds.property('Softness').setValue(24);",
      "  }",
      "",
      "  function addVurguEffects(layer, tStart, rect, isRays) {",
      "    var gl = layer.property('Effects').addProperty('ADBE Glo2');",
      "    gl.property('Glow Threshold').setValue(68); gl.property('Glow Radius').setValue(26); gl.property('Glow Intensity').setValue(0.28);",
      "    var sw = layer.property('Effects').addProperty('CC Light Sweep');",
      "    sw.property('Direction').setValue(-30); sw.property('Shape').setValue(2); sw.property('Width').setValue(54);",
      "    sw.property('Sweep Intensity').setValue(22); sw.property('Edge Intensity').setValue(8);",
      "    var cy = rect.top + rect.height * 0.5, sc = sw.property('Center');",
      "    var sk1 = sc.addKey(tStart + 0.03), sk2 = sc.addKey(tStart + 0.48);",
      "    sc.setValueAtKey(sk1, [rect.left - 80, cy]); sc.setValueAtKey(sk2, [rect.left + rect.width + 80, cy]);",
      "    setEase(sc, sk1, sk2);",
      "    if (isRays) {",
      "      var lr = layer.property('Effects').addProperty('CC Light Rays');",
      "      lr.property('Intensity').setValue(12); lr.property('Radius').setValue(55);",
      "      lr.property('Center').setValue([rect.left + rect.width * 0.5, cy]);",
      "    }",
      "  }",
      "",
      "  app.beginSuppressDialogs();",
      "  var ctrlLayer = comp.layers.addNull();",
      "  ctrlLayer.name = 'SUFLO_CONTROL';",
      "  ctrlLayer.guideLayer = true;",
      "  ctrlLayer.label = 11;",
      "  var fxPos = ctrlLayer.property('Effects').addProperty('ADBE Point Control');",
      "  fxPos.name = 'Genel Konum';",
      "  fxPos.property('Point').setValue([COMP_W * 0.5, COMP_H * 0.5]);",
      "  var fxW = ctrlLayer.property('Effects').addProperty('ADBE Slider Control');",
      "  fxW.name = 'Kelime Boslugu';",
      "  fxW.property('Slider').setValue(0);",
      "  var fxL = ctrlLayer.property('Effects').addProperty('ADBE Slider Control');",
      "  fxL.name = 'Satir Araligi';",
      "  fxL.property('Slider').setValue(0);",
      "  var fxS = ctrlLayer.property('Effects').addProperty('ADBE Slider Control');",
      "  fxS.name = 'Genel Olcek';",
      "  fxS.property('Slider').setValue(100);",
      "  function bindMasterCtrl(layer, wordOffset, lineOffset) {",
      "    try {",
      "      layer.property('Transform').property('Position').expression =",
      "        \"var c=thisComp.layer('SUFLO_CONTROL');var d=c.effect('Genel Konum')('Point')-[thisComp.width/2,thisComp.height/2];\" +",
      "        \"var w=c.effect('Kelime Boslugu')('Slider')*(\" + wordOffset + \");var l=c.effect('Satir Araligi')('Slider')*(\" + lineOffset + \");value+d+[w,l];\";",
      "      layer.property('Transform').property('Scale').expression =",
      "        \"var s=thisComp.layer('SUFLO_CONTROL').effect('Genel Olcek')('Slider')/100;[value[0]*s,value[1]*s];\";",
      "    } catch (eExpr) {}",
      "  }",
      "  var createdCount = 0, clampedCount = 0;",
      "  for (var bi = 0; bi < blocks.length; bi++) {",
      "    var blk = blocks[bi], isAr = (blk.lang === 'ar'), wordObjs = [];",
      "    for (var wi = 0; wi < blk.words.length; wi++) {",
      "      var w = blk.words[wi];",
      "      var tl = comp.layers.addText(w.text);",
      "      tl.name = (w.is_vurgu ? '[VURGU] ' : '') + blk.id + '_' + w.text;",
      "      var td = tl.property('Source Text').value;",
      "      if (isAr) {",
      "        td.font = (!UNIFORM_SIZE && w.is_vurgu) ? 'NotoSansArabic-ExtraBold' : 'NotoSansArabic-SemiBold';",
      "        td.fontSize = (!UNIFORM_SIZE && w.is_vurgu) ? Math.round(SIZE_EMP * 1.05) : Math.round(SIZE_NORM * 1.08);",
      "      } else {",
      "        td.font = (!UNIFORM_SIZE && w.is_vurgu) ? FONT_EMP : FONT_NORM;",
      "        td.fontSize = (!UNIFORM_SIZE && w.is_vurgu) ? SIZE_EMP : SIZE_NORM;",
      "      }",
      "      td.fillColor = w.is_vurgu ? COLOR_EMP : COLOR_WHITE;",
      "      td.tracking = isAr ? 0 : -15;",
      "      td.justification = ParagraphJustification.LEFT_JUSTIFY;",
      "      tl.property('Source Text').setValue(td);",
      "      var rect = tl.sourceRectAtTime(0, false);",
      "      tl.property('Transform').property('Anchor Point').setValue([rect.left, 0]);",
      "      wordObjs.push({ layer: tl, data: w, rect: rect, w: rect.width, h: rect.height });",
      "    }",
      "    var lines = [], curLine = [], curW = 0;",
      "    for (var k = 0; k < wordObjs.length; k++) {",
      "      var wo = wordObjs[k];",
      "      var gap = curLine.length > 0 ? Math.round((wo.data.is_vurgu || curLine[curLine.length - 1].data.is_vurgu ? 54 : 40) * SCALE_F) : 0;",
      "      if (curLine.length > 0 && (curW + gap + wo.w > SAFE_MAX_W || curLine.length >= MAX_WORDS_LINE)) {",
      "        lines.push(curLine); curLine = [wo]; curW = wo.w;",
      "      } else { curLine.push(wo); curW += gap + wo.w; }",
      "    }",
      "    if (curLine.length > 0) lines.push(curLine);",
      "    var lineWidths = [], maxLineW = 0, lineGaps = [];",
      "    for (var li = 0; li < lines.length; li++) {",
      "      var ln = lines[li], lw = 0, gaps = [];",
      "      for (var m = 0; m < ln.length; m++) {",
      "        lw += ln[m].w;",
      "        if (m < ln.length - 1) {",
      "          var g = Math.round(((ln[m].data.is_vurgu || ln[m + 1].data.is_vurgu) ? 54 : 40) * SCALE_F);",
      "          gaps.push(g); lw += g;",
      "        }",
      "      }",
      "      lineWidths.push(lw); lineGaps.push(gaps); if (lw > maxLineW) maxLineW = lw;",
      "    }",
      "    var blockLeft = Math.max(SAFE_LEFT_MIN, (COMP_W - maxLineW) * 0.5);",
      "    var lineHeights = [], totalH = 0;",
      "    for (var li = 0; li < lines.length; li++) {",
      "      var hasV = false;",
      "      for (var m = 0; m < lines[li].length; m++) if (lines[li][m].data.is_vurgu) hasV = true;",
      "      var lh = hasV ? Math.round(SIZE_EMP * 1.32) : Math.round(SIZE_NORM * 1.50);",
      "      lineHeights.push(lh); totalH += lh;",
      "    }",
      "    var yCursor = BASE_CENTER_Y - totalH * 0.5 + lineHeights[0] * 0.72;",
      "    var topY = yCursor - lineHeights[0] * 0.72;",
      "    var bottomY = yCursor + (totalH - lineHeights[0]) + Math.round(40 * SCALE_F);",
      "    if (SAFE_ZONE_ON && bottomY > SAFE_BOTTOM_MAX) {",
      "      yCursor -= (bottomY - SAFE_BOTTOM_MAX);",
      "      clampedCount++;",
      "    } else if (SAFE_ZONE_ON && topY < SAFE_TOP_MIN) {",
      "      yCursor += (SAFE_TOP_MIN - topY);",
      "      clampedCount++;",
      "    }",
      "    for (var li = 0; li < lines.length; li++) {",
      "      var ln = lines[li], lw = lineWidths[li], gaps = lineGaps[li], baseY = yCursor;",
      "      var lineOffset = li - (lines.length - 1) / 2.0;",
      "      if (li < lines.length - 1) yCursor += lineHeights[li + 1];",
      "      if (isAr) {",
      "        var xRight = (COMP_W + lw) * 0.5;",
      "        for (var m = 0; m < ln.length; m++) {",
      "          var wo = ln[m], px = xRight - wo.w;",
      "          var wordOffset = -(m - (ln.length - 1) / 2.0);",
      "          var tIn = Math.max(0, Math.min(COMP_DUR - 0.05, Number(wo.data.start) || 0));",
      "          var tOut = Math.max(tIn + 0.05, Math.min(COMP_DUR, Number(blk.end) || (tIn + 0.4)));",
      "          wo.layer.property('Transform').property('Position').setValue([px, baseY]);",
      "          wo.layer.inPoint = tIn; wo.layer.outPoint = tOut;",
      "          addBaseEffects(wo.layer, tIn, [px, baseY]);",
      "          bindMasterCtrl(wo.layer, wordOffset, lineOffset);",
      "          if (STYLE_MODE === 'vurgu' && wo.data.is_vurgu) addVurguEffects(wo.layer, tIn, { left:0, top:wo.rect.top, width:wo.rect.width, height:wo.rect.height }, wo.data.rays);",
      "          xRight = px - (m < gaps.length ? gaps[m] : 0); createdCount++;",
      "        }",
      "      } else {",
      "        var xLeft = (lines.length === 1) ? (COMP_W - lw) * 0.5 : blockLeft;",
      "        for (var m = 0; m < ln.length; m++) {",
      "          var wo = ln[m];",
      "          var wordOffset = (m - (ln.length - 1) / 2.0);",
      "          var tIn = Math.max(0, Math.min(COMP_DUR - 0.05, Number(wo.data.start) || 0));",
      "          var tOut = Math.max(tIn + 0.05, Math.min(COMP_DUR, Number(blk.end) || (tIn + 0.4)));",
      "          wo.layer.property('Transform').property('Position').setValue([xLeft, baseY]);",
      "          wo.layer.inPoint = tIn; wo.layer.outPoint = tOut;",
      "          addBaseEffects(wo.layer, tIn, [xLeft, baseY]);",
      "          bindMasterCtrl(wo.layer, wordOffset, lineOffset);",
      "          if (STYLE_MODE === 'vurgu' && wo.data.is_vurgu) addVurguEffects(wo.layer, tIn, { left:0, top:wo.rect.top, width:wo.rect.width, height:wo.rect.height }, wo.data.rays);",
      "          xLeft += wo.w + (m < gaps.length ? gaps[m] : 0); createdCount++;",
      "        }",
      "      }",
      "    }",
      "  }",
      "  ctrlLayer.moveToBeginning();",
      "  var savedAepPath = targetAep;",
      "  if (app.project.file !== null) {",
      "    app.project.save();",
      "    savedAepPath = app.project.file.fsName;",
      "  } else {",
      "    app.project.save(aepFile);",
      "    savedAepPath = aepFile.fsName;",
      "  }",
      "  app.endSuppressDialogs(false);",
      "  var outF = new File(" + JSON.stringify(opts.outPath) + ");",
      "  outF.open('w');",
      "  outF.write('{\"ok\":true,\"created\":' + createdCount + ',\"clamped\":' + clampedCount + ',\"aepPath\":' + JSON.stringify(savedAepPath) + '}');",
      "  outF.close();",
      "})();",
      ""
    ].join("\n");
  }

  function findAeAppName(fs, cp) {
    var vers = ["2027", "2026", "2025", "2024", "2023"];
    try {
      if (cp && cp.execFileSync) {
        var psOut = cp.execFileSync("ps", ["-axo", "comm"], { encoding: "utf8", timeout: 3000 });
        for (var i = 0; i < vers.length; i++) {
          if (psOut.indexOf("Adobe After Effects " + vers[i]) !== -1) return "Adobe After Effects " + vers[i];
        }
      }
    } catch (ePs) {}
    for (var j = 0; j < vers.length; j++) {
      var p = "/Applications/Adobe After Effects " + vers[j] + "/Adobe After Effects " + vers[j] + ".app";
      if (fs.existsSync(p)) return "Adobe After Effects " + vers[j];
    }
    return "Adobe After Effects 2027";
  }

  async function ensureFasterWhisperPython(fs, path, cp) {
    var os = require("os");
    var venvDir = path.join(os.homedir(), ".suflo-venv");
    var venvPy = process.platform === "win32"
      ? path.join(venvDir, "Scripts", "python.exe")
      : path.join(venvDir, "bin", "python3");
    var candidates = [venvPy, "/opt/homebrew/bin/python3", "/usr/local/bin/python3", "python3", "python"];
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (cand.indexOf(path.sep) !== -1 && !fs.existsSync(cand)) continue;
      try {
        cp.execFileSync(cand, ["-c", "import faster_whisper"], { timeout: 10000, stdio: "ignore" });
        return cand;
      } catch (eTest) {}
    }
    var uvBin = null;
    var uvCands = ["/opt/homebrew/bin/uv", "/usr/local/bin/uv", "uv"];
    for (var u = 0; u < uvCands.length; u++) {
      var uc = uvCands[u];
      if (uc.indexOf(path.sep) !== -1 && !fs.existsSync(uc)) continue;
      try {
        cp.execFileSync(uc, ["--version"], { timeout: 5000, stdio: "ignore" });
        uvBin = uc;
        break;
      } catch (eU) {}
    }
    setStatus("Faster-Whisper ilk kurulumu yapılıyor (~/.suflo-venv)...");
    if (uvBin) {
      await new Promise(function (resolve, reject) {
        cp.execFile(uvBin, ["venv", "--clear", "--python", "3.12", venvDir], { timeout: 120000 }, function (err, _out, stderr) {
          if (err) reject(new Error(stderr || err.message));
          else resolve();
        });
      });
      await new Promise(function (resolve, reject) {
        cp.execFile(uvBin, ["pip", "install", "--python", venvPy, "faster-whisper", "av<17"], { timeout: 600000 }, function (err, _out, stderr) {
          if (err) reject(new Error("faster-whisper kurulamadı: " + (stderr || err.message)));
          else resolve();
        });
      });
      return venvPy;
    }
    var basePy = null;
    var bases = ["python3.12", "python3.11", "python3.13", "/opt/homebrew/bin/python3.12", "/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3", "python3", "python"];
    for (var b = 0; b < bases.length; b++) {
      var bp = bases[b];
      if (bp.indexOf(path.sep) !== -1 && !fs.existsSync(bp)) continue;
      try {
        cp.execFileSync(bp, ["--version"], { timeout: 5000, stdio: "ignore" });
        basePy = bp;
        break;
      } catch (eB) {}
    }
    if (!basePy) throw new Error("Sistemde Python 3 (tercihen 3.12) veya uv bulunamadı.");
    await new Promise(function (resolve, reject) {
      cp.execFile(basePy, ["-m", "venv", "--clear", venvDir], { timeout: 120000 }, function (err, _out, stderr) {
        if (err) reject(new Error(stderr || err.message));
        else resolve();
      });
    });
    await new Promise(function (resolve, reject) {
      cp.execFile(venvPy, ["-m", "pip", "install", "--quiet", "--upgrade", "pip", "faster-whisper"], { timeout: 600000 }, function (err, _out, stderr) {
        if (err) reject(new Error("faster-whisper kurulamadı: " + (stderr || err.message)));
        else resolve();
      });
    });
    return venvPy;
  }

  async function runFasterWhisperAlign(fs, path, cp, wavPath, lang, offsetSec, existingCues) {
    var os = require("os");
    var pyBin = await ensureFasterWhisperPython(fs, path, cp);
    var pyScriptPath = path.join(os.tmpdir(), "suflo_fw_align_" + Date.now() + ".py");
    var outJsonPath = path.join(os.tmpdir(), "suflo_fw_out_" + Date.now() + ".json");
    var pyCode = [
      "import sys, json, wave",
      "import numpy as np",
      "from faster_whisper import WhisperModel",
      "wav_path, out_path, lang_arg = sys.argv[1], sys.argv[2], sys.argv[3]",
      "offset = float(sys.argv[4])",
      "def load_wav_16k(p):",
      "    try:",
      "        with wave.open(p, 'rb') as wf:",
      "            ch = wf.getnchannels()",
      "            sr = wf.getframerate()",
      "            sw = wf.getsampwidth()",
      "            raw = wf.readframes(wf.getnframes())",
      "        if sw == 2:",
      "            arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0",
      "        elif sw == 4:",
      "            arr = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0",
      "        else:",
      "            return p",
      "        if ch > 1:",
      "            arr = arr.reshape(-1, ch).mean(axis=1)",
      "        if sr != 16000:",
      "            n_out = int(round(len(arr) * 16000.0 / sr))",
      "            arr = np.interp(np.linspace(0, len(arr) - 1, n_out), np.arange(len(arr)), arr).astype(np.float32)",
      "        return arr",
      "    except Exception:",
      "        return p",
      "audio_in = load_wav_16k(wav_path)",
      "model = WhisperModel('small', device='cpu', compute_type='int8')",
      "kw = {'word_timestamps': True, 'vad_filter': True}",
      "if lang_arg and lang_arg != 'auto': kw['language'] = lang_arg",
      "segs, info = model.transcribe(audio_in, **kw)",
      "cues = []",
      "for s in segs:",
      "    words = []",
      "    if s.words:",
      "        for w in s.words:",
      "            wt = (w.word or '').strip()",
      "            if not wt: continue",
      "            words.append({'text': wt, 'start': round(max(0.0, w.start + offset), 3), 'end': round(max(0.05, w.end + offset), 3)})",
      "    if words:",
      "        cues.append({'start': words[0]['start'], 'end': words[-1]['end'], 'text': ' '.join([x['text'] for x in words]), 'words': words})",
      "with open(out_path, 'w', encoding='utf-8') as f:",
      "    json.dump({'language': getattr(info, 'language', lang_arg or 'en'), 'cues': cues}, f, ensure_ascii=False)"
    ].join("\n");
    fs.writeFileSync(pyScriptPath, pyCode, "utf8");
    var langArg = (lang && /^[a-z]{2}$/i.test(lang)) ? lang.toLowerCase() : "auto";
    setStatus("Faster-Whisper ses dalgasını analiz ediyor...");
    try {
      await new Promise(function (resolve, reject) {
        cp.execFile(pyBin, [pyScriptPath, wavPath, outJsonPath, langArg, String(offsetSec || 0)], { timeout: 600000, maxBuffer: 16 * 1024 * 1024 }, function (err, _out, stderr) {
          if (err) reject(new Error("Faster-Whisper hatası: " + (stderr || err.message)));
          else resolve();
        });
      });
      var parsed = JSON.parse(fs.readFileSync(outJsonPath, "utf8"));
      var fwCues = parsed.cues || [];
      if (existingCues && existingCues.length) {
        var emphSet = {};
        for (var i = 0; i < existingCues.length; i++) {
          var m = String(existingCues[i].text || "").match(/\*([^*]+)\*/g) || [];
          for (var j = 0; j < m.length; j++) {
            var parts = m[j].replace(/\*/g, "").trim().toLowerCase().split(/\s+/);
            for (var k = 0; k < parts.length; k++) {
              var cl = parts[k].replace(/[.,!?;:"'…—–]/g, "");
              if (cl) emphSet[cl] = true;
            }
          }
        }
        if (Object.keys(emphSet).length) {
          for (var ci = 0; ci < fwCues.length; ci++) {
            fwCues[ci].text = (fwCues[ci].words || []).map(function (w) {
              var cl = String(w.text || "").replace(/[.,!?;:"'…—–]/g, "").toLowerCase();
              return emphSet[cl] ? ("*" + w.text + "*") : w.text;
            }).join(" ");
          }
        }
      }
      return { cues: fwCues, dil: parsed.language || lang || "en" };
    } finally {
      try { if (fs.existsSync(pyScriptPath)) fs.unlinkSync(pyScriptPath); } catch (e1) {}
      try { if (fs.existsSync(outJsonPath)) fs.unlinkSync(outJsonPath); } catch (e2) {}
    }
  }

  async function runEditorialAe() {
    var btn = el("ed-ae-run");
    var useFw = !!(el("ed-ae-fw") && el("ed-ae-fw").checked);
    var hasSegs = !!(window.KCaptions && KCaptions.hasSegments && KCaptions.hasSegments());
    if (!useFw && !hasSegs) {
      toast("Önce Whisper ile transkript çıkarın, SRT içe aktarın veya Faster-Whisper seçeneğini işaretleyin.", "warn");
      return;
    }
    if (btn) btn.disabled = true;
    setStatus("Sekans bilgisi okunuyor...");
    try {
      var fs = require("fs");
      var path = require("path");
      var cp = require("child_process");

      var ctx = await K.call("KS_editorialAeContext", undefined, 15000);
      if (!ctx || !ctx.ok) throw new Error((ctx && ctx.error) || "Sekans bilgisi alınamadı.");

      var v = hasSegs ? KCaptions.aeVerisi(true) : { cues: [], dil: (KCaptions && KCaptions.language ? KCaptions.language() : "auto") };
      if (useFw) {
        setStatus("Sekans sesi dışa aktarılıyor (WAV)...");
        var eprs = (window.KCaptions && KCaptions.bundledEpr) ? KCaptions.bundledEpr() : [];
        var ex = await K.call("KS_exportAudio", { scope: "entire", epr: eprs, unmuteWanted: true }, 3600000);
        if (!ex || !ex.ok || !ex.wav) throw new Error((ex && ex.error) || "Sekans sesi dışa aktarılamadı.");
        try {
          var fwRes = await runFasterWhisperAlign(fs, path, cp, ex.wav, v.dil || "auto", ex.offset || 0, v.cues);
          if (fwRes && fwRes.cues && fwRes.cues.length) {
            v.cues = fwRes.cues;
            v.dil = fwRes.dil || v.dil;
          }
        } finally {
          try { if (ex.wav && fs.existsSync(ex.wav)) fs.unlinkSync(ex.wav); } catch (eWav) {}
        }
      }
      var styleMode = (el("ed-ae-style-mode") && el("ed-ae-style-mode").value) || "vurgu";
      var blocks = buildBlocksFromCues(v.cues || [], v.dil || "en", styleMode);
      if (!blocks.length) throw new Error("Altyazı bloğu oluşturulamadı.");

      var baseDir = ctx.projectDir || require("os").tmpdir();
      var safeSeq = String(ctx.seqName || "Seq").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "Seq";
      var compName = "Suflo_" + safeSeq + "_Editorial";
      var aepPath = path.join(baseDir, "Suflo_Editorial_Subtitles.aep");
      var cuesPath = path.join(baseDir, ".suflo_ed_cues_" + safeSeq + ".json");
      var jsxPath = path.join(baseDir, ".suflo_ed_build_" + safeSeq + ".jsx");
      var outPath = path.join(baseDir, ".suflo_ed_out_" + safeSeq + ".json");

      var fontKey = (el("ed-ae-font") && el("ed-ae-font").value) || "Inter";
      var fp = FONT_PAIRS[fontKey] || FONT_PAIRS.Inter;
      var colorHex = (el("ed-ae-color") && el("ed-ae-color").value) || "#FF821A";
      var sizeNorm = Number(el("ed-ae-size-norm") && el("ed-ae-size-norm").value) || 114;
      var sizeEmp = Number(el("ed-ae-size-emp") && el("ed-ae-size-emp").value) || 172;
      var yPct = Number(el("ed-ae-ypos") && el("ed-ae-ypos").value) || 66.7;
      var animMode = (el("ed-ae-anim") && el("ed-ae-anim").value) || "blur-fade";
      var safeZone = !(el("ed-ae-safezone")) || !!el("ed-ae-safezone").checked;

      fs.writeFileSync(cuesPath, JSON.stringify(blocks, null, 2), "utf8");
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);

      var lastEnd = blocks.length ? Number(blocks[blocks.length - 1].end || 0) : 0;
      var compDur = Math.min(10800, Math.max(5, Number(ctx.durationSeconds || 30) + 1.0, lastEnd + 1.0));
      var jsxCode = buildAeJsxScript({
        cuesPath: cuesPath,
        aepPath: aepPath,
        outPath: outPath,
        compName: compName,
        width: ctx.width || 2160,
        height: ctx.height || 3840,
        fps: ctx.fps || 30,
        duration: compDur,
        empRgb: hexToRgb01(colorHex),
        fontNorm: fp.norm,
        fontEmp: fp.emp,
        sizeNorm: sizeNorm,
        sizeEmp: sizeEmp,
        yPct: yPct,
        animMode: animMode,
        styleMode: styleMode,
        safeZone: safeZone
      });
      fs.writeFileSync(jsxPath, jsxCode, "utf8");

      var aeApp = findAeAppName(fs, cp);
      setStatus(aeApp + " içinde kompozisyon oluşturuluyor...");

      await new Promise(function (resolve, reject) {
        cp.execFile("osascript", ["-e", 'tell application "' + aeApp + '" to DoScriptFile POSIX file "' + jsxPath + '"'], { timeout: 120000 }, function (err, stdout, stderr) {
          if (err) reject(new Error(stderr || err.message));
          else resolve(stdout);
        });
      });

      if (!fs.existsSync(outPath)) throw new Error("After Effects çıktı dosyası üretmedi (AE açık mı?).");
      var aeRes = JSON.parse(fs.readFileSync(outPath, "utf8"));

      var impAepPath = (aeRes && aeRes.aepPath) ? aeRes.aepPath : aepPath;
      setStatus("Premiere sekansına Dynamic Link ile ekleniyor...");
      var imp = await K.call("KS_importAeAndPlace", { aepPath: impAepPath, compName: compName }, 30000);
      if (!imp || !imp.ok) throw new Error((imp && imp.error) || "Premiere içe aktarma başarısız.");

      var safeMsg = safeZone ? (" · Safe Zone OK" + (aeRes.clamped ? " (" + aeRes.clamped + " blok yukarı çekildi)" : "")) : "";
      var msg = compName + " (" + aeRes.created + " katman) → V" + imp.trackIndex + safeMsg;
      setStatus(msg);
      toast(msg, "good", 7000);
    } catch (e) {
      var errText = e && e.message ? e.message : String(e || "Bilinmeyen hata");
      setStatus("Hata: " + errText);
      toast(errText, "bad", 9000);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function normalizeHexInput(val) {
    var h = String(val || "").trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(h)) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return "#" + h.toUpperCase();
  }

  function init() {
    loadSystemFonts();
    var btn = el("ed-ae-run");
    if (btn) btn.addEventListener("click", runEditorialAe);
    var styleSel = el("ed-ae-style-mode");
    var empSizeInp = el("ed-ae-size-emp");
    if (styleSel && empSizeInp) {
      var syncStyleUi = function () {
        var isVurgu = styleSel.value === "vurgu";
        empSizeInp.disabled = !isVurgu;
        empSizeInp.style.opacity = isVurgu ? "1" : "0.45";
      };
      styleSel.addEventListener("change", syncStyleUi);
      syncStyleUi();
    }
    var colInp = el("ed-ae-color");
    var hexInp = el("ed-ae-color-hex");
    if (colInp && hexInp) {
      hexInp.value = String(colInp.value || "#FF821A").toUpperCase();
      colInp.addEventListener("input", function () {
        hexInp.value = String(colInp.value || "#FF821A").toUpperCase();
      });
      var applyHex = function () {
        var norm = normalizeHexInput(hexInp.value);
        if (norm) {
          colInp.value = norm;
          hexInp.value = norm;
        }
      };
      hexInp.addEventListener("input", applyHex);
      hexInp.addEventListener("change", applyHex);
      hexInp.addEventListener("paste", function () { setTimeout(applyHex, 0); });
    }
    Array.prototype.forEach.call(document.querySelectorAll(".ed-ae-swatch"), function (sw) {
      sw.addEventListener("click", function () {
        var c = sw.getAttribute("data-color");
        if (c && colInp) {
          colInp.value = c;
          if (hexInp) hexInp.value = c.toUpperCase();
        }
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
