/* BATURATC PWA yardımcısı: service worker kaydı ve "Uygulama olarak yükle" düğmesi. */
(function () {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }

  var isStandalone = window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;


  var box = document.getElementById('installBox');
  if (!box || isStandalone) return;
  var btn = document.getElementById('btnInstallApp');
  var hint = document.getElementById('installHint');
  var deferred = null;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    box.hidden = false;
    btn.hidden = false;
    hint.hidden = true;
  });
  btn.addEventListener('click', function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; box.hidden = true; });
  });
  window.addEventListener('appinstalled', function () { box.hidden = true; });

  // iOS Safari: yükleme düğmesi yok, elle "Ana Ekrana Ekle" gerekir
  var ua = navigator.userAgent || '';
  var isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) {
    box.hidden = false;
    btn.hidden = true;
    hint.hidden = false;
  }
})();

/* Yazı kutularında eski girişleri önerme / otomatik doldurma */
document.addEventListener('focusin', function (e) {
  var el = e.target;
  if (!el || el.tagName !== 'INPUT') return;
  el.setAttribute('autocomplete', 'off');
  el.setAttribute('autocorrect', 'off');
  el.setAttribute('spellcheck', 'false');
});
