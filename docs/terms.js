// 이용약관 창(본문은 index.html 의 <dialog id="terms">). [data-terms] 단추를 누르면 열립니다.
(function () {
  'use strict';
  var d = document.getElementById('terms');
  if (!d) return;
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('[data-terms]')) {
      if (d.showModal) { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
      d.querySelector('.tm-c').scrollTop = 0;
    } else if (e.target === d || e.target.closest('#terms .tm-x')) {
      if (d.close) d.close(); else d.removeAttribute('open');
    }
  });
})();
