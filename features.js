(function () {
  const root = document.documentElement;
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (_) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* yoksay */ } };
  const apply = {
    theme: (v) => { root.dataset.theme = v; },
    accent: (v) => root.style.setProperty('--accent-cyan', v),
    zoom: (v) => { root.style.setProperty('--ui-zoom', v); window.dispatchEvent(new Event('resize')); },
  };
  const box = document.createElement('div');
  box.innerHTML = '<div class="drawer-sub-title">Tema</div>';
  function row(label, key, def, el) {
    const l = document.createElement('label');
    l.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin:6px 0;font-size:12px';
    el.value = get('baturatc_' + key, def);
    el.addEventListener('input', () => { set('baturatc_' + key, el.value); apply[key](el.value); });
    l.append(label, el);
    box.append(l);
    apply[key](el.value);
  }
  function select(opts) {
    const s = document.createElement('select');
    opts.forEach(([v, t]) => s.add(new Option(t, v)));
    return s;
  }
  row('Görünüm', 'theme', 'night', select([['night', 'Gece'], ['day', 'Gündüz'], ['contrast', 'Yüksek kontrast']]));
  const color = document.createElement('input');
  color.type = 'color';
  row('Vurgu rengi', 'accent', '#6cb6ff', color);
  row('Arayüz boyutu', 'zoom', '1', select([['0.9', 'Küçük'], ['1', 'Orta'], ['1.15', 'Büyük']]));
  document.getElementById('settingsDrawer').append(box);

  // Buton köşesinde tuş ipucu (atanan tuş değişirse güncellenir)
  const hints = [['#btnPause', 'pause', 'Space'], ['[data-speed="1"]', 'speed1', 'Digit1'], ['#btnToggleAcList', 'acList', 'Tab']];
  function refresh() {
    let keys = {};
    try { keys = JSON.parse(get('baturatc_keys', '{}')) || {}; } catch (_) { /* yoksay */ }
    hints.forEach(([sel, action, def]) => {
      const b = document.querySelector(sel);
      if (!b) return;
      let h = b.querySelector('.key-hint');
      if (!h) { h = document.createElement('span'); h.className = 'key-hint'; b.append(h); }
      const t = String(keys[action] || def).replace(/^(Key|Digit)/, '').replace('Space', '␣');
      if (h.textContent !== t) h.textContent = t;
    });
  }
  refresh();
  setInterval(refresh, 1000);
})();
