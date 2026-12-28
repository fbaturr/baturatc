/* BATURATC üyelik kapısı (Firebase Auth + Firestore) */
(function () {
  // Alan adı kilidi: site yalnızca kendi adresinde çalışsın
  if (!/(^|\.)fbaturr\.github\.io$/.test(location.hostname) && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    document.documentElement.innerHTML = '<p style="font:16px sans-serif;padding:40px;text-align:center">Bu sayfa yalnızca fbaturr.github.io üzerinden çalışır.</p>';
    throw new Error('domain lock');
  }
  const CFG = {
    apiKey: 'AIzaSyCFiQpwcsL_Ow-PIOK02QonxbyPSeWdKzI',
    authDomain: 'fbaturr-baturatc.firebaseapp.com',
    projectId: 'fbaturr-baturatc',
    appId: '1:643218092921:web:5f842b92559854176bb5a8'
  };
  const isHome = !/(radar|tower|strips|dual)(\.html)?$/.test(location.pathname);
  const css = document.createElement('style');
  css.textContent = `
  #authGate{position:fixed;inset:0;z-index:2147483647;display:flex;overflow:auto;padding:18px;background:radial-gradient(ellipse at 50% -10%,#FCF8F0,#F4EDE1 70%);font:14px/1.5 Inter,system-ui,sans-serif;color:#2F4144}
  #authGate form{margin:auto;width:100%;max-width:380px;background:#FBF8F2;border:1px solid #E6DDCE;border-radius:14px;padding:28px;box-shadow:0 18px 44px rgba(86,110,112,.13);display:flex;flex-direction:column;gap:10px}
  #authGate h1{font-size:24px;font-weight:600;letter-spacing:.34em;text-align:center;margin:0 0 8px}
  #authGate input:not([type=checkbox]){width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid #D8CCB8;border-radius:8px;background:#F6F0E6;color:#2F4144;font:inherit}
  #authGate button{padding:11px;border-radius:8px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;border:1px solid #8CCFCF;background:#D9EEEE;color:#1F6B6E}
  #authGate button.alt{border-color:#E2CB94;background:#F3E6C8;color:#7A5F26}
  #authGate label{display:flex;gap:8px;align-items:center;color:#566E70}
  #authGate p{margin:0;text-align:center;color:#2A7F80}
  #authGate [hidden]{display:none!important}
  #authOut{position:fixed;left:12px;bottom:12px;z-index:50;padding:7px 12px;border-radius:8px;border:1px solid #E5A9A0;background:#F8DDD8;color:#A8362B;font:600 12px Inter,system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;gap:6px}
  html:not(.baturAdmin) #srvBox{display:none!important}
  #authPanel input{padding:5px 8px;border:1px solid #D8CCB8;border-radius:6px;color:#c62828;font:inherit}
  #authList{position:fixed;left:140px;bottom:12px;z-index:50;padding:7px 12px;border-radius:8px;border:1px solid #8CCFCF;background:#D9EEEE;color:#1F6B6E;font:600 12px Inter,system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;gap:6px}
  #authPanel{position:fixed;inset:5%;z-index:60;overflow:auto;background:#FBF8F2;color:#2F4144;border:1px solid #D8CCB8;border-radius:14px;padding:18px;box-shadow:0 18px 44px rgba(86,110,112,.3)}
  #authPanel table{border-collapse:collapse;width:100%}
  #authPanel td{border-bottom:1px solid #E6DDCE;padding:6px 10px}
  #authPanel table tr>:nth-child(1),#authPanel table tr>:nth-child(2),#authPanel table tr>:nth-child(3),#authPanel table tr>:nth-child(5),#authPanel table tr>:nth-child(6),#authPanel table tr>:nth-child(7){-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
  #authPanel button{float:right}
  #authPanel button,.batur-btn{padding:7px 14px;border-radius:8px;border:1px solid #8CCFCF;background:#D9EEEE;color:#1F6B6E;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}
  #authPanel button:hover,.batur-btn:hover{background:#C7E6E6}
  #authPanel button.batur-danger,.batur-btn.batur-danger{border-color:#E5A9A0;background:#F8DDD8;color:#A8362B}
  #authPanel button.batur-x{border:0;background:none;color:#c62828;font-size:18px;padding:2px 8px}`;
  const gate = document.createElement('div');
  gate.id = 'authGate';
  gate.innerHTML = `<form>
    <h1>BATURATC</h1>
    <input name="ad" placeholder="İSİM" data-reg>
    <input name="soyad" placeholder="SOY İSİM" data-reg>
    <input name="email" type="email" placeholder="E-POSTA" autocomplete="email" required>
    <input name="pass" type="password" placeholder="ŞİFRE (en az 6 karakter)" required>
    <label data-log><input type="checkbox" name="hatirla" checked> Beni hatırla</label>
    <button type="submit" id="authGo" disabled></button>
    <button type="button" class="alt" id="authSwap"></button>
    <p id="authMsg">Bağlanılıyor…</p>
  </form>`;
  document.documentElement.append(css, gate);
  // Daha önce giriş yapmış tarayıcıda, oturum doğrulanırken giriş ekranı yanıp sönmesin
  if (localStorage.getItem('baturatc_uye')) gate.style.display = 'none';
  const lock = () => { localStorage.removeItem('baturatc_uye'); gate.style.display = ''; };
  // Şifre kutularının en sağına göster/gizle düğmesi
  function eye(inp) {
    const wrap = document.createElement('span');
    wrap.style.cssText = 'position:relative;display:flex;flex:1;min-width:0';
    inp.before(wrap);
    wrap.append(inp);
    inp.style.width = '100%';
    inp.style.paddingRight = '40px';
    const b = document.createElement('button');
    b.type = 'button'; b.title = 'Şifreyi göster'; b.textContent = '👁';
    b.style.cssText = 'position:absolute;right:4px;top:50%;transform:translateY(-50%);padding:4px 8px;border:0;background:transparent;cursor:pointer;opacity:.5;font-size:15px';
    let shown = false;
    b.onclick = () => {
      shown = !shown;
      if (inp.name === 'pass') inp.type = shown ? 'text' : 'password';
      else inp.style.webkitTextSecurity = shown ? 'none' : 'disc';
      b.style.opacity = shown ? '1' : '.5';
      b.title = shown ? 'Şifreyi gizle' : 'Şifreyi göster';
    };
    wrap.append(b);
  }
  eye(gate.querySelector('[name=pass]'));
  document.addEventListener('DOMContentLoaded', () => {
    ['inpHostPass', 'inpJoinPass'].forEach((id) => { const i = document.getElementById(id); if (i) eye(i); });
  });
  const f = gate.querySelector('form'), go = gate.querySelector('#authGo'), swap = gate.querySelector('#authSwap');
  const msg = (t) => { gate.querySelector('#authMsg').textContent = t; };
  let reg = false, busy = false;
  function mode(r) {
    reg = r;
    gate.querySelectorAll('[data-reg]').forEach((e) => { e.hidden = !r; e.required = r; });
    gate.querySelector('[data-log]').hidden = r;
    go.textContent = r ? 'Üye Ol' : 'Giriş Yap';
    swap.textContent = r ? 'Zaten üyeyim' : 'Kayıt Ol';
  }
  mode(false);
  swap.onclick = () => { mode(!reg); msg(''); };
  const ERR = {
    'auth/email-already-in-use': 'Bu e-posta zaten kayıtlı.',
    'auth/invalid-credential': 'E-posta veya şifre hatalı.',
    'auth/weak-password': 'Şifre en az 6 karakter olmalı.',
    'auth/invalid-email': 'Geçersiz e-posta.',
    'auth/too-many-requests': 'Çok fazla deneme, biraz bekle.'
  };
  const load = (n) => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = `https://www.gstatic.com/firebasejs/10.12.2/firebase-${n}-compat.js`;
    s.onload = ok; s.onerror = no;
    document.documentElement.append(s);
  });
  load('app').then(() => Promise.all([load('auth'), load('firestore')])).then(() => {
    firebase.initializeApp(CFG);
    const auth = firebase.auth(), db = firebase.firestore();
    auth.languageCode = 'tr';
    const nicks = {}, names = {}, unames = {};
    let me = null;
    function applyName() {
      if (!me) return;
      const n = (unames[me.uid] || (me.displayName || '').replace('|', ' ').trim() || me.email.split('@')[0]).slice(0, 20);
      localStorage.setItem('baturatc_lastName', n);
      sessionStorage.setItem('baturatc_name', n);
      const inp = document.getElementById('inpUserName');
      if (inp) inp.value = n;
    }
    window.baturNick = (n) => {
      const id = Object.keys(names).find((k) => names[k] === n && nicks[k]);
      return id ? nicks[id] : '';
    };
    let listening = false;
    function listen() {
      if (listening) return;
      listening = true;
      db.collection('names').onSnapshot((s) => s.forEach((d) => { names[d.id] = d.data().u; }), console.warn);
      db.collection('nicks').onSnapshot((s) => { s.forEach((d) => { nicks[d.id] = d.data().takma; unames[d.id] = d.data().ad; }); applyName(); }, console.warn);
    }
    const save = (u) => {
      const [ad, soyad] = (u.displayName || '|').split('|');
      return db.collection('users').doc(u.uid).set({ ad, soyad: soyad || '', email: u.email, onayli: u.emailVerified }, { merge: true }).catch(console.warn);
    };
    let timer, panelAsked = false;
    function presence(u) {
      const q = new URLSearchParams(location.search);
      const beat = () => db.collection('users').doc(u.uid).set({
        email: u.email,
        onayli: true,
        kullaniciAdi: localStorage.getItem('baturatc_lastName') || '',
        sayfa: location.pathname.split('/').pop().replace('.html', '') || 'index',
        oda: q.get('room') || '',
        sonGorulme: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true }).then(() => db.collection('names').doc(u.uid).set({ u: localStorage.getItem('baturatc_lastName') || '' })).catch(console.warn);
      clearInterval(timer); beat(); timer = setInterval(beat, 30000);
      if (isHome && !panelAsked) { panelAsked = true; adminPanel(); }
    }
    // Listeyi yalnızca Firestore kuralındaki yönetici okuyabilir; başkasında düğme hiç çıkmaz
    function adminPanel() {
      db.collection('users').get().then(() => {
        const b = document.createElement('button');
        b.id = 'authList';
        b.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="7" r="5.5"/><path d="M6.5 12.5C3 14.8 2 17.5 3 20.5 4 23 6 23.5 8 23.5h8c2 0 4-.5 5-3 1-3 0-5.7-3.5-8-3.5 3-7.5 3-11 0z"/></svg>Üyeler';
        b.onclick = async () => {
          const rows = (await db.collection('users').get()).docs.map((d) => Object.assign({ uid: d.id }, d.data()));
          (await db.collection('nicks').get()).forEach((d) => { nicks[d.id] = d.data().takma; unames[d.id] = d.data().ad; });
          const on = (r) => r.sonGorulme && Date.now() - r.sonGorulme.toMillis() < 150000;
          const seen = (r) => r.sonGorulme ? r.sonGorulme.toMillis() : 0;
          rows.sort((a, b) => seen(b) - seen(a));
          // Bugünse yalnızca saat, değilse tarih + saat
          const when = (r) => {
            if (!r.sonGorulme) return '—';
            const d = r.sonGorulme.toDate();
            const saat = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
            return d.toDateString() === new Date().toDateString() ? saat : `${d.toLocaleDateString('tr-TR')} ${saat}`;
          };
          const box = document.createElement('div');
          box.id = 'authPanel';
          // Kullanıcı adı / takma ad kutuları düzenlenebilir kalır ama kopyalanamaz
          ['copy', 'cut', 'dragstart'].forEach((ev) => box.addEventListener(ev, (e) => { if (e.target.tagName === 'INPUT') e.preventDefault(); }));
          const close = document.createElement('button');
          close.textContent = 'Kapat'; close.onclick = () => box.remove();
          const head = document.createElement('h2');
          head.textContent = `Üye: ${rows.length} · Aktif: ${rows.filter(on).length}`;
          const table = document.createElement('table');
          [['Durum', 'Saat', 'İsim', 'E-posta', 'Sayfa / oda'], ...rows.map((r) => [
            on(r) ? '🟢' : '⚪', when(r), `${r.ad || ''} ${r.soyad || ''}${r.onayli === true ? '' : ' · Onaylanmadı'}`, r.email || '',
            on(r) ? `${r.sayfa || ''} ${r.oda || ''}` : ''
          ])].forEach((cells) => {
            const tr = table.insertRow();
            cells.forEach((c) => { tr.insertCell().textContent = c; });
            const r = rows[tr.rowIndex - 1];
            if (!r) { ['Kullanıcı adı', 'Takma ad'].forEach((t) => { tr.insertCell().textContent = t; }); return; }
            const un = document.createElement('input');
            un.value = unames[r.uid] || r.kullaniciAdi || ''; un.maxLength = 20; un.style.color = '#2F4144';
            un.onchange = () => {
              unames[r.uid] = un.value.trim();
              db.collection('nicks').doc(r.uid).set({ ad: unames[r.uid] }, { merge: true }).then(applyName).catch(() => alert('Kaydedilemedi'));
            };
            tr.insertCell().append(un);
            const inp = document.createElement('input');
            inp.value = nicks[r.uid] || ''; inp.maxLength = 20;
            inp.onchange = () => {
              nicks[r.uid] = inp.value.trim();
              db.collection('nicks').doc(r.uid).set({ takma: nicks[r.uid] }, { merge: true }).catch(() => alert('Kaydedilemedi'));
            };
            tr.insertCell().append(inp);
            if (r.email === 'furkanbatur62@gmail.com') return;
            const del = document.createElement('button');
            del.textContent = '✖'; del.title = 'Üyeyi sil';
            del.className = 'batur-x';
            del.onclick = () => {
              const ask = document.createElement('div');
              ask.style.cssText = 'position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;background:rgba(47,65,68,.45)';
              const card = document.createElement('div');
              card.style.cssText = 'background:#FBF8F2;border:1px solid #D8CCB8;border-radius:14px;padding:22px;max-width:340px';
              const text = document.createElement('p');
              text.textContent = `${r.email} üyesi silinsin mi?`;
              const yes = document.createElement('button'), no = document.createElement('button');
              yes.textContent = 'Üyeyi sil'; no.textContent = 'Vazgeç';
              yes.className = 'batur-btn batur-danger'; no.className = 'batur-btn';
              no.style.marginLeft = '8px';
              no.onclick = () => ask.remove();
              yes.onclick = async () => {
                try {
                  await db.collection('removed').doc(r.uid).set({ email: r.email });
                  await db.collection('users').doc(r.uid).delete();
                  tr.remove();
                } catch (_) { alert('Silinemedi'); }
                ask.remove();
              };
              card.append(text, yes, no); ask.append(card); document.body.append(ask);
            };
            tr.insertCell().append(del);
          });
          // Onaylanmamışlar altta, oka basınca açılır
          const extra = document.createElement('details');
          const title = document.createElement('summary');
          title.style.cssText = 'cursor:pointer;margin-top:16px;font-weight:700';
          const other = document.createElement('table');
          const trs = Array.from(table.rows);
          rows.forEach((r, i) => { if (r.onayli !== true) other.tBodies[0] ? other.tBodies[0].append(trs[i + 1]) : other.appendChild(document.createElement('tbody')).append(trs[i + 1]); });
          title.textContent = `Onaylanmamış üyelikler (${other.rows.length})`;
          extra.append(title, other);
          box.append(close, head, table, extra);
          document.body.append(box);
        };
        document.body.append(b);
      }).catch(() => {});
    }
    // İptal edilen üyelik: hesap silinir, tekrar kayıt olmak gerekir
    const drop = (u) => u.delete().catch(() => {}).then(() => auth.signOut());
    let watching = false;
    auth.onAuthStateChanged((u) => {
      if (busy) return;
      if (u && !watching) {
        watching = true;
        db.collection('removed').doc(u.uid).onSnapshot((s) => {
          if (s.exists && !busy) { busy = true; drop(u).then(() => location.replace('./index.html')); }
        }, console.warn);
      }
      if (u && u.emailVerified) {
        localStorage.setItem('baturatc_uye', '1');
        gate.remove();
        document.documentElement.classList.toggle('baturAdmin', u.email === 'furkanbatur62@gmail.com');
        listen();
        me = u; applyName();
        presence(u);
        // Kurucu kodu kaynak kodda durmaz: yalnızca kurucunun okuyabildiği kendi kaydından gelir
        if (u.email === 'furkanbatur62@gmail.com') {
          db.collection('users').doc(u.uid).get().then((d) => {
            const kod = d.data() && d.data().kod;
            if (!kod) return;
            localStorage.setItem('baturatc_adminCode', String(kod));
            window.dispatchEvent(new Event('batur-kurucu'));
          }).catch(console.warn);
        }
        if (isHome && !document.getElementById('authOut')) {
          const b = document.createElement('button');
          b.id = 'authOut';
          b.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 3v8M7 6.5a8 8 0 1 0 10 0"/></svg>Çıkış Yap';
          b.onclick = () => auth.signOut().then(() => location.reload());
          document.body.append(b);
        }
      } else if (!isHome) {
        localStorage.removeItem('baturatc_uye');
        location.replace('./index.html');
      } else { lock(); go.disabled = false; msg(''); }
    });
    f.onsubmit = async (e) => {
      e.preventDefault();
      busy = true; go.disabled = true; msg('Bekle…');
      const email = f.email.value.trim(), pass = f.pass.value;
      try {
        await auth.setPersistence(!reg && !f.hatirla.checked ? 'session' : 'local');
        if (reg) {
          const { user } = await auth.createUserWithEmailAndPassword(email, pass);
          await user.updateProfile({ displayName: f.ad.value.trim() + '|' + f.soyad.value.trim() });
          await save(user);
          // Mailde "ad|soyad" görünmesin
          await user.updateProfile({ displayName: (f.ad.value.trim() + ' ' + f.soyad.value.trim()).trim() });
          await user.sendEmailVerification();
          await auth.signOut();
          mode(false);
          msg('Onay linki ' + email + ' adresine gönderildi. Onayladıktan sonra giriş yap (spam klasörüne de bak).');
        } else {
          const { user } = await auth.signInWithEmailAndPassword(email, pass);
          if ((await db.collection('removed').doc(user.uid).get()).exists) {
            await drop(user);
            msg('Üyeliğin iptal edildi. Tekrar kayıt ol.');
          } else if (user.emailVerified) { await save(user); location.reload(); return; 
          } else {
            await user.sendEmailVerification().catch(() => {});
            await auth.signOut();
            msg('E-posta onaylanmamış. Gelen kutundaki linke bas (spam dahil).');
          }
        }
      } catch (err) {
        msg(ERR[err.code] || 'Hata: ' + (err.code || err.message));
      }
      busy = false; go.disabled = false;
    };
  }).catch(() => { lock(); msg('Bağlantı kurulamadı, sayfayı yenile.'); });
})();
