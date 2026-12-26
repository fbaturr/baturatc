/* BATURATC üyelik kapısı (Firebase Auth + Firestore) */
(function () {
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
  #authOut{position:fixed;left:12px;bottom:12px;z-index:50;padding:7px 12px;border-radius:8px;border:1px solid #E2CB94;background:#F3E6C8;color:#7A5F26;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}`;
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
    const save = (u) => {
      const [ad, soyad] = (u.displayName || '|').split('|');
      return db.collection('users').doc(u.uid).set({ ad, soyad: soyad || '', email: u.email }, { merge: true }).catch(console.warn);
    };
    auth.onAuthStateChanged((u) => {
      if (busy) return;
      if (u && u.emailVerified) {
        gate.remove();
        if (isHome && !document.getElementById('authOut')) {
          const b = document.createElement('button');
          b.id = 'authOut'; b.textContent = 'Çıkış Yap';
          b.onclick = () => auth.signOut().then(() => location.reload());
          document.body.append(b);
        }
      } else if (!isHome) {
        location.replace('./index.html');
      } else { go.disabled = false; msg(''); }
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
          await user.sendEmailVerification();
          await auth.signOut();
          mode(false);
          msg('Onay linki gönderildi. Onayladıktan sonra giriş yap (spam klasörüne de bak).');
        } else {
          const { user } = await auth.signInWithEmailAndPassword(email, pass);
          if (user.emailVerified) { await save(user); location.reload(); return; }
          await user.sendEmailVerification().catch(() => {});
          await auth.signOut();
          msg('E-posta onaylanmamış. Gelen kutundaki linke bas (spam dahil).');
        }
      } catch (err) {
        msg(ERR[err.code] || 'Hata: ' + (err.code || err.message));
      }
      busy = false; go.disabled = false;
    };
  }).catch(() => msg('Bağlantı kurulamadı, sayfayı yenile.'));
})();
