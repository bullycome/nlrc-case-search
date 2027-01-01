// 스캔한 PDF와 사진에서 글자를 읽습니다. 이 브라우저 안에서만 돌고, 파일이나 읽은 글을 다른 곳으로 보내지 않습니다.
// window.NLRC_OCR(Uint8Array, 확장자, 쪽별 글(이미 있는 글), { step(끝난 쪽, 전체), on() → false 면 멈춤 }) → 쪽별 글
// 인식은 vendor/tesseract(tesseract.js, Apache-2.0, 한국어 자료 best_int), PDF 를 그림으로 바꾸는 일은 pdfjs/ 가 합니다. 글자가 이미 있는 쪽은 다시 읽지 않습니다.
(function () {
  'use strict';
  var BASE = new URL('.', document.currentScript.src).href, DPI = 220, SIDE = 3600;
  function few(t) { return (String(t || '').match(/[가-힣A-Za-z]/g) || []).length < 20; }
  function clean(t) { return t.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim(); }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; }

  async function pictures(u, ext) {                       // → { n: 쪽수, get(쪽 번호 0부터) → canvas, end() }
    if (ext !== 'pdf') {
      var im = await createImageBitmap(new Blob([u])), k = Math.min(1, SIDE / Math.max(im.width, im.height)), c = canvas(im.width * k, im.height * k), g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      return { n: 1, get: async function () { return c; }, end: function () { } };
    }
    var L = await import(BASE + 'pdfjs/pdf.min.mjs');
    L.GlobalWorkerOptions.workerSrc = BASE + 'pdfjs/pdf.worker.min.mjs';
    var task = L.getDocument({ data: u.slice(), wasmUrl: BASE + 'pdfjs/', cMapUrl: BASE + 'vendor/pdfjs/cmaps/', cMapPacked: true, isEvalSupported: false, verbosity: 0 }), d;
    task.onPassword = function () { task.destroy(); };
    d = await task.promise;
    return {
      n: Math.min(d.numPages, 2000), end: function () { task.destroy(); },
      get: async function (i, after) {                                // after: 그린 쪽에 더 그릴 것(opinion-copy.js 가 회사명을 가림)
        var p = await d.getPage(i + 1), v = p.getViewport({ scale: 1 }), s = Math.min(DPI / 72, SIDE / Math.max(v.width, v.height)), c;
        v = p.getViewport({ scale: s }); c = canvas(v.width, v.height);
        await p.render({ canvas: c, viewport: v, background: '#fff', intent: 'print' }).promise;      // print: 다른 탭을 보고 있어도 멈추지 않습니다
        if (after) await after(p, v, c);
        p.cleanup(); return c;
      }
    };
  }

  window.NLRC_PICTURES = pictures;      // 스캔본에 받은 사람을 찍을 때도 씁니다(opinion-pdf.js)
  window.NLRC_OCR = async function (u, ext, have, on) {
    var src = await pictures(u, ext), out = [], todo = [], W = [], done = 0, i;
    try {
      for (i = 0; i < src.n; i++) { out.push(have[i] || ''); if (few(out[i])) todo.push(i); }
      var T = (await import(BASE + 'vendor/tesseract/tesseract.esm.min.js')).default, all = todo.length, V = BASE + 'vendor/tesseract/';
      on.step(0, all);
      await Promise.all(Array.from({ length: Math.max(1, Math.min(4, all, Math.floor((navigator.hardwareConcurrency || 2) / 2))) }, async function () {
        var w = await T.createWorker('kor', 1, { workerPath: V + 'worker.min.js', corePath: V + 'core', langPath: V.slice(0, -1), workerBlobURL: false, cacheMethod: 'none', gzip: true }); W.push(w);
        while (todo.length) {
          if (!on.on()) throw new Error('멈췄습니다.');
          var k = todo.shift(), c = await src.get(k), r = await w.recognize(c);
          c.width = c.height = 0; out[k] = clean(r.data.text) || out[k]; on.step(++done, all);
        }
      }));
    } finally { src.end(); W.forEach(function (w) { w.terminate(); }); }
    return out.every(few) && few(out.join('')) ? [] : out;
  };
  window.NLRC_OCR.few = few;
})();
