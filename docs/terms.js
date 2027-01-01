// 이용약관 창(본문은 index.html 의 <dialog id="terms">). [data-terms] 단추를 누르면 열립니다.
(function () {
  'use strict';
  // 창을 열면 브라우저가 첫 단추(닫기 ×)에 초점을 두어 사파리에서 파란 테두리가 보입니다. 모든 창에서 초점을 창 자체로 옮깁니다
  var P = window.HTMLDialogElement && HTMLDialogElement.prototype, show = P && P.showModal;
  if (show) P.showModal = function () {
    show.call(this); var a = document.activeElement;
    if (a && a !== this && this.contains(a) && a.getAttribute('aria-label') === '닫기') { this.tabIndex = -1; this.focus({ preventScroll: true }); }
  };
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
