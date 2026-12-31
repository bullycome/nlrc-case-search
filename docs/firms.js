// 회사명으로 업종과 상시근로자수를 찾습니다. 근로복지공단 자료에 없는 회사만 국민연금공단 자료로 찾습니다(자료 이름, 주소, 기준일은 docs/firms/index.json)
// tools/firms/build.py 가 만든 docs/firms/ 의 조각 하나만 받아 이 브라우저 안에서 찾습니다. 회사명은 어디에도 보내지 않습니다(주소에는 조각 번호만 남음).
(function () {
  'use strict';
  var N = 4096, IDX = null;
  var CORP = /주식\s*회사|유한\s*(?:책임\s*)?회사|합자\s*회사|합명\s*회사|재단\s*법인|사단\s*법인|[(（]\s*(?:주|유|합|재|사)\s*[)）]|㈜/g;
  function key(s) { return String(s).normalize('NFC').replace(CORP, '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); }      // build.py 의 key() 와 같게
  function shard(k) { var h = 2166136261; new TextEncoder().encode(k).forEach(function (b) { h = Math.imul(h ^ b, 16777619) >>> 0; }); return h % N; }
  function index() { return IDX || (IDX = fetch('firms/index.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { IDX = null; throw new Error('회사 자료를 받지 못했습니다.'); })); }
  function rows(s, k) {
    return fetch('firms/' + s.dir + '/' + ('00' + shard(k).toString(16)).slice(-3) + '.gz?d=' + s.day).then(function (r) { if (!r.ok) throw new Error('회사 자료를 받지 못했습니다.'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text(); }).then(function (t) {
      return t.split('\n').map(function (l) { return l.split('\t'); }).filter(function (c) { return c[0] === k; }).map(function (c) { return { name: c[1], addr: c[2], n: +c[3], biz: c[4] || '', src: { name: s.name, url: s.url, day: s.day, tag: s.tag[+c[5]], what: s.what[+c[5]] } }; }).sort(function (a, b) { return b.n - a.n; });
    });
  }
  // → { rows: [{ name, addr, n, biz, src: { name, tag, url, day, what } }] } 인원이 많은 순
  function find(name) {
    var k = key(name); if (!k) return Promise.resolve({ rows: [] });
    return index().then(function (x) {
      return rows(x.src[0], k).then(function (a) { return a.length ? a : rows(x.src[1], k); }).then(function (a) { return { rows: a }; });
    });
  }
  window.NLRC_FIRMS = { find: find };
})();
