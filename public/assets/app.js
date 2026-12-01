(function () {
  var dlg = document.getElementById('confirm'), txt = document.getElementById('confirm-text');
  document.querySelectorAll('form[data-confirm]').forEach(function (f) {
    f.addEventListener('submit', function (ev) {
      if (f.dataset.ok === '1') return;
      ev.preventDefault();
      txt.textContent = f.dataset.confirm;
      dlg.onclose = function () { if (dlg.returnValue === 'yes') { f.dataset.ok = '1'; f.requestSubmit(); } };
      dlg.showModal();
    });
  });
  var b = document.getElementById('burger'), s = document.getElementById('side');
  if (b && s) b.addEventListener('click', function () { s.classList.toggle('open'); });
  document.querySelectorAll('.toast').forEach(function (t) { setTimeout(function () { t.style.opacity = '0'; }, 5000); });
})();
