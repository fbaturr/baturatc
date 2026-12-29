/* tower.html sayfasının betiği. engine.js'den SONRA yüklenir. */
/**
 * ATC Control Tower 3D POV & Front ATIS Display (v4)
 * Features:
 *  - Proportional, high-visibility 3D models for:
 *      GLF4 (Gulfstream IV), GLF5 (Gulfstream V),
 *      BE20 (Beechcraft King Air 200), BE40 (Beechcraft 400),
 *      DH8D (Bombardier Dash 8), C172 (Cessna 172),
 *      B738, A320, A333 (Commercial Jets)
 *  - 6 Ground Vehicle & Person 3D models, Rain/Snow, Reflective Water Puddles, Crash Smoke/Fire
 *  - Unobstructed Taxiway Alpha sightline + 10x Binoculars + 42 km Draw Distance
 */
(function () {
  const AIRPORT = window.AIRPORT_DATA;
  const SIM = window.SIM_ENGINE;
  const canvas = document.getElementById('tower3dCanvas');
  const IS_TOUCH = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance' });
  const wxCanvas = document.getElementById('weatherFxCanvas');
  const wxCtx = wxCanvas.getContext('2d');
  const labelsLayer = document.getElementById('acLabelsLayer');

  if (!gl) {
    alert('Tarayıcınızda WebGL desteği bulunamadı.');
    return;
  }

  // Dürbün: 1x–14x = 62°/x, 1x altı geniş açı (0.2x = 110°)
  const fovOfZoom = (z) => (z >= 1 ? 62 / z : 62 + ((1 - z) / 0.8) * 48);
  const zoomOfFov = (f) => (f <= 62 ? 62 / f : 1 - ((f - 62) / 48) * 0.8);

  const cam = {
    mode: 'tower', // 'tower' | 'birdseye'
    x: AIRPORT.TOWER.x,
    y: AIRPORT.TOWER.cabElevationM,
    z: AIRPORT.TOWER.y,
    targetX: AIRPORT.TOWER.x,
    targetY: AIRPORT.TOWER.cabElevationM,
    targetZ: AIRPORT.TOWER.y,
    towerElevM: AIRPORT.TOWER.cabElevationM,
    liftM: 0,
    liftTarget: 0,
    birdsEyeElevM: 1280,
    birdsEyeX: 0,
    birdsEyeZ: 280,
    yaw: 0,
    pitch: -0.18,
    fovDeg: 110,
    baseFov: 62
  };

  let showCallsignTags = false;
  const keysDown = new Set();

  let atis = {
    infoCode: 'A',
    windDir: 30,
    windSpeed: 12,
    windVariable: false,
    windVarSpan: 15,
    windGustOn: false,
    windGustSpeed: 22,
    liveWindDir: 30,
    liveWindSpeed: 12,
    temp: 19,
    dewPoint: 8,
    qnh: 1016,
    visibility: 9999
  };
  let displayWindDir = 30;
  let displayWindKt = 12;
  let weather = { precip: 'NONE', wetGround: false, reflectionsOn: true };
  let puddles = [];
  let constructionZones = [];
  let towerPermissions = { allowPovHeight: false, allowBirdsEye: false };
  let zTimeStr = '--:--';
  let seenTowerCrashId = 0;
  let crashBannerTimer = null;
  const acRenderMap = new Map();

  const urlRoom = new URLSearchParams(location.search).get('room');
  if (urlRoom) {
    const pill = document.getElementById('twrRoomPill');
    pill.textContent = `ODA: ${urlRoom.toUpperCase()}`;
    pill.classList.remove('hidden');
    const stLnk = document.getElementById('linkTowerStrips');
    if (stLnk) stLnk.href = `./strips.html?room=${encodeURIComponent(urlRoom)}`;
  }

  // ============================================================================
  // ATIS DISPLAY & 360° WIND ROSE RENDERER
  // ============================================================================

  function renderTowerAtis(zTimeObj) {
    const liveDirInt = Math.round(displayWindDir || atis.windDir || 360) || 360;
    const wdStr = atis.windVariable
      ? `VRB ${String(liveDirInt).padStart(3, '0')}°`
      : `${String(liveDirInt).padStart(3, '0')}°`;
    const gustBadge = atis.windGustOn ? ` G${atis.windGustSpeed || (atis.windSpeed + 10)}` : '';
    document.getElementById('atisWindDegText').textContent = `${wdStr}${gustBadge}`;
    document.getElementById('atisInfoBadge').textContent = `INFO ${atis.infoCode || 'A'}`;
    document.getElementById('valTemp').textContent = String(atis.temp).padStart(2, '0');
    document.getElementById('valDew').textContent = String(atis.dewPoint).padStart(2, '0');
    document.getElementById('valQnh').textContent = String(atis.qnh);
    document.getElementById('valVis').textContent = String(atis.visibility);
    if (zTimeObj && zTimeObj.hhmm) {
      zTimeStr = zTimeObj.hhmm;
    }
    document.getElementById('valZulu').textContent = zTimeStr;
    drawTowerWindCircle(displayWindDir, displayWindKt);
  }

  let lastWindKey = '';
  function drawTowerWindCircle(windDeg, windKt) {
    const wKey = `${Math.round(windDeg * 2)}|${Math.round(windKt)}|${atis.windGustOn ? atis.windGustSpeed : 0}|${atis.temp}|${atis.dewPoint}|${atis.qnh}`;
    if (wKey === lastWindKey) return;
    lastWindKey = wKey;
    document.getElementById('awosT').textContent = Number(atis.temp).toFixed(1);
    document.getElementById('awosTd').textContent = Number(atis.dewPoint).toFixed(1);
    document.getElementById('awosQnh').textContent = Number(atis.qnh).toFixed(2);
    const rad = (d) => ((d - 90) * Math.PI) / 180;
    const at = (d, r) => [75 + Math.cos(rad(d)) * r, 75 + Math.sin(rad(d)) * r];
    ['roseL', 'roseR'].forEach((id) => {
      const g = document.getElementById(id).getContext('2d');
      g.setTransform(2, 0, 0, 2, 0, 0);
      g.clearRect(0, 0, 150, 150);
      g.beginPath(); g.arc(75, 75, 52, 0, Math.PI * 2); g.fillStyle = '#d7dbdf'; g.fill();
      g.fillStyle = '#111827'; g.font = 'bold 10px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let d = 30; d <= 360; d += 30) g.fillText(String(d).padStart(3, '0'), ...at(d, 63));
      // Her 30 derecede küçük siyah çentik
      g.strokeStyle = '#000'; g.lineWidth = 2;
      for (let d = 30; d <= 360; d += 30) { g.beginPath(); g.moveTo(...at(d, 47)); g.lineTo(...at(d, 52)); g.stroke(); }
      g.beginPath(); g.moveTo(...at(213, 42)); g.lineTo(...at(33, 42)); g.strokeStyle = '#111827'; g.lineWidth = 4; g.stroke();
      // Rüzgar oku: tam derecenin üstünde ince gösterge
      g.beginPath(); g.moveTo(75, 75); g.lineTo(...at(windDeg, 46)); g.strokeStyle = '#16a34a'; g.lineWidth = 2; g.stroke();
      g.beginPath(); g.moveTo(...at(windDeg, 52)); g.lineTo(...at(windDeg - 5, 42)); g.lineTo(...at(windDeg + 5, 42)); g.closePath(); g.fillStyle = '#16a34a'; g.fill();
      const gust = atis.windGustOn ? ` G${atis.windGustSpeed}` : '';
      g.fillStyle = '#fff'; g.fillRect(50, 66, 50, 18);
      g.fillStyle = '#111827'; g.fillText(`${Math.round(windKt)}${gust} kt`, 75, 75);
    });
  }

  function computeLocalFallbackZulu() {
    const now = new Date();
    const zh = String((now.getHours() + 24 - 3) % 24).padStart(2, '0');
    const zm = String(now.getMinutes()).padStart(2, '0');
    return `${zh}:${zm}`;
  }
  zTimeStr = computeLocalFallbackZulu();
  renderTowerAtis({ hhmm: zTimeStr });

  // ============================================================================
  // UNIFIED NETWORK CONNECTION
  // ============================================================================
  const twrWsDot = document.getElementById('twrWsDot');
  const btnTowerWet = document.getElementById('btnTowerWet');
  const btnTowerRefl = document.getElementById('btnTowerRefl');

  function syncTowerSurfaceButtons() {
    const isWet = !!(weather && weather.wetGround);
    const reflOn = weather && typeof weather.reflectionsOn === 'boolean' ? weather.reflectionsOn : true;
    if (btnTowerWet) {
      btnTowerWet.classList.toggle('active', isWet);
      btnTowerWet.textContent = isWet ? '💧 Zemin: Islak' : '☀ Zemin: Kuru';
    }
    if (btnTowerRefl) {
      btnTowerRefl.classList.toggle('active', reflOn);
      btnTowerRefl.textContent = reflOn ? '✨ Yansıma: Açık' : '🚫 Yansıma: Kapalı';
    }
  }

  const towerNet = window.ATC_NET.createATCNetwork('tower', {
    onStatus(st) {
      twrWsDot.classList.toggle('connected', !!st.connected);
    },
    onMessage(msg) {
      if (msg.type !== 'STATE_UPDATE') return;
      atis = msg.atis;
      if (msg.weather) {
        weather = {
          precip: msg.weather.precip || 'NONE',
          wetGround: !!msg.weather.wetGround,
          reflectionsOn: typeof msg.weather.reflectionsOn === 'boolean' ? msg.weather.reflectionsOn : true
        };
        syncTowerSurfaceButtons();
      }
      if (Array.isArray(msg.puddles)) puddles = msg.puddles;
      if (Array.isArray(msg.constructionZones)) constructionZones = msg.constructionZones;
      if (msg.towerPermissions) applyTowerPermissions(msg.towerPermissions);
      if (msg.lastCrashEvent && msg.lastCrashEvent.id > seenTowerCrashId) {
        seenTowerCrashId = msg.lastCrashEvent.id;
        const banner = document.getElementById('towerCrashBanner');
        if (banner) {
          const cs = msg.lastCrashEvent.callsigns || [];
          banner.textContent = `💥 KAZA-KIRIM ALARMI: ${cs[0] || '?'} ↔ ${cs[1] || '?'} ÇARPIŞTI!`;
          banner.classList.remove('hidden');
          clearTimeout(crashBannerTimer);
          crashBannerTimer = setTimeout(() => banner.classList.add('hidden'), 6500);
        }
      }
      const rplBanner = document.getElementById('towerReplayBanner');
      if (rplBanner) {
        if (msg.replay && msg.replay.active) {
          const fmt = (sec) => {
            const s = Math.max(0, Math.floor(sec || 0));
            return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
          };
          rplBanner.textContent = `🎬 REPLAY ${msg.replay.playing ? '▶' : '⏸'} • ${fmt(msg.replay.currentTimeSec)} / ${fmt(msg.replay.totalDurationSec)} (${msg.replay.replaySpeed || 1}x)`;
          rplBanner.classList.remove('hidden');
        } else {
          rplBanner.classList.add('hidden');
        }
      }
      renderTowerAtis(msg.zTime);

      const seen = new Set();
      for (const ac of msg.aircraft) {
        seen.add(ac.id);
        const cur = acRenderMap.get(ac.id);
        if (!cur) {
          acRenderMap.set(ac.id, {
            ...ac,
            rx: ac.x,
            ry: ac.y,
            rz: ac.z,
            rHeading: ac.headingRad,
            rPitch: ac.pitchDeg || 0,
            rBank: ac.bankDeg || 0
          });
        } else {
          const jumpDist = Math.hypot(ac.x - cur.rx, ac.y - cur.ry, ac.z - cur.rz);
          Object.assign(cur, ac);
          if (jumpDist > 160) {
            cur.rx = ac.x;
            cur.ry = ac.y;
            cur.rz = ac.z;
            cur.rHeading = ac.headingRad;
            cur.rPitch = ac.pitchDeg || 0;
            cur.rBank = ac.bankDeg || 0;
          }
        }
      }
      for (const id of acRenderMap.keys()) {
        if (!seen.has(id)) {
          const stale = acRenderMap.get(id);
          if (stale && stale._domEl) stale._domEl.remove();
          if (stale && stale._beacon) stale._beacon.remove();
          acRenderMap.delete(id);
        }
      }
    }
  });

  // ============================================================================
  // CAMERA CONTROLS (360° Free Look + 10x Binocular Zoom)
  // ============================================================================
  let dragging = false;
  let lastMx = 0;
  let lastMy = 0;

  // Minecraft tarzı bakış: kule modunda tıklayınca imleç kilitlenir, fare nereye giderse ekran oraya döner (Esc ile çıkış)
  const lookLocked = () => document.pointerLockElement === canvas;
  const crosshair = document.createElement('div');
  crosshair.id = 'towerCrosshair';
  crosshair.style.cssText = 'position:fixed;left:50%;top:50%;width:11px;height:11px;transform:translate(-50%,-50%);pointer-events:none;z-index:5;display:none;'
    + 'background:linear-gradient(#fff,#fff) center/1px 100% no-repeat,linear-gradient(#fff,#fff) center/100% 1px no-repeat;'
    + 'filter:drop-shadow(0 0 1px #000);opacity:.9;';
  document.body.appendChild(crosshair);
  document.addEventListener('pointerlockchange', () => {
    crosshair.style.display = lookLocked() ? 'block' : 'none';
    dragging = false;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0 && cam.mode !== 'birdseye' && !lookLocked() && canvas.requestPointerLock) {
      canvas.requestPointerLock();
      return;
    }
    if (e.button === 0 || e.button === 2) {
      dragging = true;
      lastMx = e.clientX;
      lastMy = e.clientY;
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Herkesin kayıtlı kule ayarları bir kez sıfırlanır
  try {
    if (!localStorage.getItem('baturatc_towerReset2')) {
      ['Sens', 'Quality', 'ClockSize', 'AtisSize'].forEach((k) => localStorage.removeItem('baturatc_tower' + k));
      localStorage.setItem('baturatc_towerReset2', '1');
    }
  } catch (_) { /* yoksay */ }

  // Fare bakış hassasiyeti (%), sol üstteki Ayarlar'dan değiştirilir
  let lookSens = 25;
  try { lookSens = Number(localStorage.getItem('baturatc_towerSens')) || lookSens; } catch (_) { /* yoksay */ }
  (function initTowerSettings() {
    const btn = document.getElementById('btnTowerSettings');
    const panel = document.getElementById('towerSettings');
    const inp = document.getElementById('inpLookSens');
    const lbl = document.getElementById('lblLookSens');
    if (!btn || !panel || !inp || !lbl) return;
    inp.value = lookSens;
    lbl.textContent = lookSens + '%';
    btn.addEventListener('click', () => panel.classList.toggle('hidden'));
    document.getElementById('btnCloseTowerSettings').addEventListener('click', () => panel.classList.add('hidden'));
    inp.addEventListener('input', () => {
      lookSens = Number(inp.value);
      lbl.textContent = lookSens + '%';
      try { localStorage.setItem('baturatc_towerSens', String(lookSens)); } catch (_) { /* yoksay */ }
    });
  })();

  // Görüntü kalitesi (%), sol üstteki Ayarlar'dan değiştirilir (düşük = daha akıcı)
  let qualityPct = 100;
  try { qualityPct = Number(localStorage.getItem('baturatc_towerQuality')) || qualityPct; } catch (_) { /* yoksay */ }
  (function initQuality() {
    const inp = document.getElementById('inpQuality');
    const lbl = document.getElementById('lblQuality');
    if (!inp || !lbl) return;
    inp.value = qualityPct;
    lbl.textContent = qualityPct + '%';
    inp.addEventListener('input', () => {
      qualityPct = Number(inp.value);
      lbl.textContent = qualityPct + '%';
      try { localStorage.setItem('baturatc_towerQuality', String(qualityPct)); } catch (_) { /* yoksay */ }
      resizeAllCanvases();
    });
  })();

  // Renk ayarları (çim + karlı dağlar): kaydedilmez, her açılışta bu varsayılanlara döner
  const grassLook = { fade: 20, bright: 85, contrast: 85 };
  [['fade', 'Fade'], ['bright', 'Bright'], ['contrast', 'Contrast']].forEach(([key, id]) => {
    const inp = document.getElementById('inpGrass' + id);
    const lbl = document.getElementById('lblGrass' + id);
    if (!inp || !lbl) return;
    inp.value = grassLook[key];
    lbl.textContent = grassLook[key] + '%';
    inp.addEventListener('input', () => {
      grassLook[key] = Number(inp.value);
      lbl.textContent = grassLook[key] + '%';
    });
  });

  // Karlı dağlar aç/kapat
  let snowOn = false;
  (function initSnow() {
    const inp = document.getElementById('inpSnow');
    if (!inp) return;
    inp.checked = snowOn;
    inp.addEventListener('change', () => { snowOn = inp.checked; });
  })();

  // Saat (Correct Time) boyutu (%), sol üstteki Ayarlar'dan değiştirilir
  (function initClockSize() {
    const inp = document.getElementById('inpClockSize');
    const lbl = document.getElementById('lblClockSize');
    const clock = document.getElementById('awosZ');
    if (!inp || !lbl || !clock) return;
    let pct = 140;
    try { pct = Number(localStorage.getItem('baturatc_towerClockSize')) || pct; } catch (_) { /* yoksay */ }
    const apply = () => {
      clock.style.transformOrigin = 'right bottom';
      clock.style.transform = `scale(${pct / 100})`;
      lbl.textContent = pct + '%';
    };
    inp.value = pct;
    apply();
    inp.addEventListener('input', () => {
      pct = Number(inp.value);
      apply();
      try { localStorage.setItem('baturatc_towerClockSize', String(pct)); } catch (_) { /* yoksay */ }
    });
  })();

  // ATIS ekranı boyutu (%), sol üstteki Ayarlar'dan değiştirilir
  let atisScale = 90;
  try { atisScale = Number(localStorage.getItem('baturatc_towerAtisSize')) || atisScale; } catch (_) { /* yoksay */ }
  (function initAtisSize() {
    const inp = document.getElementById('inpAtisSize');
    const lbl = document.getElementById('lblAtisSize');
    if (!inp || !lbl) return;
    inp.value = atisScale;
    lbl.textContent = atisScale + '%';
    inp.addEventListener('input', () => {
      atisScale = Number(inp.value);
      lbl.textContent = atisScale + '%';
      try { localStorage.setItem('baturatc_towerAtisSize', String(atisScale)); } catch (_) { /* yoksay */ }
    });
  })();

  let dragBtn = 0;
  canvas.addEventListener('mousedown', (e) => { dragBtn = e.button; });

  window.addEventListener('mousemove', (e) => {
    if (lookLocked() && cam.mode !== 'birdseye') {
      const s = 0.0032 * (cam.fovDeg / cam.baseFov) * (lookSens / 100);
      cam.yaw -= e.movementX * s;
      cam.pitch = Math.max(-1.15, Math.min(0.95, cam.pitch - e.movementY * s));
      updateTopHud();
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastMx;
    const dy = e.clientY - lastMy;
    lastMx = e.clientX;
    lastMy = e.clientY;

    if (cam.mode === 'birdseye' && dragBtn === 0) {
      // Left-drag pans horizontally over the airfield in Bird's-Eye Vision!
      const panScale = (cam.birdsEyeElevM / 550) * (cam.fovDeg / cam.baseFov);
      const cosY = Math.cos(cam.yaw);
      const sinY = Math.sin(cam.yaw);
      cam.birdsEyeX -= (dx * cosY + dy * sinY) * panScale;
      cam.birdsEyeZ -= (-dx * sinY + dy * cosY) * panScale;
      cam.birdsEyeX = Math.max(-5500, Math.min(5500, cam.birdsEyeX));
      cam.birdsEyeZ = Math.max(-4500, Math.min(4500, cam.birdsEyeZ));
      cam.targetX = cam.birdsEyeX;
      cam.targetZ = cam.birdsEyeZ;
      return;
    }

    const sens = 0.0032 * (cam.fovDeg / cam.baseFov) * (lookSens / 100);
    cam.yaw += dx * sens;
    const minPitch = cam.mode === 'birdseye' ? -1.52 : -1.15;
    cam.pitch = Math.max(minPitch, Math.min(0.95, cam.pitch + dy * sens));
  });

  window.addEventListener('mouseup', () => (dragging = false));

  let pinchDist0 = 0;
  let pinchFov0 = 62;

  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (e.touches.length === 1) {
      dragging = true;
      lastMx = e.touches[0].clientX;
      lastMy = e.touches[0].clientY;
    } else if (e.touches.length >= 2) {
      dragging = false;
      pinchDist0 = Math.max(10, Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      ));
      pinchFov0 = cam.fovDeg;
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (dragging && e.touches.length === 1) {
      const dx = e.touches[0].clientX - lastMx;
      const dy = e.touches[0].clientY - lastMy;
      lastMx = e.touches[0].clientX;
      lastMy = e.touches[0].clientY;
      const sens = 0.0042 * (cam.fovDeg / cam.baseFov);
      cam.yaw -= dx * sens;
      cam.pitch = Math.max(-1.05, Math.min(0.95, cam.pitch - dy * sens));
      updateTopHud();
    } else if (e.touches.length >= 2 && pinchDist0 > 0) {
      const dist = Math.max(10, Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      ));
      const newFov = Math.max(62 / 14, Math.min(110, pinchFov0 * (pinchDist0 / dist)));
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      if (newFov !== cam.fovDeg) zoomTowardCursor(midX, midY, newFov);
      cam.fovDeg = newFov;
      updateTopHud();
    }
  }, { passive: false });

  canvas.addEventListener('touchend', (e) => {
    if (e.touches.length === 0) {
      dragging = false;
      pinchDist0 = 0;
    }
  });

  // Fare imlecinin altındaki noktayı zoom sırasında sabit tutar (imlece doğru zoom)
  function zoomTowardCursor(clientX, clientY, newFov) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const aspect = canvas.width / Math.max(1, canvas.height);
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const tOld = Math.tan((cam.fovDeg * Math.PI) / 360);
    const tNew = Math.tan((newFov * Math.PI) / 360);

    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const f = [-sy * cp, sp, -cy * cp];
    const r = [cy, 0, -sy];
    const u = [sy * sp, cp, cy * sp];
    const ax = nx * tOld * aspect, ay = ny * tOld;
    const rayOld = [
      f[0] + ax * r[0] + ay * u[0],
      f[1] + ax * r[1] + ay * u[1],
      f[2] + ax * r[2] + ay * u[2]
    ];

    if (cam.mode === 'birdseye') {
      // Kuş bakışı: kamera yönü sabit, imlecin altındaki zemin noktası sabit kalacak şekilde kaydır
      const eye = [cam.birdsEyeX, cam.birdsEyeElevM, cam.birdsEyeZ];
      const bx = nx * tNew * aspect, by = ny * tNew;
      const rayNew = [
        f[0] + bx * r[0] + by * u[0],
        f[1] + bx * r[1] + by * u[1],
        f[2] + bx * r[2] + by * u[2]
      ];
      if (rayOld[1] >= -1e-4 || rayNew[1] >= -1e-4) return;
      const t0 = -eye[1] / rayOld[1];
      const t1 = -eye[1] / rayNew[1];
      const gx0 = eye[0] + rayOld[0] * t0, gz0 = eye[2] + rayOld[2] * t0;
      const gx1 = eye[0] + rayNew[0] * t1, gz1 = eye[2] + rayNew[2] * t1;
      cam.birdsEyeX = Math.max(-5500, Math.min(5500, cam.birdsEyeX + (gx0 - gx1)));
      cam.birdsEyeZ = Math.max(-4500, Math.min(4500, cam.birdsEyeZ + (gz0 - gz1)));
      cam.targetX = cam.birdsEyeX;
      cam.targetZ = cam.birdsEyeZ;
      return;
    }

    // Kule POV: kamera sabit, bakış yönünü imlecin altındaki yön sabit kalacak şekilde döndür
    const len = Math.hypot(rayOld[0], rayOld[1], rayOld[2]);
    const d = [rayOld[0] / len, rayOld[1] / len, rayOld[2] / len];
    const bx = nx * tNew * aspect, by = ny * tNew;
    const cl = Math.hypot(bx, by, 1);
    const cR = bx / cl, cU = by / cl, cF = 1 / cl;
    const m = Math.hypot(cU, cF);
    const phi = Math.atan2(cU, cF);
    let newPitch = Math.asin(Math.max(-1, Math.min(1, d[1] / m))) - phi;
    newPitch = Math.max(-1.15, Math.min(0.95, newPitch));
    const B = cU * Math.sin(newPitch) - cF * Math.cos(newPitch);
    cam.yaw = Math.atan2(d[0], d[2]) - Math.atan2(cR, B);
    cam.pitch = newPitch;
  }

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.13 : 1 / 1.13;
    const newFov = Math.max(62 / 14, Math.min(110, cam.fovDeg * factor));
    if (newFov !== cam.fovDeg) {
      if (lookLocked()) zoomTowardCursor(window.innerWidth / 2, window.innerHeight / 2, newFov);
      else zoomTowardCursor(e.clientX, e.clientY, newFov);
    }
    cam.fovDeg = newFov;
    updateTopHud();
  }, { passive: false });

  const povElevDock = document.getElementById('povElevDock');
  const inpPovElev = document.getElementById('inpPovElev');
  const lblPovElevVal = document.getElementById('lblPovElevVal');
  const lblPovModeTitle = document.getElementById('lblPovModeTitle');
  const btnBirdsEye = document.getElementById('btnBirdsEye');
  const controlsHintEl = document.getElementById('controlsHint');

  function applyTowerPermissions(perms) {
    const prevHeight = !!towerPermissions.allowPovHeight;
    const prevBirds = !!towerPermissions.allowBirdsEye;
    towerPermissions = {
      allowPovHeight: !!(perms && perms.allowPovHeight),
      allowBirdsEye: !!(perms && perms.allowBirdsEye)
    };

    if (povElevDock) {
      povElevDock.classList.toggle('hidden', !towerPermissions.allowPovHeight);
    }
    if (btnBirdsEye) {
      btnBirdsEye.classList.toggle('hidden', !towerPermissions.allowBirdsEye);
    }

    // If admin revokes Bird's-Eye while controller is using it, smoothly return to Tower POV
    if (!towerPermissions.allowBirdsEye && cam.mode === 'birdseye') {
      setCameraMode('tower');
    }

    // If admin revokes POV height control, smoothly reset elevation back to standard defaults
    if (prevHeight && !towerPermissions.allowPovHeight) {
      cam.towerElevM = AIRPORT.TOWER.cabElevationM;
      cam.birdsEyeElevM = 1280;
      cam.targetY = cam.mode === 'birdseye' ? cam.birdsEyeElevM : cam.towerElevM;
    }

    if (controlsHintEl) {
      let hint = '🖱 Sürükle / Kaydır: <b>360° Bakış</b> &nbsp;|&nbsp; Tekerlek: <b>Dürbün (1x–10x)</b>';
      if (towerPermissions.allowBirdsEye) hint += ' &nbsp;|&nbsp; <b>B</b>: Kuşbakışı';
      if (towerPermissions.allowPovHeight) hint += ' &nbsp;|&nbsp; Sağ Bar: <b>POV Yükseklik</b>';
      controlsHintEl.innerHTML = hint;
    }

    if (prevHeight !== towerPermissions.allowPovHeight || prevBirds !== towerPermissions.allowBirdsEye) {
      syncPovElevationDock();
      updateTopHud();
    }
  }

  function syncPovElevationDock() {
    if (!inpPovElev) return;
    if (povElevDock) {
      povElevDock.classList.toggle('hidden', !towerPermissions.allowPovHeight);
    }
    if (btnBirdsEye) {
      btnBirdsEye.classList.toggle('hidden', !towerPermissions.allowBirdsEye);
      btnBirdsEye.classList.toggle('active', cam.mode === 'birdseye');
      btnBirdsEye.textContent = cam.mode === 'birdseye' ? '🗼 Kule POV' : '🦅 Kuşbakışı';
    }
    if (cam.mode === 'birdseye') {
      inpPovElev.min = '300';
      inpPovElev.max = '3500';
      inpPovElev.step = '25';
      inpPovElev.value = String(Math.round(cam.birdsEyeElevM));
      lblPovElevVal.textContent = `${Math.round(cam.birdsEyeElevM)}m`;
      lblPovModeTitle.textContent = 'KUŞBAK';
    } else {
      inpPovElev.min = '35';
      inpPovElev.max = '260';
      inpPovElev.step = '2';
      inpPovElev.value = String(Math.round(cam.towerElevM));
      lblPovElevVal.textContent = `${Math.round(cam.towerElevM)}m`;
      lblPovModeTitle.textContent = 'POV YÜK';
    }
  }

  function setCameraMode(mode) {
    if (mode === 'birdseye' && !towerPermissions.allowBirdsEye) {
      return;
    }
    cam.mode = mode === 'birdseye' ? 'birdseye' : 'tower';
    if (cam.mode === 'birdseye' && document.pointerLockElement) document.exitPointerLock();
    if (cam.mode === 'birdseye') {
      cam.targetX = cam.birdsEyeX;
      cam.targetY = cam.birdsEyeElevM;
      cam.targetZ = cam.birdsEyeZ;
      cam.yaw = 0;
      cam.pitch = -1.24;
      cam.fovDeg = 64;
    } else {
      cam.targetX = AIRPORT.TOWER.x;
      cam.targetY = cam.towerElevM;
      cam.targetZ = AIRPORT.TOWER.y;
      cam.yaw = 0;
      cam.pitch = -0.18;
      cam.fovDeg = 110;
    }
    syncPovElevationDock();
    if (typeof updateLiftVisibility === 'function') updateLiftVisibility();
    updateTopHud();
  }

  function applyElevationFromSlider(val) {
    if (!towerPermissions.allowPovHeight) return;
    if (cam.mode === 'birdseye') {
      cam.birdsEyeElevM = Math.max(300, Math.min(3500, Number(val) || 1280));
      cam.targetY = cam.birdsEyeElevM;
    } else {
      cam.towerElevM = Math.max(35, Math.min(260, Number(val) || AIRPORT.TOWER.cabElevationM));
      cam.targetY = cam.towerElevM;
    }
    syncPovElevationDock();
    updateTopHud();
  }

  if (inpPovElev) {
    inpPovElev.addEventListener('input', () => applyElevationFromSlider(inpPovElev.value));
  }
  document.getElementById('btnPovUp').addEventListener('click', () => {
    const step = cam.mode === 'birdseye' ? 200 : 18;
    applyElevationFromSlider((cam.mode === 'birdseye' ? cam.birdsEyeElevM : cam.towerElevM) + step);
  });
  document.getElementById('btnPovDown').addEventListener('click', () => {
    const step = cam.mode === 'birdseye' ? 200 : 18;
    applyElevationFromSlider((cam.mode === 'birdseye' ? cam.birdsEyeElevM : cam.towerElevM) - step);
  });
  if (btnBirdsEye) {
    btnBirdsEye.addEventListener('click', () => setCameraMode(cam.mode === 'birdseye' ? 'tower' : 'birdseye'));
  }
  syncPovElevationDock();

  // Yükselme ibresi: kule POV'da bulunduğun konumdan yavaşça yukarı çıkar
  const LIFT_MAX_M = 900;
  const liftDock = document.getElementById('liftDock');
  const inpLift = document.getElementById('inpLift');
  const lblLiftVal = document.getElementById('lblLiftVal');
  if (inpLift) {
    inpLift.addEventListener('input', () => {
      cam.liftTarget = (Number(inpLift.value) / 100) * LIFT_MAX_M;
      cam.liftM = cam.liftTarget;
      cam.y = cam.targetY = cam.towerElevM + cam.liftM; // anında
      if (lblLiftVal) lblLiftVal.textContent = `+${Math.round(cam.liftTarget)}m`;
    });
  }
  function updateLiftVisibility() {
    if (liftDock) liftDock.classList.toggle('hidden', cam.mode === 'birdseye');
  }
  updateLiftVisibility();

  window.addEventListener('keydown', (e) => {
    keysDown.add(e.code);
    if (!e.repeat && (e.code === 'KeyG' || e.code === 'KeyF')) {
      const z = Math.round(zoomOfFov(cam.fovDeg) * 10) / 10;
      cam.fovDeg = fovOfZoom(e.code === 'KeyG' ? Math.min(14, z + 1.5) : Math.max(0.2, z - 2));
      updateTopHud();
    }
    if (e.code === 'KeyV') document.getElementById('btnResetPov').click();
    if (e.code === 'KeyR') {
      if (cam.mode === 'birdseye') {
        cam.birdsEyeX = 0;
        cam.birdsEyeZ = 280;
        cam.birdsEyeElevM = 1280;
        setCameraMode('birdseye');
      } else {
        cam.towerElevM = AIRPORT.TOWER.cabElevationM;
        setCameraMode('tower');
      }
    } else if (e.code === 'KeyB') {
      setCameraMode(cam.mode === 'birdseye' ? 'tower' : 'birdseye');
    } else if (e.code === 'KeyL') {
      toggleLabels();
    }
  });
  window.addEventListener('keyup', (e) => keysDown.delete(e.code));

  document.getElementById('btnResetPov').addEventListener('click', () => {
    if (cam.mode === 'birdseye') {
      cam.birdsEyeX = 0;
      cam.birdsEyeZ = 280;
      cam.birdsEyeElevM = 1280;
      setCameraMode('birdseye');
    } else {
      cam.towerElevM = AIRPORT.TOWER.cabElevationM;
      setCameraMode('tower');
    }
  });

  function toggleLabels() {
    showCallsignTags = !showCallsignTags;
    const btn = document.getElementById('btnToggleTags');
    btn.textContent = `🏷 Etiket: ${showCallsignTags ? 'Açık' : 'Kapalı'}`;
    btn.classList.toggle('active', showCallsignTags);
    if (!showCallsignTags) labelsLayer.innerHTML = '';
  }
  document.getElementById('btnToggleTags').addEventListener('click', toggleLabels);
  if (btnTowerWet) {
    btnTowerWet.addEventListener('click', () => {
      const nextWet = !(weather && weather.wetGround);
      weather.wetGround = nextWet;
      syncTowerSurfaceButtons();
      towerNet.send({ type: 'SET_WEATHER', wetGround: nextWet });
    });
  }
  if (btnTowerRefl) {
    btnTowerRefl.addEventListener('click', () => {
      const nextRefl = !(weather && weather.reflectionsOn);
      weather.reflectionsOn = nextRefl;
      syncTowerSurfaceButtons();
      towerNet.send({ type: 'SET_WEATHER', reflectionsOn: nextRefl });
    });
  }
  syncTowerSurfaceButtons();

  // ATIS monitörü dünyada sabit durur: Merkez bakışında alt ortada, başka yöne dönünce görüş dışında kalır
  function placeAtisMonitor() {
    const el = document.querySelector('.atis-desk-unit');
    const basis = (yaw, pitch) => {
      const f = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
      const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      return [r, u, f];
    };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // ATIS ekranı ekrana sabit: kamera nereye dönerse dönsün (ve zoom ne olursa olsun) aynı yerde, pistin altında kalır
    const [r0, u0, f0] = basis(0, -0.18);
    const [r, u, f] = [r0, u0, f0];
    const W = el.offsetWidth, H = el.offsetHeight;
    const hw = 1.15 * atisScale / 100, hh = hw * H / W, tilt = 0; // 0 = ekrana dümdüz (yatık değil)
    const k = window.innerHeight / 2 / Math.tan((110 * Math.PI) / 360);
    // köşeler: sol üst, sağ üst, sağ alt, sol alt
    const pts = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([s, v]) => {
      const a = s * hw, b = (-1.36 + hh) + v * hh * Math.cos(tilt), c = 1 + v * hh * Math.sin(tilt);
      const P = [0, 1, 2].map((i) => r0[i] * a + u0[i] * b + f0[i] * c);
      const z = dot(P, f);
      return z > 0.05 ? [window.innerWidth / 2 + (dot(P, r) / z) * k, window.innerHeight / 2 - (dot(P, u) / z) * k] : null;
    });
    if (cam.mode !== 'tower' || pts.includes(null)) { el.style.visibility = 'hidden'; return; }
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = pts;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    const m = [(x1 - x0 + g * x1) / W, (y1 - y0 + g * y1) / W, 0, g / W,
      (x3 - x0 + h * x3) / H, (y3 - y0 + h * y3) / H, 0, h / H,
      0, 0, 1, 0, x0, y0, 0, 1];
    el.style.transform = `matrix3d(${m.join(',')})`;
    el.style.visibility = 'visible';
  }

  function updateTopHud() {
    const fx = -Math.sin(cam.yaw);
    const fy = -Math.cos(cam.yaw);
    let sector = 'AIRFIELD';
    if (fy < -0.55) sector = 'WEST';
    else if (fy > 0.55) sector = 'EAST';
    else if (fx < -0.55) sector = 'SOUTH';
    else if (fx > 0.55) sector = 'NORTH';

    const modeTag = cam.mode === 'birdseye' ? `🦅 KUŞBAKIŞI ${Math.round(cam.y)}m` : sector;
    document.getElementById('towerHdgReadout').textContent = modeTag;
    const zoom = zoomOfFov(cam.fovDeg).toFixed(1);
    document.getElementById('towerZoomReadout').textContent = `DÜRBÜN ${zoom}x`;
  }
  (function () {
    const hdg = document.getElementById('towerHdgReadout');
    if (hdg) hdg.style.fontSize = (parseFloat(getComputedStyle(hdg).fontSize) * 1.5) + 'px';
  })();
  updateTopHud();

  // ============================================================================
  // RAIN & SNOW PRECIPITATION CANVAS OVERLAY
  // ============================================================================
  const precipParticles = [];
  for (let i = 0; i < 250; i++) {
    precipParticles.push({
      x: Math.random(),
      y: Math.random(),
      spd: 0.5 + Math.random() * 0.85,
      size: 1 + Math.random() * 2.5,
      phase: Math.random() * Math.PI * 2
    });
  }

  function renderWeatherOverlay(dt, nowMs) {
    const W = wxCanvas.width;
    const H = wxCanvas.height;
    wxCtx.clearRect(0, 0, W, H);

    if (!weather || weather.precip === 'NONE') return;

    if (weather.precip === 'RAIN') {
      wxCtx.strokeStyle = 'rgba(186, 224, 255, 0.52)';
      wxCtx.lineWidth = 1.3;
      wxCtx.beginPath();
      const windDrift = (atis.windSpeed || 10) * 0.004;
      for (let i = 0; i < precipParticles.length; i++) {
        const p = precipParticles[i];
        p.y += dt * (1.25 + p.spd * 0.9);
        p.x += dt * windDrift;
        if (p.y > 1.05) {
          p.y = -0.05;
          p.x = Math.random();
        }
        if (p.x > 1.05) p.x -= 1.1;
        const sx = p.x * W;
        const sy = p.y * H;
        const len = 14 + p.spd * 16;
        wxCtx.moveTo(sx, sy);
        wxCtx.lineTo(sx + windDrift * 45, sy + len);
      }
      wxCtx.stroke();
    } else if (weather.precip === 'SNOW') {
      wxCtx.fillStyle = 'rgba(248, 250, 252, 0.82)';
      const windDrift = (atis.windSpeed || 8) * 0.002;
      for (let i = 0; i < 210; i++) {
        const p = precipParticles[i];
        p.y += dt * (0.14 + p.spd * 0.16);
        p.x += dt * (windDrift + Math.sin(nowMs * 0.0015 + p.phase) * 0.03);
        if (p.y > 1.03) {
          p.y = -0.03;
          p.x = Math.random();
        }
        if (p.x > 1.03) p.x -= 1.06;
        if (p.x < -0.03) p.x += 1.06;
        wxCtx.beginPath();
        wxCtx.arc(p.x * W, p.y * H, p.size * 1.15, 0, Math.PI * 2);
        wxCtx.fill();
      }
    }
  }

  // ============================================================================
  // 3D MATRIX MATH & WEBGL SHADERS
  // ============================================================================
  function mat4Identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function mat4LookDirection(eyeX, eyeY, eyeZ, yaw, pitch) {
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const fx = -sinY * cosP;
    const fy = sinP;
    const fz = -cosY * cosP;

    const rx = cosY;
    const ry = 0;
    const rz = -sinY;

    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    return new Float32Array([
      rx, ux, -fx, 0,
      ry, uy, -fy, 0,
      rz, uz, -fz, 0,
      -(rx * eyeX + ry * eyeY + rz * eyeZ),
      -(ux * eyeX + uy * eyeY + uz * eyeZ),
      fx * eyeX + fy * eyeY + fz * eyeZ,
      1
    ]);
  }

  function mat4AircraftTransform(x, y, z, chartHeadingRad, pitchDeg, bankDeg, scale = 1) {
    const ch = Math.cos(chartHeadingRad);
    const sh = Math.sin(chartHeadingRad);
    const cp = Math.cos((pitchDeg * Math.PI) / 180);
    const sp = Math.sin((pitchDeg * Math.PI) / 180);
    const cb = Math.cos((bankDeg * Math.PI) / 180);
    const sb = Math.sin((bankDeg * Math.PI) / 180);

    const fx = ch * cp;
    const fy = sp;
    const fz = sh * cp;

    const r0x = -sh;
    const r0y = 0;
    const r0z = ch;

    const u0x = r0y * fz - r0z * fy;
    const u0y = r0z * fx - r0x * fz;
    const u0z = r0x * fy - r0y * fx;

    const rx = r0x * cb - u0x * sb;
    const ry = r0y * cb - u0y * sb;
    const rz = r0z * cb - u0z * sb;

    const ux = u0x * cb + r0x * sb;
    const uy = u0y * cb + r0y * sb;
    const uz = u0z * cb + r0z * sb;

    return new Float32Array([
      fx * scale, fy * scale, fz * scale, 0,
      ux * scale, uy * scale, uz * scale, 0,
      rx * scale, ry * scale, rz * scale, 0,
      x, y, z, 1
    ]);
  }

  function mat4TranslateScale(x, y, z, sx, sy, sz) {
    return new Float32Array([
      sx, 0, 0, 0,
      0, sy, 0, 0,
      0, 0, sz, 0,
      x, y, z, 1
    ]);
  }

  // Exact planar shadow projection matrix onto horizontal plane y = yPlane from overhead sun direction (lx, ly, lz)
  function mat4PlanarShadow(yPlane, lx, ly, lz) {
    const kx = lx / ly;
    const kz = lz / ly;
    return new Float32Array([
      1, 0, 0, 0,
      -kx, 0, -kz, 0,
      0, 0, 1, 0,
      kx * yPlane, yPlane, kz * yPlane, 1
    ]);
  }

  // Exact planar mirror matrix about horizontal plane y = yPlane (y' = 2*yPlane - y) for wet-ground reflections!
  function mat4MirrorY(yPlane) {
    return new Float32Array([
      1, 0, 0, 0,
      0, -1, 0, 0,
      0, 0, 1, 0,
      0, 2 * yPlane, 0, 1
    ]);
  }

  const VS_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec4 aColor;
    attribute vec2 aUV;

    uniform mat4 uViewProj;
    uniform mat4 uModel;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec4 vColor;
    varying vec2 vUV;

    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNorm = mat3(uModel) * aNorm;
      vColor = aColor;
      vUV = aUV;
      gl_Position = uViewProj * wp;
      if (wp.y > 0.0 && wp.y < 0.2) gl_Position.z -= wp.y * 0.08;
      // Çim, asfaltın her zaman arkasında kalsın
      if (wp.y < 0.001 && aColor.g > aColor.r * 1.5 && aColor.g > aColor.b * 2.5) gl_Position.z += 0.0002 * gl_Position.w;
    }
  `;

  const FS_SRC = `
    precision mediump float;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec4 vColor;
    varying vec2 vUV;

    uniform vec3 uCamPos;
    uniform float uVisMeters;
    uniform float uUseTex;
    uniform float uUnlit;
    uniform float uOvercast;
    uniform float uShadowAlpha;
    uniform float uWetGround;
    uniform float uReflectPass;
    uniform float uFresnelR0;
    uniform sampler2D uTex;

    uniform float uGrassFade, uGrassBright, uGrassContrast, uSnow;
    uniform sampler2D uCloudTex;
    uniform float uCloudOn;
    uniform sampler2D uApronMap;
    float hash21(vec2 p) { p = mod(p, 289.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    void main() {
      // In mirrored reflection pass, discard any fragment that pokes above the ground plane!
      if (uReflectPass > 0.5 && vWorldPos.y > 0.19) {
        discard;
      }

      float dist = length(vWorldPos - uCamPos);
      float effVis = uVisMeters >= 9500.0 ? 48000.0 : max(180.0, uVisMeters * 1.45);
      float fogFactor = clamp(1.0 - exp(-pow(dist / effVis, 1.55)), 0.0, 1.0);

      // Exact projected ground silhouette shadow pass (overhead sun)
      if (uShadowAlpha > 0.001) {
        float sAlpha = uShadowAlpha * (1.0 - 0.55 * uOvercast) * (1.0 - fogFactor);
        gl_FragColor = vec4(0.04, 0.06, 0.09, sAlpha);
        return;
      }

      vec4 base = vColor;
      float grass = 0.0;
      vec3 grassCol = vec3(0.0);
      bool flatGnd = vNorm.y > 0.92 && vWorldPos.y < 0.2;
      if (uUseTex < 0.5 && flatGnd && base.g > base.r * 1.5 && base.g > base.b * 2.5) {
        float near = clamp(1.0 - dist / 1800.0, 0.0, 1.0);
        float n = vnoise(vWorldPos.xz * 0.012) * 0.6 + vnoise(vWorldPos.xz * 0.09) * 0.4;
        float soft = vnoise(vWorldPos.xz * 0.004) * 0.65 + vnoise(vWorldPos.xz * 0.019) * 0.35;
        float grain = (vnoise(vWorldPos.xz * 0.9) - 0.5) * near;
        grass = 1.0;
        float blade = (vnoise(vWorldPos.xz * 3.1) - 0.5) * clamp(1.0 - dist / 600.0, 0.0, 1.0);
        float k = uGrassContrast;
        float tone = (smoothstep(0.2, 0.8, soft) - 0.5) * k + 0.5;
        grassCol = mix(vec3(0.33, 0.44, 0.08), vec3(0.43, 0.56, 0.12), clamp(tone, 0.0, 1.0))
          * (1.0 + (0.10 * (n - 0.5) + 0.14 * grain + 0.18 * blade) * k);
        float gl = dot(grassCol, vec3(0.299, 0.587, 0.114));
        grassCol = mix(grassCol, vec3(gl), uGrassFade) * uGrassBright;
      }
      if (uUseTex > 0.5) {
        vec4 texCol = texture2D(uTex, vUV);
        if (texCol.a < 0.06) discard;
        base *= texCol;
        // Pist: asfalt koyu, boyalar parlak
        if (flatGnd) base.rgb *= dot(base.rgb, vec3(0.333)) < 0.45 ? 0.58 : 1.18;
      }

      vec3 litColor;
      float outAlpha = base.a;
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorldPos);

      if (uUnlit > 0.5) {
        litColor = base.rgb;
      } else {
        // Flip normal Y in reflection pass so mirrored surfaces match original daylight shading!
        vec3 shadeN = uReflectPass > 0.5 ? normalize(vec3(N.x, -N.y, N.z)) : N;
        vec3 sunDir = normalize(vec3(0.22, 0.94, 0.24));
        vec3 H = normalize(sunDir + V);

        vec3 surfColor = base.rgb;
        if (uUseTex < 0.5 && shadeN.y > 0.92 && dist < 4200.0 && uReflectPass < 0.5) {
          float g1 = sin(vWorldPos.x * 0.17 + cos(vWorldPos.z * 0.19) * 2.1);
          float g2 = sin(vWorldPos.x * 0.63 - vWorldPos.z * 0.57);
          float fade = clamp(1.0 - dist / 4200.0, 0.0, 1.0);
          surfColor *= (1.0 + (g1 * 0.018 + g2 * 0.010) * fade);
        }

        // Wet tarmac physically darkens porous asphalt/concrete & boosts glossy specular sheen!
        float isWetSurf = (uWetGround > 0.5 && shadeN.y > 0.92 && uReflectPass < 0.5) ? 1.0 : 0.0;
        if (isWetSurf > 0.5) {
          surfColor *= 0.68;
        }

        // Apron betonu: ince agrega dokusu, hafif ton geçişleri, ince derzler (uzakta yumuşar, titremez)
        if (uUseTex < 0.5 && vWorldPos.y < 0.2 && vNorm.y > 0.92 && abs(base.r - 0.49) < 0.004 && abs(base.b - 0.50) < 0.004) {
          vec2 w = vWorldPos.xz;
          float px = dist * 0.0012 / max(V.y, 0.08); // bir pikselin yerde kapladığı metre
          float fine = (vnoise(w * 4.0) - 0.5) * clamp(1.0 - px * 6.0, 0.0, 1.0);
          float mid = (vnoise(w * 0.8) - 0.5) * clamp(1.0 - px * 1.2, 0.0, 1.0);
          float soft = vnoise(w * 0.045) * 0.6 + vnoise(w * 0.012) * 0.4 - 0.5;
          float slab = hash21(floor(w / 12.0)) - 0.5;
          vec2 e = min(fract(w / 12.0), 1.0 - fract(w / 12.0)) * 12.0;
          float jw = max(0.05, px * 0.7);
          float joint = (1.0 - smoothstep(0.0, jw, min(e.x, e.y))) * min(1.0, 0.09 / jw);
          surfColor = vec3(0.535, 0.528, 0.508) * (1.0 + 0.09 * fine + 0.07 * mid + 0.09 * soft + 0.035 * slab);
          surfColor *= 1.0 - 0.22 * joint;
          surfColor += 0.05 * pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0); // alçak bakışta güneş parlaması
          // Işık haritası: r = gölge ve lastik izi, g = terminal camlarından vuran sıcak ışık
          vec2 fx = texture2D(uApronMap, (w - vec2(-1900.0, -650.0)) / vec2(3300.0, 1750.0)).rg;
          surfColor *= 1.0 - fx.r * (0.85 + 0.3 * vnoise(w * 0.6));
          surfColor += vec3(0.36, 0.25, 0.07) * fx.g;
          if (uWetGround > 0.5 && uReflectPass < 0.5) surfColor *= 0.68;
        }

        float sunVis = 1.0 - 0.40 * uOvercast;
        float ndl = max(dot(shadeN, sunDir), 0.0) * sunVis;
        vec3 hemiBounce = mix(vec3(0.62, 0.65, 0.68), vec3(0.86, 0.92, 0.99), shadeN.y * 0.5 + 0.5);
        vec3 sunLight = vec3(1.02, 0.99, 0.93) * (ndl * 0.42);

        float specPow = isWetSurf > 0.5 ? 64.0 : (shadeN.y > 0.92 ? 26.0 : 48.0);
        float specStrength = isWetSurf > 0.5 ? 0.30 : (shadeN.y > 0.92 ? (0.04 + 0.08 * uOvercast) : 0.15);
        float spec = pow(max(dot(shadeN, H), 0.0), specPow) * specStrength * sunVis;

        litColor = surfColor * (hemiBounce * 0.78 + sunLight) + vec3(1.0, 0.99, 0.95) * spec;
      }

      // Subtle height-attenuation & wet ripple tint during reflection pass
      if (uReflectPass > 0.5) {
        float hFade = clamp(exp(-max(0.0, 0.16 - vWorldPos.y) * 0.012), 0.25, 1.0);
        float ripple = 0.95 + 0.05 * sin(vWorldPos.x * 0.85 + vWorldPos.z * 0.73);
        litColor = mix(vec3(0.14, 0.18, 0.23), litColor * ripple, hFade);
      }

      // Physically-based Schlick Fresnel transparency on wet pavement when reflections are active!
      if (uFresnelR0 > 0.001 && uReflectPass < 0.5) {
        float cosTheta = max(dot(N, V), 0.0);
        float fresnel = uFresnelR0 + (1.0 - uFresnelR0) * pow(1.0 - cosTheta, 3.6);
        // Subtle wet-film variation across tarmac
        float film = 0.88 + 0.12 * sin(vWorldPos.x * 0.09 + cos(vWorldPos.z * 0.11) * 1.7);
        float reflStrength = clamp(fresnel * 0.74 * film, 0.08, 0.64);
        outAlpha = base.a * (1.0 - reflStrength);
      }

      if (uUnlit > 0.5 && vWorldPos.y > 250.0) {
        vec3 d = normalize(vWorldPos - uCamPos);
        float up = max(d.y, 0.0);
        litColor = mix(vec3(0.72, 0.84, 0.95), vec3(0.16, 0.43, 0.82), pow(up, 0.45));
        vec2 p = d.xz / (up + 0.12) * 1.6;
        float c = vnoise(p) * 0.55 + vnoise(p * 2.7) * 0.3 + vnoise(p * 6.5) * 0.15;
        litColor = mix(litColor, vec3(1.0, 0.98, 0.95), smoothstep(0.52, 0.78, c) * smoothstep(0.02, 0.16, up));
        // Arapça "Allah" yazılı bulut: doğu ufkunun üstünde, hafif dalgalı kenarlı
        float az = atan(d.z, d.x) + 0.43;
        vec2 cuv = vec2(atan(sin(az), cos(az)) / 0.52 + 0.5, 0.5 - (asin(clamp(d.y, -1.0, 1.0)) - 0.26) / 0.26);
        // yazının arkasındaki rastgele bulutları seyrelt ki okunsun
        float clear = uCloudOn * (1.0 - smoothstep(0.45, 0.85, length(cuv - 0.5)));
        litColor = mix(litColor, mix(vec3(0.72, 0.84, 0.95), vec3(0.16, 0.43, 0.82), pow(up, 0.45)), clear * 0.9);
        if (uCloudOn > 0.5 && cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) {
          vec2 warp = vec2(vnoise(cuv * vec2(60.0, 30.0)), vnoise(cuv * vec2(60.0, 30.0) + 17.0)) - 0.5;
          float alpha = texture2D(uCloudTex, cuv + warp * 0.012).a;
          litColor = mix(litColor, vec3(1.0, 1.0, 0.99), alpha * (0.82 + 0.18 * vnoise(cuv * vec2(140.0, 70.0))));
        }
        litColor = mix(litColor, vec3(0.58, 0.63, 0.69), uOvercast);
        fogFactor *= uOvercast * 0.5;
      }
      // Dağlar: opak kaya + kar dokusu (uv.x = yükseklik oranı, uv.y > 1.5 = karlı sıra)
      if (uUseTex < 0.5 && uUnlit < 0.5 && vWorldPos.y > 0.5 && length(vWorldPos.xz) > 19000.0) {
        float s = atan(vWorldPos.z, vWorldPos.x) * 22000.0;
        float y = vWorldPos.y;
        float side = vnoise(vec2(s / 900.0, y / 1600.0));
        float slant = side > 0.5 ? y * 0.9 : -y * 0.9;
        float ridge = vnoise(vec2((s + slant) / 330.0, y / 900.0)) * 0.65 + vnoise(vec2((s + slant * 1.4) / 110.0, y / 260.0)) * 0.35;
        float shade = smoothstep(0.42, 0.58, ridge);
        litColor = base.rgb * (0.82 + 0.36 * shade);
        if (uSnow > 0.5) litColor *= 1.45;
        if (uSnow > 0.5 && vUV.y > 1.5) {
          float snow = smoothstep(0.30, 0.52, vUV.x + (ridge - 0.5) * 0.9);
          vec3 snowCol = mix(vec3(0.58, 0.67, 0.80), vec3(0.97, 0.97, 0.95), shade);
          litColor = mix(litColor, snowCol, snow);
        }
        // Açık havada pus azaltılır; kötü görüşte dağlar yine kaybolur
        fogFactor *= mix(0.25, 1.0, max(uOvercast, clamp(1.0 - uVisMeters / 9000.0, 0.0, 1.0)));
        grass = 2.0;
      }
      if (uUseTex > 0.5 && length(vWorldPos.xz) > 19000.0) {
        fogFactor *= mix(0.25, 1.0, max(uOvercast, clamp(1.0 - uVisMeters / 9000.0, 0.0, 1.0)));
      }
      // Terminal malzemeleri: yansımalı cam cephe ve kenetli metal çatı
      if (uUseTex < 0.5 && vUV.y > 4.5 && vUV.y < 9.0 && length(vWorldPos.xz) < 19000.0) {
        vec3 E = normalize(uCamPos - vWorldPos);
        float px = dist * 0.0012; // bir pikselin kapladığı metre
        vec2 nh = length(N.xz) > 0.05 ? normalize(N.xz) : vec2(0.0, 1.0);
        float u = vUV.y > 6.0 && N.y > 0.999 ? vWorldPos.x : vUV.x;
        float hf = (vUV.y - 5.0) / 0.9;
        vec3 R = reflect(-E, N);
        vec3 sky = mix(vec3(0.72, 0.82, 0.93), vec3(0.24, 0.47, 0.80), clamp(abs(R.y) * 1.6, 0.0, 1.0));
        sky = mix(sky, vec3(0.60, 0.65, 0.70), uOvercast);
        float fres = pow(1.0 - clamp(abs(dot(N, E)), 0.0, 1.0), 3.0);
        if (vUV.y < 6.0) {
          float detail = clamp(1.5 - px * 0.8, 0.0, 1.0);
          vec2 g = vec2(u / 3.4, vWorldPos.y / 4.2);
          float yf = fract(g.y);
          // Camın arkasında 6.8 x 4.2 x 9 m'lik odalar: bakış ışını duvara, tavana veya döşemeye çarpar
          vec3 d = vec3(dot(-E.xz, vec2(-nh.y, nh.x)), -E.y, max(dot(E.xz, nh), 0.05));
          vec2 size = vec2(6.8, 4.2);
          vec2 p0 = fract(vec2(u, vWorldPos.y) / size) * size;
          vec2 cell = floor(vec2(u, vWorldPos.y) / size);
          float tx = (d.x > 0.0 ? size.x - p0.x : p0.x) / max(abs(d.x), 0.001);
          float ty = (d.y > 0.0 ? size.y - p0.y : p0.y) / max(abs(d.y), 0.001);
          float tz = 9.0 / d.z;
          float t = min(tz, min(tx, ty));
          vec3 hit = vec3(p0, 0.0) + d * t;
          float room = hash21(cell);
          vec3 wallCol = mix(vec3(1.02, 0.82, 0.54), vec3(1.14, 1.00, 0.72), room);
          vec3 inside;
          if (t == ty && d.y > 0.0) {
            vec2 lamp = abs(fract(vec2(hit.x, hit.z) / vec2(2.3, 3.0)) - 0.5);
            inside = mix(vec3(0.86, 0.73, 0.52), vec3(1.25, 1.10, 0.80), step(lamp.x, 0.16) * step(lamp.y, 0.10));
          } else if (t == ty) {
            inside = vec3(0.66, 0.56, 0.43) * (0.9 + 0.35 * smoothstep(0.0, 9.0, hit.z));
            inside *= 1.0 - 0.10 * smoothstep(0.6, 0.8, vnoise(vec2(hit.x + cell.x * 6.8, hit.z) * 0.9));
          } else if (t == tx) {
            inside = wallCol * 0.80;
          } else {
            inside = wallCol * (0.85 + 0.2 * hit.y / size.y);
            inside *= 1.0 - 0.22 * step(2.9, abs(hit.x - 3.4));
            inside += vec3(0.16, 0.13, 0.08) * step(0.55, room) * step(abs(hit.y - 2.6), 0.35) * step(abs(hit.x - 3.4), 2.2);
            inside *= 1.0 - 0.45 * step(hit.y, 1.1 + 0.8 * hash21(cell + floor(hit.x))) * step(0.55, hash21(cell * 3.0 + floor(hit.x * 1.6)));
          }
          inside *= mix(1.08, 0.85, clamp(t / 12.0, 0.0, 1.0));
          inside = mix(vec3(0.94, 0.78, 0.53), inside, detail);
          litColor = mix(inside, sky, clamp(0.14 + 0.6 * fres, 0.0, 0.85));
          // saçağın camın üstüne ve zeminin dibine düşürdüğü gölge
          litColor *= 1.0 - 0.45 * smoothstep(0.72, 1.0, hf) - 0.15 * (1.0 - smoothstep(0.0, 0.12, hf));
          float mw = 0.09 + px * 0.5;
          float mull = max(1.0 - step(mw, min(fract(g.x), 1.0 - fract(g.x)) * 3.4), 1.0 - step(mw * 1.6, min(yf, 1.0 - yf) * 4.2));
          litColor = mix(litColor, vec3(0.16, 0.18, 0.22), mull * clamp(0.18 / mw, 0.0, 0.75));
        } else if (vUV.y > 6.8 && vUV.y < 7.95) {
          // Tepe ışıklığı: gökyüzünü yansıtan cam, alüminyum kayıtlar, içeriden hafif sıcak ışık
          float r = (vUV.y - 7.0) / 0.9;
          float bar = 0.07 + px * 0.5;
          float d = min(fract(vUV.x / 2.0), 1.0 - fract(vUV.x / 2.0)) * 2.0;
          float frame = max(1.0 - step(bar, d), 1.0 - step(0.035 + px * 0.04, abs(r - 0.34)));
          // içeriden sarı ışık: merkeze doğru parlar, lamba sıraları hafif seçilir
          float lamps = 0.90 + 0.10 * sin(vUV.x * 2.4) * clamp(1.0 - px, 0.0, 1.0);
          vec3 glowCol = mix(vec3(0.80, 0.65, 0.43), vec3(0.94, 0.78, 0.53), smoothstep(0.0, 0.9, r)) * lamps; // cephe camlarıyla aynı ton
          float spec = pow(max(dot(R, normalize(vec3(0.22, 0.94, 0.24))), 0.0), 40.0) * (1.0 - uOvercast);
          litColor = mix(glowCol, sky, clamp(0.14 + 0.6 * fres, 0.0, 0.85)) + vec3(1.0, 0.96, 0.86) * spec * 0.15;
          litColor = mix(litColor, vec3(0.42, 0.36, 0.26), frame * clamp(0.2 / bar, 0.0, 0.85));
        } else {
          float w = 0.06 + px * 0.5;
          float d = min(fract(u / 2.4), 1.0 - fract(u / 2.4)) * 2.4;
          float seam = (1.0 - smoothstep(0.0, w, d)) * min(1.0, 0.12 / w);
          float panel = hash21(vec2(floor(u / 2.4), 3.0)) - 0.5;
          float spec = pow(max(dot(R, normalize(vec3(0.22, 0.94, 0.24))), 0.0), 8.0) * (1.0 - uOvercast);
          litColor *= 1.0 + 0.09 * panel * clamp(1.5 - px, 0.0, 1.0) - 0.30 * seam;
          litColor *= 0.93 + 0.14 * vnoise(vWorldPos.xz * 0.06) * vnoise(vWorldPos.xz * 0.23 + 5.0) * 2.0;
          litColor = mix(litColor, sky, 0.10 + 0.45 * fres) + vec3(0.22, 0.21, 0.19) * spec;
          if (vUV.y > 7.95) litColor += vec3(0.20, 0.15, 0.07) * pow(1.0 - clamp((vUV.y - 8.0) / 0.9, 0.0, 1.0), 1.6);
        }
      }

      vec3 clearFog = vec3(0.68, 0.80, 0.91);
      vec3 wxFog = vec3(0.60, 0.66, 0.72);
      vec3 fogColor = mix(clearFog, wxFog, max(uOvercast, clamp(1.0 - uVisMeters / 6000.0, 0.0, 1.0)));
      if (grass > 0.5 && grass < 1.5) litColor = grassCol;
      vec3 col = mix(litColor, fogColor, fogFactor);
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      if (grass < 0.5) col = (mix(vec3(lum), col, 1.22) - 0.5) * 1.08 + 0.5;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), outAlpha);
    }
  `;

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, VS_SRC));
  gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, FS_SRC));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const loc = {
    aPos: gl.getAttribLocation(prog, 'aPos'),
    aNorm: gl.getAttribLocation(prog, 'aNorm'),
    aColor: gl.getAttribLocation(prog, 'aColor'),
    aUV: gl.getAttribLocation(prog, 'aUV'),
    uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
    uModel: gl.getUniformLocation(prog, 'uModel'),
    uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
    uVisMeters: gl.getUniformLocation(prog, 'uVisMeters'),
    uUseTex: gl.getUniformLocation(prog, 'uUseTex'),
    uUnlit: gl.getUniformLocation(prog, 'uUnlit'),
    uOvercast: gl.getUniformLocation(prog, 'uOvercast'),
    uShadowAlpha: gl.getUniformLocation(prog, 'uShadowAlpha'),
    uWetGround: gl.getUniformLocation(prog, 'uWetGround'),
    uReflectPass: gl.getUniformLocation(prog, 'uReflectPass'),
    uFresnelR0: gl.getUniformLocation(prog, 'uFresnelR0'),
    uGrassFade: gl.getUniformLocation(prog, 'uGrassFade'),
    uGrassBright: gl.getUniformLocation(prog, 'uGrassBright'),
    uGrassContrast: gl.getUniformLocation(prog, 'uGrassContrast'),
    uSnow: gl.getUniformLocation(prog, 'uSnow'),
    uCloudTex: gl.getUniformLocation(prog, 'uCloudTex'),
    uCloudOn: gl.getUniformLocation(prog, 'uCloudOn'),
    uApronMap: gl.getUniformLocation(prog, 'uApronMap'),
    uTex: gl.getUniformLocation(prog, 'uTex')
  };

  class MeshBuilder {
    constructor() {
      this.verts = [];
    }
    pushVert(x, y, z, nx, ny, nz, r, g, b, a = 1, u = 0, v = 0) {
      this.verts.push(x, y, z, nx, ny, nz, r, g, b, a, u, v);
    }
    addTri(p1, p2, p3, n, col, uv1 = [0, 0], uv2 = [0, 0], uv3 = [0, 0]) {
      const [r, g, b, a = 1] = col;
      this.pushVert(p1[0], p1[1], p1[2], n[0], n[1], n[2], r, g, b, a, uv1[0], uv1[1]);
      this.pushVert(p2[0], p2[1], p2[2], n[0], n[1], n[2], r, g, b, a, uv2[0], uv2[1]);
      this.pushVert(p3[0], p3[1], p3[2], n[0], n[1], n[2], r, g, b, a, uv3[0], uv3[1]);
    }
    addQuad(p1, p2, p3, p4, n, col, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      this.addTri(p1, p2, p3, n, col, uvs[0], uvs[1], uvs[2]);
      this.addTri(p1, p3, p4, n, col, uvs[0], uvs[2], uvs[3]);
    }
    addBox(cx, cy, cz, sx, sy, sz, col) {
      const hx = sx * 0.5;
      const hy = sy * 0.5;
      const hz = sz * 0.5;
      this.addQuad([cx - hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz - hz], [0, 1, 0], col);
      this.addQuad([cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz + hz], [0, -1, 0], col);
      this.addQuad([cx - hx, cy - hy, cz - hz], [cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx + hx, cy - hy, cz - hz], [0, 0, -1], col);
      this.addQuad([cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz], [cx - hx, cy - hy, cz + hz], [0, 0, 1], col);
      this.addQuad([cx - hx, cy - hy, cz + hz], [cx - hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz - hz], [cx - hx, cy - hy, cz - hz], [-1, 0, 0], col);
      this.addQuad([cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz + hz], [cx + hx, cy - hy, cz + hz], [1, 0, 0], col);
    }
    addExtrudedPolygon(poly, y0, y1, wallCol, roofCol) {
      if (poly.length < 3) return;
      let cx = 0;
      let cz = 0;
      poly.forEach(([x, z]) => {
        cx += x;
        cz += z;
      });
      cx /= poly.length;
      cz /= poly.length;

      for (let i = 0; i < poly.length; i++) {
        const [x1, z1] = poly[i];
        const [x2, z2] = poly[(i + 1) % poly.length];
        this.addTri([cx, y1, cz], [x1, y1, z1], [x2, y1, z2], [0, 1, 0], roofCol);
        if (y1 > y0 + 0.01) {
          const dx = x2 - x1;
          const dz = z2 - z1;
          const len = Math.max(0.001, Math.hypot(dx, dz));
          const n = [dz / len, 0, -dx / len];
          this.addQuad([x1, y0, z1], [x2, y0, z2], [x2, y1, z2], [x1, y1, z1], n, wallCol);
        }
      }
    }
    addPolylineRibbon(pts, width, y, col) {
      const hw = width * 0.5;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[i + 1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        const nx = (-dz / len) * hw;
        const nz = (dx / len) * hw;
        this.addQuad([x1 - nx, y, z1 - nz], [x1 + nx, y, z1 + nz], [x2 + nx, y, z2 + nz], [x2 - nx, y, z2 - nz], [0, 1, 0], col);
        if (width > 4) {
          const segs = 8;
          for (let s = 0; s < segs; s++) {
            const a1 = (s / segs) * Math.PI * 2;
            const a2 = ((s + 1) / segs) * Math.PI * 2;
            this.addTri([x2, y, z2], [x2 + Math.cos(a1) * hw, y, z2 + Math.sin(a1) * hw], [x2 + Math.cos(a2) * hw, y, z2 + Math.sin(a2) * hw], [0, 1, 0], col);
          }
        }
      }
    }
    // Smooth elliptical/circular frustum along X axis with per-vertex smooth normals (for fuselages, radomes, nacelles!)
    addFrustumX(x1, y1, z1, ry1, rz1, x2, y2, z2, ry2, rz2, col, segs = 14, capStart = false, capEnd = false) {
      const [r, g, b, a = 1] = col;
      const dx = x2 - x1;
      const slopeY = Math.abs(dx) > 0.01 ? -(ry2 - ry1) / dx : 0;
      for (let i = 0; i < segs; i++) {
        const th1 = (i / segs) * Math.PI * 2;
        const th2 = ((i + 1) / segs) * Math.PI * 2;
        const c1 = Math.cos(th1);
        const s1 = Math.sin(th1);
        const c2 = Math.cos(th2);
        const s2 = Math.sin(th2);

        const p1 = [x1, y1 + s1 * ry1, z1 + c1 * rz1];
        const p2 = [x1, y1 + s2 * ry1, z1 + c2 * rz1];
        const p3 = [x2, y2 + s2 * ry2, z2 + c2 * rz2];
        const p4 = [x2, y2 + s1 * ry2, z2 + c1 * rz2];

        const n1Len = Math.max(0.001, Math.hypot(slopeY, s1, c1));
        const n2Len = Math.max(0.001, Math.hypot(slopeY, s2, c2));
        const n1 = [slopeY / n1Len, s1 / n1Len, c1 / n1Len];
        const n2 = [slopeY / n2Len, s2 / n2Len, c2 / n2Len];

        this.pushVert(p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], r, g, b, a, 0, 0);
        this.pushVert(p2[0], p2[1], p2[2], n2[0], n2[1], n2[2], r, g, b, a, 0, 0);
        this.pushVert(p3[0], p3[1], p3[2], n2[0], n2[1], n2[2], r, g, b, a, 0, 0);

        this.pushVert(p1[0], p1[1], p1[2], n1[0], n1[1], n1[2], r, g, b, a, 0, 0);
        this.pushVert(p3[0], p3[1], p3[2], n2[0], n2[1], n2[2], r, g, b, a, 0, 0);
        this.pushVert(p4[0], p4[1], p4[2], n1[0], n1[1], n1[2], r, g, b, a, 0, 0);

        if (capStart && (ry1 > 0.01 || rz1 > 0.01)) {
          this.addTri([x1, y1, z1], p2, p1, [-1, 0, 0], col);
        }
        if (capEnd && (ry2 > 0.01 || rz2 > 0.01)) {
          this.addTri([x2, y2, z2], p4, p3, [1, 0, 0], col);
        }
      }
    }
    // Real 3D thick swept airfoil wing panel (upper camber, lower surface, leading/trailing edges & tip cap)
    addAirfoilWing(rxFront, rxRear, ry, rz, txFront, txRear, ty, tz, rootThick, tipThick, topCol, botCol) {
      const side = tz >= rz ? 1 : -1;
      const rTop = ry + rootThick * 0.58;
      const rBot = ry - rootThick * 0.42;
      const tTop = ty + tipThick * 0.58;
      const tBot = ty - tipThick * 0.42;

      const rLE = [rxFront, ry, rz];
      const tLE = [txFront, ty, tz];
      const rMidT = [rxFront * 0.65 + rxRear * 0.35, rTop, rz];
      const tMidT = [txFront * 0.65 + txRear * 0.35, tTop, tz];
      const rMidB = [rxFront * 0.65 + rxRear * 0.35, rBot, rz];
      const tMidB = [txFront * 0.65 + txRear * 0.35, tBot, tz];
      const rTE = [rxRear, ry - rootThick * 0.08, rz];
      const tTE = [txRear, ty - tipThick * 0.08, tz];

      if (side > 0) {
        this.addQuad(rLE, rMidT, tMidT, tLE, [0.25, 0.94, 0], topCol);
        this.addQuad(rMidT, rTE, tTE, tMidT, [-0.12, 0.98, 0], topCol);
        this.addQuad(tLE, tMidB, rMidB, rLE, [0.25, -0.94, 0], botCol);
        this.addQuad(tMidB, tTE, rTE, rMidB, [-0.12, -0.98, 0], botCol);
        this.addTri(tLE, tMidT, tTE, [0, 0, 1], topCol);
        this.addTri(tLE, tTE, tMidB, [0, 0, 1], botCol);
      } else {
        this.addQuad(tLE, tMidT, rMidT, rLE, [0.25, 0.94, 0], topCol);
        this.addQuad(tMidT, tTE, rTE, rMidT, [-0.12, 0.98, 0], topCol);
        this.addQuad(rLE, rMidB, tMidB, tLE, [0.25, -0.94, 0], botCol);
        this.addQuad(rMidB, rTE, tTE, tMidB, [-0.12, -0.98, 0], botCol);
        this.addTri(tLE, tTE, tMidT, [0, 0, -1], topCol);
        this.addTri(tLE, tMidB, tTE, [0, 0, -1], botCol);
      }
    }
    // 3D Vertical Stabilizer / Winglet Fin with aerodynamic thickness
    addFin3D(bxFront, bxRear, by, txFront, txRear, ty, bz, tz, halfThick, col, uv) {
      const q = uv ? [uv, uv, uv, uv] : undefined;
      const bLE = [bxFront, by, bz];
      const tLE = [txFront, ty, tz];
      const bMidR = [bxFront * 0.6 + bxRear * 0.4, by, bz + halfThick];
      const tMidR = [txFront * 0.6 + txRear * 0.4, ty, tz + halfThick * 0.65];
      const bMidL = [bxFront * 0.6 + bxRear * 0.4, by, bz - halfThick];
      const tMidL = [txFront * 0.6 + txRear * 0.4, ty, tz - halfThick * 0.65];
      const bTE = [bxRear, by, bz];
      const tTE = [txRear, ty, tz];

      this.addQuad(bLE, bMidR, tMidR, tLE, [0.35, 0.1, 0.92], col, q);
      this.addQuad(bMidR, bTE, tTE, tMidR, [-0.15, 0.1, 0.98], col, q);
      this.addQuad(tLE, tMidL, bMidL, bLE, [0.35, 0.1, -0.92], col, q);
      this.addQuad(tMidL, tTE, bTE, bMidL, [-0.15, 0.1, -0.98], col, q);
      this.addTri(tLE, tMidR, tTE, [0, 1, 0], col);
      this.addTri(tLE, tTE, tMidL, [0, 1, 0], col);
    }
    // Oleo landing gear strut + cylindrical dual/bogie rubber tires
    addLandingGearAssembly(x, yTop, yAxle, zCenter, wheelR, wheelW, twin, bogie) {
      const strutCol = [0.76, 0.80, 0.85, 1];
      const tireCol = [0.11, 0.12, 0.14, 1];
      const hubCol = [0.72, 0.75, 0.80, 1];
      this.addBox(x, (yTop + yAxle) * 0.5, zCenter, wheelR * 0.36, Math.max(0.2, yTop - yAxle), wheelR * 0.36, strutCol);

      const xOffsets = bogie ? [-wheelR * 1.15, wheelR * 1.15] : [0];
      const zOffsets = twin ? [-wheelW * 0.85, wheelW * 0.85] : [0];
      if (bogie) {
        this.addBox(x, yAxle, zCenter, wheelR * 2.5, wheelR * 0.28, wheelW * 0.5, strutCol);
      }
      xOffsets.forEach((ox) => {
        zOffsets.forEach((oz) => {
          const wz = zCenter + oz;
          const wx = x + ox;
          // Cylindrical rubber wheel along Z axis (approximated cleanly)
          const segs = 10;
          for (let i = 0; i < segs; i++) {
            const a1 = (i / segs) * Math.PI * 2;
            const a2 = ((i + 1) / segs) * Math.PI * 2;
            const py1 = yAxle + Math.sin(a1) * wheelR;
            const px1 = wx + Math.cos(a1) * wheelR;
            const py2 = yAxle + Math.sin(a2) * wheelR;
            const px2 = wx + Math.cos(a2) * wheelR;
            const hw = wheelW * 0.45;
            const n = [Math.cos(a1), Math.sin(a1), 0];
            this.addQuad([px1, py1, wz - hw], [px1, py1, wz + hw], [px2, py2, wz + hw], [px2, py2, wz - hw], n, tireCol);
            this.addTri([wx, yAxle, wz + hw], [px2, py2, wz + hw], [px1, py1, wz + hw], [0, 0, 1], i % 2 === 0 ? tireCol : hubCol);
            this.addTri([wx, yAxle, wz - hw], [px1, py1, wz - hw], [px2, py2, wz - hw], [0, 0, -1], i % 2 === 0 ? tireCol : hubCol);
          }
        });
      });
    }
    upload() {
      const data = new Float32Array(this.verts);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return { buf, count: data.length / 12 };
    }
  }

  function bindAndDrawMesh(mesh, modelMat, opts = {}) {
    if (!mesh || mesh.count === 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    const stride = 12 * 4;
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(loc.aNorm);
    gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(loc.aColor);
    gl.vertexAttribPointer(loc.aColor, 4, gl.FLOAT, false, stride, 6 * 4);
    gl.enableVertexAttribArray(loc.aUV);
    gl.vertexAttribPointer(loc.aUV, 2, gl.FLOAT, false, stride, 10 * 4);

    gl.uniformMatrix4fv(loc.uModel, false, modelMat);
    gl.uniform1f(loc.uUseTex, opts.tex ? 1.0 : 0.0);
    gl.uniform1f(loc.uUnlit, opts.unlit ? 1.0 : 0.0);
    gl.uniform1f(loc.uShadowAlpha, opts.shadowAlpha || 0.0);
    gl.uniform1f(loc.uReflectPass, opts.reflectPass ? 1.0 : 0.0);
    gl.uniform1f(loc.uFresnelR0, opts.fresnelR0 || 0.0);
    if (opts.tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, opts.tex);
      gl.uniform1i(loc.uTex, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function createRunwayTexture(leftName, rightName) {
    const tc = document.createElement('canvas');
    tc.width = 2048;
    tc.height = 512;
    const g = tc.getContext('2d');

    // Rich asphalt base with subtle longitudinal tone variation
    const baseGrad = g.createLinearGradient(0, 0, 0, tc.height);
    baseGrad.addColorStop(0, '#222830');
    baseGrad.addColorStop(0.5, '#2b323b');
    baseGrad.addColorStop(1, '#222830');
    g.fillStyle = baseGrad;
    g.fillRect(0, 0, tc.width, tc.height);

    // Subtle procedural asphalt aggregate grain & transverse pavement seams
    for (let i = 0; i < 4200; i++) {
      const gx = (i * 499) % tc.width;
      const gy = (i * 197 + Math.floor(i / 4) * 13) % tc.height;
      const bright = (i % 2 === 0);
      g.fillStyle = bright ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.055)';
      g.fillRect(gx, gy, 3 + (i % 5), 2);
    }
    g.strokeStyle = 'rgba(15, 18, 22, 0.22)';
    g.lineWidth = 1.5;
    for (let sx = 64; sx < tc.width; sx += 64) {
      g.beginPath();
      g.moveTo(sx, 16);
      g.lineTo(sx, tc.height - 16);
      g.stroke();
    }

    // Realistic dual-track rubber tire skid marks in both touchdown zones
    const gradL = g.createLinearGradient(135, 0, 620, 0);
    gradL.addColorStop(0, 'rgba(8,10,13,0)');
    gradL.addColorStop(0.32, 'rgba(8,10,13,0.58)');
    gradL.addColorStop(0.68, 'rgba(10,12,15,0.42)');
    gradL.addColorStop(1, 'rgba(8,10,13,0)');
    g.fillStyle = gradL;
    g.fillRect(135, 128, 485, 256);

    const gradR = g.createLinearGradient(tc.width - 620, 0, tc.width - 135, 0);
    gradR.addColorStop(0, 'rgba(8,10,13,0)');
    gradR.addColorStop(0.32, 'rgba(10,12,15,0.42)');
    gradR.addColorStop(0.68, 'rgba(8,10,13,0.58)');
    gradR.addColorStop(1, 'rgba(8,10,13,0)');
    g.fillStyle = gradR;
    g.fillRect(tc.width - 620, 128, 485, 256);

    // Crisp ICAO Runway Edge Lines
    g.fillStyle = '#e5ebf2';
    g.fillRect(10, 18, tc.width - 20, 10);
    g.fillRect(10, tc.height - 28, tc.width - 20, 10);

    // Threshold Piano Keys
    for (let i = 0; i < 10; i++) {
      const y = 48 + i * 42;
      if (i === 4 || i === 5) continue;
      g.fillRect(24, y, 56, 22);
      g.fillRect(tc.width - 80, y, 56, 22);
    }

    // Aiming Point Blocks & Touchdown Zone Bars
    g.fillRect(260, 92, 76, 66);
    g.fillRect(260, tc.height - 158, 76, 66);
    g.fillRect(tc.width - 336, 92, 76, 66);
    g.fillRect(tc.width - 336, tc.height - 158, 76, 66);

    [190, 365, 445].forEach((tx) => {
      g.fillRect(tx, 104, 34, 16);
      g.fillRect(tx, tc.height - 120, 34, 16);
      g.fillRect(tc.width - tx - 34, 104, 34, 16);
      g.fillRect(tc.width - tx - 34, tc.height - 120, 34, 16);
    });

    // Centerline Dashes
    for (let x = 195; x < tc.width - 215; x += 56) {
      g.fillRect(x, tc.height / 2 - 7, 34, 14);
    }

    // Runway Designators
    g.fillStyle = '#f8fafc';
    g.font = 'bold 84px Consolas, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    g.save();
    g.translate(128, tc.height / 2);
    g.rotate(Math.PI / 2);
    g.fillText(leftName, 0, 0);
    g.restore();

    // Teker koyma bölgesinde lastik izleri
    for (let i = 0; i < 260; i++) {
      const right = i % 2 === 1;
      const at = tc.width * (0.09 + Math.random() * 0.12);
      const len = tc.width * (0.008 + Math.random() * 0.03);
      const lane = (i % 4 < 2 ? -1 : 1) * tc.height * (0.07 + Math.random() * 0.07);
      g.fillStyle = `rgba(8, 9, 11, ${0.08 + Math.random() * 0.16})`;
      g.fillRect(right ? tc.width - at - len : at, tc.height / 2 + lane, len, Math.max(1, tc.height * 0.012));
    }

    g.save();
    g.translate(tc.width - 128, tc.height / 2);
    g.rotate(-Math.PI / 2);
    g.fillText(rightName, 0, 0);
    g.restore();

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // Enable Anisotropic Filtering if supported for razor-sharp grazing angles!
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
      || gl.getExtension('MOZ_EXT_texture_filter_anisotropic')
      || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (aniso) {
      const maxAniso = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
    }
    return tex;
  }

  const texRwy03L = createRunwayTexture('03L', '21R');
  const texRwy03R = createRunwayTexture('03R', '21L');

  // ============================================================================
  // STATIC 3D WORLD
  // ============================================================================
  const terrainBuilder = new MeshBuilder();
  const pavementBuilder = new MeshBuilder();
  const buildingsBuilder = new MeshBuilder();
  const worldLightsBuilder = new MeshBuilder();
  const skyDomeBuilder = new MeshBuilder();

  (function buildSkyDome() {
    const R = 34000;
    const rings = 14;
    const sectors = 28;
    function skyCol(elevSin) {
      if (elevSin < 0) return [0.72, 0.77, 0.80, 1];
      const t = Math.pow(elevSin, 0.55);
      return [0.80 * (1 - t) + 0.12 * t, 0.85 * (1 - t) + 0.34 * t, 0.90 * (1 - t) + 0.70 * t, 1];
    }
    for (let r = 0; r < rings; r++) {
      const phi1 = -0.15 + (r / rings) * (Math.PI * 0.65);
      const phi2 = -0.15 + ((r + 1) / rings) * (Math.PI * 0.65);
      const y1 = Math.sin(phi1) * R;
      const y2 = Math.sin(phi2) * R;
      const rad1 = Math.cos(phi1) * R;
      const rad2 = Math.cos(phi2) * R;
      const c1 = skyCol(Math.max(0, Math.sin(phi1)));
      const c2 = skyCol(Math.max(0, Math.sin(phi2)));

      for (let s = 0; s < sectors; s++) {
        const th1 = (s / sectors) * Math.PI * 2;
        const th2 = ((s + 1) / sectors) * Math.PI * 2;
        const p1 = [Math.cos(th1) * rad1, y1, Math.sin(th1) * rad1];
        const p2 = [Math.cos(th2) * rad1, y1, Math.sin(th2) * rad1];
        const p3 = [Math.cos(th2) * rad2, y2, Math.sin(th2) * rad2];
        const p4 = [Math.cos(th1) * rad2, y2, Math.sin(th1) * rad2];

        skyDomeBuilder.pushVert(p1[0], p1[1], p1[2], 0, 1, 0, c1[0], c1[1], c1[2], 1, 0, 0);
        skyDomeBuilder.pushVert(p2[0], p2[1], p2[2], 0, 1, 0, c1[0], c1[1], c1[2], 1, 0, 0);
        skyDomeBuilder.pushVert(p3[0], p3[1], p3[2], 0, 1, 0, c2[0], c2[1], c2[2], 1, 0, 0);

        skyDomeBuilder.pushVert(p1[0], p1[1], p1[2], 0, 1, 0, c1[0], c1[1], c1[2], 1, 0, 0);
        skyDomeBuilder.pushVert(p3[0], p3[1], p3[2], 0, 1, 0, c2[0], c2[1], c2[2], 1, 0, 0);
        skyDomeBuilder.pushVert(p4[0], p4[1], p4[2], 0, 1, 0, c2[0], c2[1], c2[2], 1, 0, 0);
      }
    }
  })();

  terrainBuilder.addQuad([-30000, -0.2, -30000], [-30000, -0.2, 30000], [30000, -0.2, 30000], [30000, -0.2, -30000], [0, 1, 0], [0.23, 0.43, 0.13, 1]);
  terrainBuilder.addQuad([-2500, 0.0, -750], [-2500, 0.0, 920], [2500, 0.0, 920], [2500, 0.0, -750], [0, 1, 0], [0.23, 0.43, 0.13, 1]);

  const PORTRAIT_ANGLE = Math.PI - 0.17; // kuleden batıya bakınca, apron tarafına doğru
  // Dağlar: üç opak katman, sivri sırtlar (kaya dokusu shader'da)
  function mountainRange(radius, base, amp, seed, foot, body, snowy, hill) {
    const N = 720;
    const ridgeHeight = (i) => {
      const a = (i / N) * Math.PI * 2;
      const big = 1 - Math.abs(Math.sin(a * 7 + seed + 0.8 * Math.sin(a * 3 + seed)));
      const mid = 1 - Math.abs(Math.sin(a * 17 + seed * 2.3));
      const jag = 1 - Math.abs(Math.sin(a * 43 + seed * 3.1));
      const tiny = Math.sin(a * 89 + seed) * 0.6 + Math.sin(a * 151 + seed * 5) * 0.4;
      return base + amp * (0.62 * Math.pow(big, 1.6) * (0.7 + 0.3 * Math.sin(a * 2 + seed)) + 0.24 * mid + 0.11 * jag + 0.03 * tiny);
    };
    // 0..1: portre tepesinin ağırlığı (yalnızca yakın sıra)
    const hillAt = (i) => {
      if (!hill) return 0;
      const d = (i / N) * Math.PI * 2 - PORTRAIT_ANGLE;
      return Math.exp(-Math.pow(Math.atan2(Math.sin(d), Math.cos(d)) / 0.11, 4));
    };
    const height = (i) => {
      const w = hillAt(i), ridge = ridgeHeight(i);
      const a = (i / N) * Math.PI * 2;
      const rough = 70 * Math.sin(a * 131) + 45 * Math.sin(a * 277 + 1);
      return ridge + w * Math.max(0, 2650 + ridge * 0.35 + rough - ridge);
    };
    const column = (i) => {
      const a = (i / N) * Math.PI * 2, h = height(i);
      const w = hillAt(i), soil = [0.50, 0.41, 0.29];
      const mix = (c) => c.map((v, k) => v + (soil[k] - v) * Math.min(1, w * 1.4));
      return [[0, 0, mix(foot)], [h * 0.3, 0.3, mix(body)], [h, 1, mix(body)]]
        .map(([y, t, c]) => [Math.cos(a) * radius, y, Math.sin(a) * radius, c, t]);
    };
    const v = (p) => terrainBuilder.pushVert(p[0], p[1], p[2], 0, 1, 0, p[3][0], p[3][1], p[3][2], 1, p[4], snowy ? 2 : 1);
    for (let i = 0; i < N; i++) {
      const A = column(i), B = column(i + 1);
      for (let k = 0; k < 2; k++) [A[k], B[k], B[k + 1], A[k], B[k + 1], A[k + 1]].forEach(v);
    }
  }
  mountainRange(25500, 750, 3300, 1.3, [0.40, 0.49, 0.60], [0.22, 0.29, 0.40], true);
  mountainRange(23000, 380, 2000, 4.1, [0.30, 0.38, 0.45], [0.19, 0.24, 0.29], true);
  mountainRange(20500, 160, 620, 2.6, [0.24, 0.32, 0.25], [0.13, 0.21, 0.16], false, true);

  let cloudTex = null;
  const cloudImg = new Image();
  cloudImg.onload = () => { cloudTex = uploadCanvasTexture(cloudImg); };
  cloudImg.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAgAAAAEACAYAAADFkM5nAACCPElEQVR42u29Z5ckyZGeayFSlmw9PQrAYhWW5CUv//+voDhcXuxioUa0Kp0y1P0QbqinbTxLdYnITPNz8lTLqsyIcDf1iqRpGvHly5cvX758bddK/RL48uXLly9fngD48uXLly9fvjwB8OXLly9fvnx5AuDLly9fvnz58gTAly9fvnz58uUJgC9fvnz58uXLEwBfvnz58uXLlycAvnz58uXLly9PAHz58uXLly9fngD48uXLly9fvjwB8OXLly9fvnx5AuDLly9fvnz58gTAly9fvnz58uUJgC9fvnz58uXLEwBfvnz58uXLlycAvnz58uXLl69frNwvwd9Wgl83fjl8+fLly5cnAJsf+BNpuyGJiNTh5UmAL1++fPnyBGCDg38argMTgFJEKk8CfPny5cuXJwCysRiIXET6IpKFP9PA710AX758+fLlCcCGBv8sXIMcCUBj8AC+fPny5cuXJwCymSOALLw8+Pvy5cuXL6cBbhkI0NH/vnz58uXLOwAbnvQkoeLXXzdA/+vLly9fvnw9Pg1bvCDzBOAhEf852v5MACpx9L8vX758PRUNm8Ffgdh+HnsCcC+Vf19EBiIyDJ89kZbytwT1rwhfvQvwdAeCb3hfvrajIEtFpGeo2BLO3yKcy+zK+rnsCcCdEf8DERmLyE5IBmoRmZvgX/pD9qQHQoKsn9m/KzX68rU5FX8WAn8/FGSD8HvFpRWhMJvjXC79fPYE4EuTAH3o+iHoL0NAqbzyf9KVoQoQjGQac3A0K16+fPnqfvDnGTxGQTYKSUCG6n8mItOQBCzC72eeBHgCcJfVQOWvQJApEfj9oXq65KwXDoA+RjO60RPgNWqD17CHQeNdAl++Ohn8c3Rhd0VkP7x2w5/p3q9CwJ/iNcG54Ge1JwC3Dv76UEn4dS/8+TIkBP5APd3B0AsVwF74mkUSAO0O1KY9uMC/s10Bv6e+fElnOnyDsMcPReRZeB2GJGAnnAM6lp2EhKAHjZY5BNt8eQLwC+pIc00CsMRXfZBK1/7vxMGwLyIvwwGRI9A36BBo8jaXthV4EQ6KOZK4xkFDvnxJFzt8OyLyXEReiciL8OvnIQnYDWdBISLnKAKW6P758gTgF4Cx5IZVX4NWf2nEf3yO/LReDONQDbwOh0E/3I/SzA6bcEBMQ/DvQc9hZpIAPzB8+Xr6wkw7fEMk+V8hAXgZfr0b9vE87P+FiJyhcztHAedn9RYnAAk4/DEev+0E2F9bVLk/TE9/LwfhADgMh8JALrszBABq9yYHHqBa0cXx++rL19OIrKXmz4bY3y9Dov8KrxehO5CExL4SkePwe034z02S72tLEwCi+ZU20iAIkEdeX+Hq5wGie8hgMjQEY5rEODX28VLgoE0KnNHhy9fj0foS8Pkzo7g6krbD9yIkAK9E5G3oBLwKfzcMe7sXkoBB+B7sAMy9A+AJAINGjgQgJiRT+3x/LRaBfQvcqxKJQBqxadbnQJOBuRkJ+fLl62GCveX05+Dz97FnNQHg7F/HAF+HX++G/68MLdUESAwl2C3aPQH4bNbfRHjiuQkCtnr01U12xoWInIQ/7yF5a9AZYEVQGIqgdhCWYAv4/fbl6/6LrhzFl/6ZCvoMDXo/C3/2DC1/HQG8lHYsoNX+wrB9nO7nCcDKoFFCSjLBg6J/JhFqmAeF7lX+pbSzvdPwPC7kcwRwDe5wH52BQi5lm3nfM4iJeCfAly+5t9HrIFTzKtzTR9vfvnp4DUKgfy1t6/9tSAD2IcvO7m0hl0yfhQH3+vIE4DOwH/WjGfwTBARmkpXf9s4lAcvQAUjCplfwzyL8vYKIqBRWGWGnKqIx7oeGL1/3x9bhLP8Z1PsSg78RuUT+900C8JWIvMH/tx3bAt3AE2mZADOj9eFryzEADVr6iWn/p3hoY3MrX927l6W0SN86fBWj2KhiP0NgAayD4xIjAz8kfPmSe1fx0wRAK/g9dOVqgPVqiHsNkACo+M++Cf4802fSMgDei8iHkARMnQLoCcCqJCAxFBRW/u4stz5jAL2fqWFw6IyRVs1NRA54ucI9zJcvX/eXAByEDsAbJAANRnmzsCd1bKe4gD25VPrsm2LNJgCnIvJJRI5MB8DPck8AVtL5GEi0SnTZyPVJAmxC1xhw3xAywQL3xgJJQWUkhD0J8OXr/rQ6xqF6PwyvPflcUj2Hiuco/Ntx+PU4JA8DE/hjxYBKAVPl00e3ngDcyOynMW3ixGdHa8XusGpiiiJW17AcCUApbdsxCQeQuLGTL1/yEDK+I2lxOHsw7xlDoTPB3kvDv3kegv4O/v/oCmnfxHT/XM/DE4A7BZEmQgP0oLC+ks9E9+dm5NOEJCB1kSdfvh4k+A9DEN/FXL9n9DlSo8lxIC3N7zkAvIPwvXpXYLIcr+UJwL12AxLTZvYlaykSNIfaWIKWf2Esnf0e+/J1f8h/2veOocdBo60G8aQX/q0K/jyD019mVAJXndu172VPAO6rG7BK899mmndBjycrHAn9wb3f4K8MgQmQwylmhouII6AvWWu1Od9P3Zn775jgr/syQzLQYFT3DNX/Hub+V1X3dGxdAPXv+9kTgHsBCa7yFLBmQs0dTImSSAbrfvT3w/IoQuBfmOohMcChJcB/vta36kzNeKfxOfCTtv53w4uCPZp0C7T/WfmrTsAetDuSWyT7BP958PcE4MHaWz1TScoNkwArP5ubtnQJHrsfXF+eBOjhYHXI7bjHr/X6VvXck7nZl0vvBDz6vcrBvFHqXhIBW6tM9xgiQbHK/6aS4FNpaX9Lr/49AXhIN8HMHDTVigd11QNMAwy60Wkbawp+rAcm+aIxwCqfcXH737UCciYRJU9r6jSM+D74XPhp7lkOUF+Oc5P23TtIFPbkEvXfvwUNuzHJno/yPAF48Ac81rJvVmyCPAImzKCNPTCH1gzt69oD1YOMc/w6rl9ASSKeHKmpJAeQly0hDuXI8KfBARC4p2JAh3Jp5bsPT4CBSeC+xORN1vSerxWGJd9yzrlWIlUEcJLigR7KJd+Vh9IQGTDnYyUy5jpCRfTg5Uu2fMYs6KT1YCU7MJWjt/67ZQa0L62m/9fh6w46qanprModFEHLNdb9TyPYsqbLYMZ8S4O/9Ze21pPMdvfR0lLFKxWdGeLvEgNWSpA0NKbN5UmAr21MuHlANib4j1A5NqB3lp44P+k5WaJQ6kvb5n8u7az/AP4cyYoE77Z+IOfSggCXazY6JXOij+KPY43OeRlscwLQmCwtNo8cQcN6IJeiM4vwa6XJUA5zjgMrQTXTwMLYMQG+tlHhMQPIL4sAzTKYyhQA0m4rjiY148rH6oY0xmmzhMPfCPK+fTMevevSseknEXknrQfAZM30/3WMtYOuiMaLCTBhlScA3dIIaCItnB44rWMT5FnB6MwyN1aYdWSW1fgc05c4r5xe8ppkD9FFK0IVODOdum0FK6crRHIeYzzKDkxi3g+letMvUPDThO9ERH4Skb9K6wQ4XbMEIEGCpLiIOjzHTVfFynLx6kSMg6BSWvbCjSQHtsG/FdAAs3CDkxVgw8fO4H356hoAsAdDmIPw64EB0DbSdtCqUDVlsp1Js5W/TgxW6TECidVf0DNvKSIX0jr2iVzKApO+mdziZxTh+70Xkb+IyA/S2gEv1ijxs/FDcWM1nukMSZInAB1DbKYrHK+ehcOKCP8+Kv0UZkOJydx7xpzGvax9bWvlTzMZ5Yrvo3vGuX8SDsw+ZqmJ+2D8QijpIY1ymogZTx2C/2mo1JehSNqBWNAY9+y6+6Yjhgtp2/5/EpE/hl9PMHZYx5FNhq5wZjon4iOA7mVtaeSQegmgC9uTJYK5CtRQuCIJB5tghraMcJ99+dqW4D/A3jowALIMwUX3UQb6Ldk027R3LC6JtOTqEfARxADoGXYeAvS5tK36MUx/XkH9b4R7m16h+qfB/99F5F9DAnC0ZtX/qvHJWsgY52528bcWfh9zf00C9KEeIqAzI16IyJkRrshBDawAAilc0czXlu6vAcB+u6H61wQgQeW/NJ201MyXmy0Tv6oifPwElruCc6l+oBGAApsvws88w78ZhmTurbS0wDeQAT4M99tiA2rIe78Pwf9/hwTgh5BclGvMLCvhk8AxStJFPYvcna7+BkDq45BSA4yD8DCPDGNAQFuR8NXKmAoe9Cr8GwcB+to2TX9W8j1jCzvE/1m4VsYvkoDKqI5anjmDa3mPxUWN82sRgnIWzjKqm46kHQksUOAU6IL2I34reiZ+CBX//w2vP0nLAlisMeizgnNpg2vIe1h1SbY83+Lg38e8fwg1q1HkkBphA2pbaxn+/QxJQw+HnYQHIQ3/JhVfvmRrcTb2ZQ1/yJleOmbmb4E4kV9qlKQrWAL3ec30fszkEvzHqjaVtt3fD12dHXRQDyMqqBU6CR+lBfz9XkT+Lfz6ExRUZc3Ny+ZgjNVgCPRxf6oufNZ8i2eT/fDQ7sOvOjE8ZYvu7AMPoNmuigEJMt8e7GsbadtmuXcAfMl2CskU8vksWV+p0c+YhtcCwinb3g1oDPo/g1kPwZMPoS9SAds0N+eXVvhq3zsLr4URcSpQDJ1K2/b/IVT//y4ifw4JwWRD3P8q6L3kuFcjYM1mSBJqTwAeV//f8pJVhKRnuPqVUcHK0BFIII2p3OYBvl8v/N/TcKM/3oEi48vXJgR/3WsM8BcheGjbehqS5DNYPxfySxT6tl/H1LzkkamAiUG7L6DeN4Jw2mn4qmdsjcr/ryHo/zn8+kO47/M17vqkBu2fRBxnJdzHOTop9VNjwvItm0nKCpCRDcwVMttF+L3ymJkAzABsaqCQlSNzHm85nWkdE0Rna9zPdbR0Mm0pX4T9MAM+5hSBoDCB3zsAvzSaYfX/kElSLEBp12YiLWc/QbVfYfZ9Cj78VNo2/0+hC/BJWvGfs/AcrKvaY4KRMv0sxtC66CEBuACA/MlHXfmW2f8mqOaTyAZrDH1vAeR+D+3+FEF+gk4BjYPkjuIYvp42QRTj+uiJwN1c/xKjjrYL3wxBck2pVFaBfu3j82VBi5lI/ccMJMQHNAAKniKR+yQtI2AMobRZ+HcLnK8LQ5NeV5ErfcZHEJI7QEFYQ92yMyJX+YaDjiTiUEUGQG7a/TX+3ma0HBnkmPPPoWWdRfwF/BDr9soiDmbNmruSPSW2hij1LAR9pYq9CofiAHNhtplte9s7AL9MAhqjOvpUcskV3pMmcWchATiRtrWveg87RkwthXlasWaSv6tA5Uxyd6UFQh6GZCCFgdx5l1wu8w1qOSYrKv7EqDPR5Gc/3CBBJppCx5lttQyJQ8+4A5Zoe1XGzawxJih5l2ggXvn/7ZnoYz/UBqxW+aW6VRKQ45nflVYo5ltpueL74e9UCKaHPTvBPmpke2f/V1Xe9ux4ykBSm+6EggEnIdCdGEG1scFZ1RsA9LTeMXuo/rUDoIyAi64VF/kGSPimkXZM31R0FVryu9LaWapqlbbyzxDILe2mB+OfPoI/EcxL8FxL0GAyJBzUDSg9sDz482Hn+c0VMrUjMEEqoJ5rT9hurfrXx545CPtN1eL2w54qgJkhCNeD/+1n8l14P3XEQbDEGGgAVHxpguAm+FxoB2DPqCH2DJ2z7BLYMV9j0AWFdxKD7B8aT+ZFuPB5OIy+kVa1SsF7Fzj4K5hbaMt/x7iYsVKkNeYUN7kEXWY/HH6C6miy5qIX66ChnkQsoBtj6sT7PMBzkJoWpa+rg/8Q4lk7uJ77IvLa/HmKRHoAf42JweC4FsD6dShqnKkZdFQGKKimoVNQbEgHIAcbbA+ssCSSFHHMnD21HkC+xraiI4OwF1Dz9IHLUM3NkAC8DUnAbrgpx0bJagdtHJW13IMrYIbWfh7pNlRGAGI//J7/tjbYA1/36++Q47moI6jyDIleH4ljtiIB8Fn06gOwH57xN9K2+V9hvwxhrrVnbLVzIKTPoK8xM2wAv+6ydlz4BUY8PdAGczBBFmvaBU0jY2WayA0RI2agSy6hFTM04M3aE4DbifjsYq7ELkBu2opKQZmEG/ciVCTaAViC0qc4gH1pW5ZfhddzAFmyFa1m66FdYQSgh6AY0MzMq8t7Z3vkEf6tFVMR3JcBOkk8rPoRoJKPbOLduGFIlL8XkX8Wkd/AQ4PXNTXiMg0S7xxg2gscmJ4ArG8SMDOAv2nYb8qeWq5hYp2awmEnBP3nIfF9Hv5OMS7n4esMY8W+ccIU7wDcvspjy4UXsw9DnwFm7oq+fBWSAEVoFuBn6iz/eUgQvgr//tDQ++QarrN1DUyM98AAo4Qi4vzlB97qWX6z4nlgFd8z1T+R5qWhdQ6Mpzkd6lJUpAvvAly5F/fDfvl7EfldSKAHZhRT4XoWCBILdF4WoASWfr1lnccBSv1LALQeghJXrGnwV0OrXXS+vpe2q3yAjtYpwJCLFaJK4gmA3BkEwxuyg7GA3hg18VH+aWH4mXpA0aq0CgmAvg6g85+ueC+NMbtYYJxgQYFEjY5wKMYSgG0OOIlhczDRaiIBSAE4u6baZDemwKFjGR19AyDVn9WJTH0NRgAjWMO+CYlzH3x10m2XxmhmgntWb7n6n2yokuEMDI/OCOHcodu1G57tt9J2kl+gW/wy7AOCwqdwOGRHsXgi+uZaJwB8oFREogkX/TUqew0EQyNUMQsHzR5avcQV7IWfcwiK4PAGAaA24kEX6CgU6AKovaf6aOssdAIXrVQ+95W2XOhmC1HlGegzS9PG78O++TkMShIE/cpYmxZGrrOPToB7NsitNBSIgN4FKHaIPbbKL133L824Mk+2Nk5gKzPjz2oNE4A8PNvPQqX/WxH5VYg7z8J5vhue97NQ9QvOLBVvYuwqnjrRzddUDENnSKMQrPsh+H8fsrNdKFBpu2kXNDxt99oqZidck30ADFl9JisU40q0NlXz+mP4dSmf+wUoKDDHIZliPpQb9GhpwILVFlRGiUHW9ow9aR2pPJXauYvKMzWdgznwIEuA/dgBSM09dSDa1cGfttn7GKHE1BWtVkcTsbnNjJqgX/f1p8j1I8Jr66QBoAXiQaj0v5cW5/Kb0O16BoE4/UwD09GiiuMCzDTvAMjtZ0sFDvJFeNh20X7cNSCuPgJuLZ+bM5QINgnmmWMcUgUSkJhi3BJWl6qC9aO0MyAJDw4pMYmhRNUAzAzN/LqAicTcgKM2/fDoo5rMDYWvj+u5C1fHEQ4da8SxADBH58y1GTfYWfXcWJv6+hxsexj23UsjfZpc8/8b3JMlumO5+2ZsnOsqsTm6fwsj1tZ0+HPomPm1iHwnraiV4sNehj0wwueaYg80BvhadInhkq8xwlQv5MJUciPw8sUc8CMDCpsjWysQpMfI4Er8+z46CBxJLENgORWRI3QAzjHvF3QZlJ0wxPeZw3BoYLQGypDsHIXk4hSfu9lwlb4BADcjtOoJ3huYKt6CAYnN2IUo0wTPUG3m1HSvWzoA8Mrq/3k4BHexb67r5JVy6Qw4wz7cCXtgGsF8+FovkbbMjNh6xm9l2fExgH6GsbQd5m9D1f89qK4Us0rDWdI3o1yOAZamqPAEQL7MHGOOF+V3+RCmEBvh/6Wj1gCAsp6p/gsEEvJAmUicI/gfhd/PUVnq4bYPR8E5AlYR3uOeERzSDsFp6Crow3W6oUhpzv+HIai8CJ2dF+jOEOmf4HnuGVfGxHRQ5tiEk3Adj4HDKIFEv1hTtPJjHPCZEcoaRUB/12FmltiHyiJQeuwSibHTL9dv5p8hIadomxZN/LuygwqHFLjS1v9vpJ39fyuXSrIDo+9SRka4Fre26Ir+S74hghNKtTgCwC8zN6dvZF2XRpNawmHEoFsYL+4Ec54cN3YeAolW/iegvwzAMHhmHLKW4f0eIgGgilof3YIz+BYQENhskJZAElHVUuGmX0srMnNoRiclDhAd8+zhGotJFOlEdhau7wLyzMQJcNziI4DVokuZcafjbHeVzbLe651QTQ1xoNYGJe2KmevV8iejhjgnK+GedtgpNQXA+KW0wL/vpR0BvAWmi58vjdjJLw0TrOiS+Fu+AXKvOj9Xr+m+QXhbQRiBEhwPsSEcmxKjZZ0ikbA2sVS9Og5JiIL/RkYo4kU47MbgPU/CwbdE8BtEfAeGcjlfmpqux6ZQptJIa1k336/DBjzANSkMG6SHxIEJQBmhZ85CsjYPXwWJwLlhcbDzY6ma2+r4GNN/X5qZfgwLkJj7nIV7ugj7Y4CO2gTVkngSsBZ7dxzu6xAjgB5iTSOr/Tm6On5Umt8biP0MI6JjDYqIielm8eUJwD3MlyjkotrTH5B9Do2+uxVfSEzFyQxtjhsnoDPVpoIRGAIxcCxwfYcISvtyCVbL4DuQ4WdROY2ywz24Te0b85pNUvLrGz/t5+DdvoWbXAX3sQXu0xgytJnRKC/Rej4PX8eYTZLCacGWqQGosfuyTXNqsiqW6JhcmMRpuUI7g9X/GPu3gi7GsYi8A97FxwDrBQzdB6MqjYDhyo7bbSeG9vcKgX8XcSeTz7VKSiSvx9J2gidGZbZT0u/5Gs4dMxz0++Bf9iA4McF8fFUrkgc67X+XACAVxtGqibhfVcABzHGTcwOEITiNmvONmRslZk5aQUZzbh6gZoPtZGmxuWtAgCmuTc/4LvRN8sTr1Me9KY0UMDfwzMzpmCjSZKpE8rFtSQAPu5PQgdsPB+ZF+PXgCkQ/9dT1+u2E//8mvA6AK/Ala6ULsWc08Zc4w5YYxXUtCUhM+1+l41/BPVYMI0nQkZyEvfAxJAHnkfNEPAG4uyjMAPPCF2jNvACALjM35qqqU8yIIIeKnAbexqjKlUbHPNbeqc3/EYOKzY0eemPAZuxITMIh+zFURsdrrKV9U3BnaRIiKytaRNrN2QoJ4cQ8S5w/spOUmKSuicw3h7h3C6M02GyhzKtiX4YQZHoZns+BqZB4nxOjsaH3emi81HPxtS7dO57TWqBpgj4xKoCdDYomATiEwNwAncIKbLAezqhJOJ9jwb9zRcI6bK4ch8suZkwHITP7xogxjAEmuinAJDGBQ0FoFW44KRyKIZhGVP8qI/4wR+WeGGBMjcqzMt0FbXGfish7aRkA76TFGByFhGC+QZUn28pTzICn2FSCTbjEgZKDWXGTYEz3rR6em0GEk2wBS5nBj2w6X30ViI8A3AEEmY7CvdozxkqpubapkUZdmqQvNQmCszDWo+rfgyveAc65XrjHJ4YBUncYAzCEFbz6yszBChsYbX8VqDs3YmOdfYbzNbIafQmlt125RIerKMOB4YHv3nFGToczIpqX0A3QjE9xB5/CTSdameOEqdEZUC2ACuCzORKBFBXWJxH5s4j8h4j8LC1yfY7qd5OAUTU6HqqYqNoHg3Ade8bUR5HkCTZkA8Gn5Bo/iQxjGYv1SFag3BPDUW82HNltE6dmxRjg2NyvGvbaFg9AgOYcdMtZeMadgrk+PhC7wOqoOM5zJIGq8bAIz0hmxqldTmyoDkrPlhzFhz7LE+BglibR7Wx13fXsUq1G1WxhB7OZb6WlZbzBw5Yad7i7qIqxNcw2v0r9Crj5fwmBOVaRU+yiNlbFOdr8mQkqdfheZ6Hq/6uI/CBtq3VmqtxNOhwbBPYLzJV3wt/vQYyJwb9n3P4KbMrMjATsr9OI6RBHAFmE3lPiQCg31LiGo7fU+HBUhk47Dc/qJ7TuleFyEfbv2LACeE2p6nkuLZvn3ZYIXq076G8czuXvpKXpvoIolI5jS3RMdzFG67IKYGJcLOewb0/QiSS4UYXgzoANSiIjSU8AbiHBuIO54iu0ZF7JJTjjhVyiTiXCNb1r8mHn9RMcVEXIZv8sbXv+GHS02HysZ0BnqekWFAZIeBYOwr+Gr0foJGzyYdiYUcCJtCOQxijNqUJXGr5yRKMdmqHxb4jhApqIlXOM99/g7yQi9LGptC5rxmS7ABU0FT5CcOvcoKAPjLcGuwtsnX4Me+qH8Mw7A6D7ErmvQgLwK5zFPXN/l5HzL1kTtotiFoboAKfoECRIAD6ZYlC6Pl+XNZj9H2CmtAtwxgE430MT7O8j67JZ4CzcXJ35H4XgTOOfOmIwtBfJfMlj187CkfGQ/jF0GD5CqGabKiErtVwbZTEBb3xmAH6Z2aCJaf/XRvOf1D+qSVrL5zLyPZoNBXVZBbdG4mZYRbh+KSp6BUA1GHP1cR/o86A/qwh74EeMu5Ze/Xee9/8sFGOKxeqbJJkg6nVJmGtzPs+h7NozrC49V2Y4v2frYCSWd3y2tAPu/C644QeQYhwaR7H7rEIrY8lL1z/Oe2YRwZh+eJ9vpMUqvEAGuUSVdByyxg/h0PsZFBJ6Ciy3SAglNaj7ISxjczOTL82YpjBS0KmhVhKgOcM9OA4BZ2bAaGxZE7Feb/D8f5XKX3rFYaldqxIdMjF4mR66aodI5vXn6LP+PuyJ6QapXG6azr+l6e4ZF9YKWKULg4yfdzwRIMV3AjDyCHEpBuamNgYtfzubBOQdbi2NIJO7h2RAbV8PDdc0eQAq2iJymA3MXLSJbI48bAbVj/51aJPl+J6zUO1o0H8XKp8fwgF4YpSk6i2UFe0ZetnYzPR5P3IjADVcIUTTgIpE9caTFdTKZoX406YG/9R0UpIV18FiKWjw0yBIqMjVDuhhzyBmtY8RW4qxz7lLAHdWo6MPJ0iewz1jYqZJ4ftwrunZdtZxCjMTgBlec2BZWJAUK2JIaQpITwBuqSb1LFTRO2ilPwtJwD5sf+8rAWhMdThDRZiG91Ai06PmNQVoxqHq/62I/C58fRne5wWMg96h3fkhvN6ZeX+9xYcgDTm0wuAz28eI6AAJ465RApSIiVNh1BtnV8j+rgqGm9z6zw0jokaQ7pkkoIn4bOhIKw2/3wWeZyyfU2JzCG2psuDCZ/+dbfnv4nx+CYOzzKijqijOD3KJ6/hoNAFkDTRJWNU3pvBITEdQugz663oCoIe9VvrP4f42QheAKNPePbf+ayMHvIDQzAigEFrRaoKiqPFXIvJPIvL/iMi/SAuQ2Q3/70RaYN+fAfDTiv8MXvXb7kFvg06Oa64H0ghjoUOjGJhf81zU2NxW9CddUQ2LbDblzxq00GiqQdDOjSxyEbF2ZSI9wEinitArEzNiWzryv5OJ4RBFGF87CIaNEYlSDZMfQ4FzsQbJne1wkf1CxdE0Il7WRMZniQF9ewJwjfgCW/2UgFXBljHmMffd/i/By58DhERN/tzMqXfQytwVkb8Tkf8aXr8NnyOBcdE7aXn9f4Sy30VEHnPbg39pNpYdEw0MPqB/g8Bv8R3NCh/z1GiZy5ZUpEmE8y/GAnhHPvdQUCxFg73SN6ZWuXmlOFwbGDFNPQHoZGLYQ+t/1/iaDBFLKlP9E9d0bvw1un4GicEOJeb5TSK4IDFCVonrANwe/EdVqV0cOENjk/sQs3+d+0zD13pFC7g0PgHajXgl7dz/76Wd/b8O77sMG6DC5ngfsuIzw3f2g+9zdUDKIicRyV/ab/aQGF7lQ38Vv5yt8NRo/W8y+K8x7cxqBS12F2qbFeagSn3qG6+OHewPXtMSKpsn4FA79a9bwT9HQjeElskYCpqZmf2fQ7r80xoGfyvjzmuQX2NznZozx1kAdzD96Rv3uz08bPkDBP/GyPdal7nEVKY0tKhRHb2Ac9QOglEVMVKZYt5ZeuBfSb/UpKyPANNDG39mKEerQGwxvYXKsAPszFtW0Jg27V41EZMp66JZRyrC0lzvHtQurYlTz5jDTML3m0s7Cvs5dMPmvhc6Ffx7wGuMkNwpHosjWcrinhtAZ7VmfiQLFB1Dk+w0RsfFMo+aCIvME4AbBmKtwgaYOVm0aXLPD3sTAXlVuJlyhTZ5Co+C55CmpXzw0rj7cW7k7c44BS2BNPBp+PsREqsSG5Qdgr6hDNoRj03eYuI2tdECqDdY9U9WtP3t/sgM3TIzh1xiAsUAVVMf500RgsIH8Kb/KC0m5mjDPC5kzWV+Bxi/DgHQfiWt8t+bcDaP4chaQzu/WsPihmJkFYq7kVGXbUynso7Ej06fF3kHL3qFTLEH45+Hov3FZl22VWkrQkX6H4b/Nw5/txc2xhBCQWV4cGqoCFYR5KivX/LPBSpzebhuNBghp79G0mWlkpMr2ntVhPZX4fBKjPDPpt+v5ooEYInxWA8H+xxUqCyi18CXCgWpeFYTkoA/hQTgZAtpr13ruiUG8T8yxjh70qL/v5XWjO0ACp3L8PU9EoM+JMxljcaPtfEMySPgvsaMF4uIuZt4AnA7/mVp2uo7GAH07xn136wwgaBZSWUsggfwh56juu+D7zyVtqV5Cu7oDB2BzBySfuD9coZWwRwmxfNQruDppxGE+iobWvu67rmQLU7WGlAn5wD8DY2ZVRUB+FUGU0ARLPW8OJGWIvZj+HM3AHoa9kdiuq870GzYQfWvtNsX0mKc9o0kroTE4NuQ1H1aYyVT2yG0bJkGAO8lsGNLAwp0IaAbHjIWTcn5032i/mv5papbbarzpVEja7A56HW9RBXUAO1/Gv79HroAdAVUYONyy/n+V9Ex2ZnZgbJWKZ8DMSkctEoEKDH2pTtAMdtnywPQaurkFMFbzPilZ3wZ+iaZprmK6jCohvqnNawUZQNa/bkBVXPmfSiXEr+7EHI6ADh7hFiShf/zVlo2VMzYaZ3YMNZELIloYDRGOfACaoeNgwDvDjzJ8fvMOLPdJ+hvaRDnWtGoUtwU1c0OHK/20PY6C68pQGZnSBD20cbuAeB4vi4PyxNQANmGH0KYaYo2dANnQNt+TlYE/51w//R7nUrbkqZ+gCdjq2myDOKJcU7MsX+YhBWwuZ5jv6gQ08Ttf5+M398zLI0MRY7O+99Ki28i1mkcocqqXspLGAT9Sdpu6GRNxmikvFJZdHgF1bhBLFkY4zDxBOB2M3iCiHK5fy4lv1eJ1nyFg20ilw5np+HfDeE+2McGmIMxUCALPMdsWoNTARW7gXmgKg8wnwX/EtVjHgGTleGAEoiRXCUMZZUmF7jXJ6ECPXUQ2o2SgNpUQWRtUD0tQ4LWQIL5FN4LiytcGH09nsrfCBX9CBLcByGgf4XKfzeizGldAl9LCxR8HYqdkzVJ8LRDewgXWorS9Y1HRkwVszZMAU8AbigDPFjBL32Ihz6BLvw5Dv45Dqjj8OCWePALAzJjN0Hbmudokc6hM7/AJsgw4ugZ5Og2B5jKzNvqiPe2Yi8SSELfBCOSIQnQA26CNvRx+L2zM66/R5wZpyuUBHngq1cAu2WF6190hvnRg9Pqnvm1ip29NJTsWMJNBtdLdEw/AAPV5epfBd3eiMj3oZPBMcjAjEuySCfEuoh6AnCH9n+2gqOc3HMnQDmrZ6gKz+Fepa2rHPNObfMPULmnZkNRMbA2mtI1Ms3d8P9n0ASothx0Ro5tbVC2OjLJw8GSm3l+ds2zYlUcn4fqRk2BOOOuI6MjD1SfX19KNQ8NpkKA1Vhgn006bggjW4Lp4P1pIswrHQMMgMWi3HZ2xR4boHugI4OLjoMBmQC8DsH/25AAHIDumKwABzcrwMYOAvwCVbLqASvjxlT9qsWvVeEMAKfE6JaXSFZ2jF50jrmnJgKF0ZXOYIc6ws+dGFzAtgYXCw7lczAIh0pjvOV7ZoafRoA8NgGgANQSydkxRjaWPuhB6/PqP0eAsI6ZNSiEMwBmHezXHbXNAi9VPx1ChG2ItrdlMF3l6roD10Ad03VRETAxqq77GHu8QQLTNzoAFZ5tMsIawxTwBOCWNowLXMzSHLzJDQJHcosKhlS8GYJwgUw2B+p1YEBnfYMq35VLRDOzbNKpCggIjU0SchKCzyxiNbnNNDRadNoEySr+rcKNEI8xMqp2rGCH0lLTLiLg0MaD10oFTxsYaqiqMfj7rL97Ix1FsZ+HoE/nu/4KYO1NAuoAyXnWUW38DCOQFyHovwm/PsSYMTXKmAt0i09xPnTeB6BrCQCD/xRo+qXxVW5uOM9Kb8AYIChMg/cEbn8a/Otw85+FB+IAIBh9MBQNzSzxFO9/hq/noBfSElVxBrkRlPDD8pdiUQUC8jQE6otwHwZ4ttPIoZXj/g6hM7EPqpNWAR+BUD+XS6Cbt65/ORax45oEgcXKXvsz3T0BILVxVte/KTAcFOi6TWBbh7GZqh4eyGXb/x+knf+/ROciu6JzfBTOhzKiq+AJwB2rvIUJhFWkukvMDYnJ9Mo1laAKXiyAQB+aZEJRoa9DErAPHn/PoKELU71XAECdyKU+dooOwhj3RB+qC6ekXenQtQBTQ9UYD9FV2YU8bYxtkhlw4Q6q/52w+X8GOPAj9szEA9kvkrISbJjcJAAzI7/sq1vKm6RrTsFiugAWJrmFKJaV3V4YwGfXZv470rb7fysi/yitnfvfhTNguAKMzs7JEuq1fYNDchDgLR9EAubmMOeZ4UCP+bTfFnmZgpNf4kY2OMgySP8eRDwJUpOQ5Gh79cwhaEUiMjPWyIyOfeJn1JXPiTorvkdQVpWy50ZxMY0kf3x2erjumhS+lha5/EFaMZMfw73vh5/pqnWfUzcXhr6ZmL3sNr/dl99OI3TNQ4j4VEaAa1WnlbbAZ+bcqzv2+bX6/1ZEfici/xKC/9eQHk+uuHa0hN8PsSGVNZB7zzuUgfVRtQ0wj1elsAF0x2kNzMM9MUCv5BbtH3W4mhsVuh6oicQApIYOlayYhQo6AgszV2MbKYWIileWV3dtekCaN+GQ+RAqlyN0c3q4X7G2ZUztawhQ5vNwCGj1/5O0lKYRDrmJ4zT+Vu3RmjmNGKv4cy2d578rqLmGDLcmARfYHzWKoDwyGy/Q8TwGoLprwGYt7l5JK1r09+GlwX9V9Z+YzvBXAI7/hNjqXgA3eOiUM3qAVw8Kex/xQO4DVUrTmNQc5jdNAOwo4ABt/CQCEOsZ/YASAjQZ+P3W/Uw7C/pZc7TFTsNmUabAmYvRXNu1GaJln8M3QMK1v8u8OUHlqmhgdaN8HTb5ISxsZ2hpV94F+Nu4rojwoV3quvsYDlnhxHkMrJN2B8YGL0M9AKo9fgrn91kHpYA5+38bEoDv5ZLyN7xGh0Zj1yE6YMci8ud79qzZ2AQgBQhP5+uH5mDXhzDDPH4UCY63Qf+v6kIo+CVBVZeaNnJjEP0JkoOBoZgNTCs/Q3dDN8rE6J9XYCGUngBcufF2DDc3Rydn9ws2YWqeT3aAkpCwvQ+HG7EAPgq4rACTG5gr+erO+Ib4qhTdnDmKsBRn1h4COs83McFf98k5iqCuKf49CxX/NzA3uokIHamO6pb5SVrcwO46jHHzDt2EfWlbruRbjpEI2HFBzwCNiJa3lo23VSKsUFU2+BlEORd4+LVSFDACejDUGKFlvTA80iVU0Sp877m3TK/V6d4DJkOxE1qxv4RNafYFiaEdKak86Mvwcz6hW1N6QPmFIqBEjLZ8dS8JiN0bOkAqfqknnwv9LMMrwzl8HvbFO7kE0XatoEmMWNGr8Dq4pQJtuoI+eIiCsPIE4Oqb0Ic06wFwACNjyLADicoRZlELWDAmpl2fRsYDsfZXFQm4DPQFWvl0/0vD+3oRAsIexgRDgEMusInIKddW8oV8rozmh+XVgKU+Eq9DJACaSD77wi7AKsvUzHQEhsavovHxzGd7N0FLeLZmjnDbOAqojQBbbUS5xBjlUHiLtLiPIfi/lxYH0EVhMxYSzwDgu23lrsmCOiU+R1GSdbmTm3fQBGgH9rl9zNetMxPNRbTdpLQ59aweGfEJ2xGoMLMswC1fgL4yhUIf3egu4Ia2F7K+r6WdEz/Dte0jWKh98BROaBPIAxcuN3snKdrEzC5j/HT5wkTA0kzTa6RQt3HlkFZ+GfZhFvbMUQgGFEvx1R0lxwTjzRLFTWEMzRgwVSBHCx4ro670WRY3XbNB1iJC/Q7uUjA0ES+bgY8A7obuphqbtQFmNV8BMPeziPw1ZJp5qMZfR9o5qanUCgT0GYL+Em2vU7mUCJ4gGbgIv27Cg/NGWhDJb6WlkxyEn7vAA9KEn6POczF6jB+MV68KgiXH4drXGLHMTJfG0jaTL5yVWi6zB//PW8LPAKZ6GfbAuYj8Bd26wsclneusiRk/6l5LjbxtBpyNFmq0hC7NyGBq/n8XR4k7GDffNqG37n/JuogAdakDINfQs6wT3BQiEx+l9Zv+jxAQBjBzKUDZilmYLkAzvED1z+B/hL+f499MUckMwgH3k7R0tN+ETsAeMuNz8Go/yeVcrKsCGdJR3fIiXMf3YaNpkB+BsTHGKODr8Hpp7EuTO/hRFFd4AWxz14Yg2uchAf67kBRnIeFtUBVO/XnvLJVzHpErZ4EUUwWMybjP1+BsI2U7v0PgtiBKdo/X4vnOO9D6TzFDorxrZtq6GrBPATqZhOr/DyEBOA2BoMD3HIIiRtRqhcB8gmCswf00HFjHSA5oBlOarFgtTk+kBb98HQ5DRf2fI0E4lkuqX+kt/1sfUhM8DyeoRHJj9/sydGSWeM6GphMUU5WMVf0cD1XyS5DgtmMAUoAwn0sLqHqJw/UTxmDeNemmIRBtzfvhz3sI5uUKXwyBIc4ExQ6puM2aKFnWt3Cc5YhxAdEjWl3XngBcnwQIgvS5kdUlyGQCNcASQfU/QgU+AUVQwRdD/NszCP1QnW9qDvkL0/qnRHAdmTGX6EjMQoD/US5xCIJg9d6IYjjQ7/aH1QLdoHPgRViR9EMAWsJvQeC+yComxhppTFa/QCVUmBGAB7TPx3hKgR1E1C1Tv1Sd20+kNJc4b7Owf6xzo1KzE7CeShRTR9J2Zrs6/5cVgVstqgc3fE657/Xzq2roCWzfXQnwBjdC57oZHrgUB0cF45cpBCpUovV9+HtqBEzCwa9YAX0gCwQQtmtqjBgu0BUob2BCVKJinIafNQJtpjbv34P/l48COBLKTfDuhWA9kEt078LwczMkB0M8a1kkAZhhrjnDoea4jV92QCq8bJDx1W0NBwID6cIq6OaoKFuDAq1CkaX8/w8AfXaxJV6hYNP3+xwJQHrDpLdCgarx6JPRd/EE4Ir2i2pG60xXW+7aAdAH9ALKUp/wOgK9boAAcRz+f4GqfoKgT6pdgkxuecdZDgOTshNiXGin+N3fs0MZWiYAWm3+HIJ+HTb4yIhKUYVy33QTeE9nOODOwN5wc5vP90+FPbSEmFfhz/1aGW3xHpZGKjjFGVdCGXUKBsBHCAB1cY8k6GacQbPgNZgN6S262A3YLqp8uPQRwM3kQyfhz6bgd0/wUO6HrxfhEP8pvD5F5i0F5sNHeFhnmEnFXAMJZqm/wPK1MYI+1202X1/eDZAVynPT8Lyoet8eWpYNtBoOpB0X0Op5DEOnxrQKT+HoSDngZsv1GXKD2aE1cOk2ymupEFgYAHUaSfY0Cb/ACOAoMj6VjlEAe+guT8D0Wt4SCyARJ8XZOjBd8g4c3nTfy8GlnOHfTMEn5gF8AjMWthgvUIGLQbXeRJP8PtqVfsg9XQVDrMAJ2CIWJ5CZBOC1tOC15xAG2QnPJHUhlDlyZhKAbQ7+mriPzTgljbB5fK2XR0AdAcRSN6BAK/0jgv+8o/a/lPgeyaVo1Zfy9ldRhT0BuEEbtwCdaAFvZcUEDMLFneEhLCNtRctHFZ9DbjVjoDYsAKsmODRsDApT9YHhIFJ4Br+GxZZT2iiAsmu6J32cM6mDJWXdWB05gmKJ5JeeJkuMx45D8J+uga5JArbQLkaA40ihcJtR9mKdLMLzjmWbvDkLiL1IuDGp0edfRb/yOaMvuUJSOcUoIINo0ByoZ7JCGkN9moFWWm559Z8ZtctRBPHvTIn1C/4UZtMOmJpgKVJeMBq7gKtpbQzU1sFXZAfP723eNy3dz03nwxOAG8pQpoaLTbvdc2j+9wwq36t5X3cZDzSRhLGC14OyNXrhWcth23wMHYfZOmX7D7R3+/DpGBm77DpyvT0RWC9fhz6e/2NgtUaQCp4iKa4g667/t0tJcmMA2aWRCk/uIAakdOSjcI0m63Iu5B1RYeoBSdkYhOYULagcdMGFq4n5uodZIGWh1aOhB1tT7RRoBfSjtADUY7kE+jRb3PbfAVaiDyvtGa6jAyXXl9qZ4fy9AJ15bATcNJDa8VkXRz/s6Clo7zwCEk9vSCVUvNlRx2mPnVQCzDFzsS3bGsI9M3O4TNdJctFXpyVAEySWNJkaoPs0l0uVx5/DRl9safDPoK9wgNcQAf8EaOozI8LlS9bKHdBaXTcQDEpMUqgjtd4tLHXliZQPF4a58AnP6fAGWgAUEzrDCKR0DMDt7V2zFahTAVPAUlM8+Pv6kuA/QCtTkFzmaGWSqnoCh7M5ZKWTLRtJUfZX6ZP7cmnTXUMOtkB71AWw1osGSLfUHBLq+uc9nN8UCWICkHYcH7SE74vqyjyHK+B10tUl7NwnUP8TTwBul2UmhjMsRn6XAjqO6Pd1Hy3sPhzAaiSiYtgppJ9S2jSLSAfXW9YFUO3/F9BZaIClmEHCuzS4AF/dHY1lZiZOVgCT54HRf1BWQJeDf2KwZzVAfNoJoJV8do0suZUS9gTglq2YJeZJpaFkMUlovHrw9QAjqBy00xGsgxnUKyOI0jP0ttJoTWxDhVhDTGk/JAFDuRzZzQCkHEW0ATwJ6Cb6fygtpuNALvUwxpjrD0Oytw+DpxpguKzjYE8rBJSskIHfhSxwcoV74vm6ioLlHVBwW4Iy0azQV2+8avD1gG3ODBXtOLx6eC5n+Dc9g5LOjRtas+Ft7sbIIysWJwEdMAkBfxkChIp4fbiFxKqvp0H974aOzuuQ0B0C4EmfjQMoZ/YgqVuY5K6rFNCYGVjM4rhZoQhogYSziCCdJwA3TAIq91X39UQoYN0DI3QAdkB9qlC15hC4ydD+rEGBKrbg+tFKW8VfDnHdhmifqqbHTvjzXJwK2NXgvy8i34jIr8PrTaj0c7S75+Hf74ck4RCWwWrRnt2RUvdUn1vFgPbCV/usJpECtDIW4VZILPEE4HZJgC9fTwH+aSA0NYSaHa1Qe3IpipIa9kqKBHaxJdVtA2DkR3Md5iEoDGHJbduumY8AOgno/FZEfici/1lE/kFagOcQrJiLUO0KOgX74XtMw/0/MQlgl0GAKcYZz8JLvUCGiI91BKCurKGLFRbh3gHw5Uu6SwNaGkOgPCQBWgUo0G0BwFNiVM5IIazQGUi3ILElNbJBQnUSKscDBI8pRi39iO6Hr6dZpHN+LSL/LCL/r4j8FxH5VbiHubHdVnn1AWbkTbivcyTSTPSSDlf/45CwHkbcQC3rgeqgM9CCP8ql8VHtIwBfvtajC5CgQiWwaYxMXg+1CklAbhDEU4wT0i27hjOMBKag/71E+7gETiBDklT5oyhPCYLth8D3Xaj8/6uI/CcR+TtU/6lRyqyQPCj6Xxkzw4gMdNdb/3vhtYMOn3a45jgjZpA8vpAW76DmR+/C6wxCQp4A+PK1RpVQHx2AMYKVZv/669QA2TSwzTosfPIYhksWvKvKigPIxxZ3sFj19XBBcCit++U/ich/D5X/r6UF943M89yg2rfgvtIE/WqFUVsX/StGULDUQH8KLQNagasD7THogsd4fVw3rQtPAHxtu9tZD2h+ZQEcoD2amG5BhipHoAZ4sWUdAInYoNIZTiv/AcYkc2Pm5etpg+AoVPq/EpG/D19fofJPzP+57hnQqnkC7Yeio0kAJegVz3IUntlTCNPVSAzOkQB8CK8TYCMm6yYP7gmAr20GPo2A+O2ZtmCOimeOQK/gP7oJFmZ2uI08d/rH64EpmBmXqI6ow+BjgKergEch2X0eXnuQv5Y7uOGdIjAeQQmyi9VwbQJ/HX49NJo0jTH90U7A+/A5j5HolOsmBuYJgK9t9q/fiyB/+wbERFObCpVQaoSEsjUQQHkM8xhrsFQiSDAYeAfgaRUcd8Nzvwfdi7s8vxpIL0JA/CG8PnbYFY/6/RIS0yMk8SmeWe5xLQZUFfQ0dAXoSbNWSb8nAL62uf15KC1i/VV47YMRYCv5JbjOGb4P0cHbrnNPJ7i+Qfq7iqd0BvW/ExLfl2EPDO44umoMGPQ0BH411emiLK7tUM0wAhwanQ+yVjLofZwZ6d+1dQT1BMDXNsr/Kv3nubT0p29E5KtwIO5gsxdhg6sAyhTI/wXmh3ogUO++2cLqP8cYZYQWfwHZYL58PQ3yXWWb1b8hM8C97Jb3PTGc/6rjyXCN5GQGVcCBGQsOQIMsIPt7ZhD/a7vXPQHwta0mQAr2e4UEYB9z/0XE5Wthgn8NRbxPsAiut9xbYYCqkoZepACmxknR18PL3qqO/zgEuTECnILYRtcY4KxKLLSrcIjvm3ScwtqYrmBjqv7GUCDVNfCswwBHTwDu6TCTiBeBr80JUn0o/x2Gw2sH3H9V+joHhY0a+OwKTIwiWL3l15hYgDTiG08d9tr316O7/PUQ8BZo3Y+RuA1vOBZIIh4Cz8L3mnX8/tZIYix+pQTwNwUAkOyGtQewegIQz5RTYwjhFsSbdxjS5IN0wNpwfyegr4mxDj3D3y/WeRZ4z5VVAX2EagVCmsmB76unQcBPpUW02w5BD3siuQWrRkcLr6Ttrl1gHLAuRUEOHYsCY78CSojFprBXPAGQX4jB0ONajOHDEsmAr/U3ApphUy/D/a/hY68uX0sEMPLdL4B0rjz4/607Qlc4XrPFJsxNN8D9kvPsBK3vHbmUxB3fYhSgSfQoVP+vQxJwtgZ7w46tegj4fO8qh7zcpPPfE4B4BrsPHfM5BCAuTKXnNsXrKVijxibH0s7uj6QFQ2mFqjSfC7T7F/C4n+LPPfh/fkCeh1/3EFw0CbAvb/8/3nOfmERsKp/jMYbhudeR1z5GBbc9Q5VV8wEJctnhjm9u0P58ngucCxtX/HkC8PkMSwFhL6EHrxzRsbRzsrOQFBDl6jSn9QpUCtxTHe8XcsmNbvB3x+F+X0DjnkpnSw9iUWGVRURGtjJuajH5YF+Pk/zOwG3XVv8kPOsn4eveLR39dFau5kKHYT/1OiiMRTwEdT+s70EBTM9GjoBzD/5/44Q/kxYJ/q203PAxNN4PIJaRw/mpMpurdGWztQlU2qr+KCI/hnu9I5fudScQ+ziB6Mccr9KTvs9WheubRPjitlvms/+nefbnEa2LXNpumBpiUSHzKtpmYyiEgpZ6v2P+GImRAO+D7jcws/8Ffm21LBpPADar+h+bBOBt2ABp2CxqbZoALzDFA18hKHgnYH2qIe3u/BA2/Ajzv5lB+LMD4KI/VwvD1OJMmq5iAMrwDKcRhcYemDEHsMfNVtzPGiJAFxiRVhHDoK5QgIegQI6g/qlaCBdGvdJ2qbwDsIHUmD5oLF9Ja4+5H67PLPw6k0s1uNJwnEsIxDQeHNamWl1I2+aXEOCH4C8TLFj4/PpOAcdXNxNfwXlVQsp2Fac/jVTyFcCwOjo4Qne07FgxlBmQ4vPwOfvY88vwOXJ0NKpNfp4dA/D5KGAYHvpX0s6FeyHgD8JDzYe8MHOt/BbzMl/dmlkLWAB9jHoSCNjonxfrZvjhy9eKJIAJAIuWHGqOWQiWA3QNamOMcxRxxVtKd8ah2undl7bD+xtpsV67Zp/Pw2cZmi7Hxop75V6l/G0TaBsslUu5zCFaWifSzsesYcRNHKBS0xKz7aQuzkKTK+a41wkoNWt0GFYm2yfDgxrhDmDztWlJgEW7Lw3dWamdb8EKkIj2/0eoYBZGJ7/uSPU/DInMr0TkX8LXfaD+1R/gQ9jzBa5FKRtK//YE4LIVrDPfJa6NBvrd8LAoP7aPWfHiCjOYxLhJEQ1brwDQ3CVIrwrW9ReMRdKIIFIVCXpWRUsigJkmorDYdCTB0ep+ACtUbYUOcOj15XLcU6yr+5cvX0YFrzZ6J3OjfaECOK/kc58MdcVTKu0J/t9FSAjmHdgnHGu8CJX/b0Tk76TFOWRIiCZQMPwUEpsTmH55B2DDxWFKo+aW4OE5DA/Qy/BQTAH8WxpOeG3GCmMgamWFOMptAnYSUbDLjSBLcQeOegJFsIFRAmNGXJnN1UOLnHzjpZmjJRGFxaZj0sA57tsQ3gA9HG6pbKahTeLz/K1MAmw3TIOdTYJLFEUFqusMfgLncqmb8tR2wBnGGXuhA/ASOgWHwDaUYW8X4c938Fk31rgqdwEgGYbK/rm0AJE9Uwkm4d88k9Y5bgZAyUhaCtkHPOh2jnYQvvculOa046AI8zoiLnRdkO6jM7EH7e4CnN4LQ1e77vvr990Jr5HJ+M/xPVL8273wUuaEyuieQzSHZjCNqaTrDoDVkogj2AhmKTUOi01EBKdGGIZJmmMetofB0RihrI8haB7gjOmB6rcDijTtcs+fWDOfrp+H4TPo59jB+Z2jKGtQrOVrONL0BOCWD8ggBPZfi8h/EpHficj34SFh9qcKV9+Eh+q5tHOxtyLyBxH5vYj8Ba18/p+vpNUVUFaBVpEnANPMb5FlpgArvpUW1PI6BGA1sjmWVuDmfWjFTSNAnyYSBDNkywfGLewCqPgaoJrnsBZVb/FlOASOQivtE6hHefh5S3RPrupS3Ff7cBWNiba/AyR8u6AFLgxtqtow9b8UFDDKYJdoCxeeBGylV4C2+Z+F/dAzZk4cb9YRie3H9sdgV2+Ec/K7cBYfmAIvM/RudjQzkwh7AiCbpf0/CsHzH0Xkv4Uk4BsE6wQH5AhfX4Z/93V4wBI89AWSC7Wb/QoBehoepklkIyUmE2+uUC38Krzvfw4P92H4frMQeH8UkZ8iCN2FGVMkqPIafH92ALRa7yEh0O7GS2h/vwrXLjHv4y8hCSBzoodqc9UhQa5x9YWz/sRk9AQ5zbHxxzhExCQIS5NINRtGhd0L934AWtQkYn/qI4HtAEZPQ/D/Gc9EHfY4fTMWkBd+amfMFJ4uKkv8bSjyvgWjIZP4GC81AkEbzerKt5z/rx2A7+SSGnKI6j+mGNiHUMZOeMA/isifw0ZJTUW1gzZZDZBhg5azjgeqiHZ6Zd7HMBzUr0K34u+lBbQ8g1bBeXjgP0LN7hgyn3O0tFMj5rHA5qiNwpvFCdBbfB92oCqjfIGs+88hIZjJpY6CJjRVBFRIrv78DlScJGJHmxhtdKKg5+heLJDMFeFzHBkFyGbD9kIPh6aCvQokgSlAXvbzJ54UbGQH4ELa8Sa7QYuwz5UqN0GX7yicM6fGQvspAH9q8f0GndKvw3sf4XxvIiDnDNiHzDEAm50AjTDDHkeCf6yS1LZXLW3rW73kexHf8zSSWVfhwdqVS/15UssWyKSXxrd6JJez/wOAE59jDrcMD/4UnvXakj8Kvy7RfVDqzs/Sjg7O0fZNcSAIAD+006V4yBskUUuAbQ5E5E/hZ5wiAbIz6B7a7UuIjFQ3BBQlxuQjM52OOtJpqdDlmAMMJEiMNJGabUgCkEZYKjkSzEG4VjuQdT1BElSvAHaKjwo2YpUYJ5ZGDGtivFI+hn39PpwvVhHwsav/Pcz8X4Zz6Xl4HWK0mUR8Epagg280ANATgF9WijdBdnNepCCYXWhn5yawLDH/1t+nISCOAKBJEGjPQ+b9EZ7anP/zZ+VAsWubTpME8tvpaqiUnQZ0xiMEbU0+GuOQlaP110A9TCk2X5kEoAmb7wAJVmaCR24cuQZIDKbANcwRlK8Dsimlb2hAPkscZAk2eo7EQ7shc8xBLwBmXDWuSCNaCHXHha965vnpocO1h+RwzwCmElzDzJioVK6EKZvEjGKin2MEOMZI8xPMsy4M/U+eaLS7H86efXRg9aweGkAvBZHmEf6/JwCyuXKwvOkVHvabHqIDGGjshSpxicCq7nGc6etD+RyAwwRiFEeGe1oiORlgNsWOQmMO5BxBWNA1eGZQuhXGEpNI4pFCIS/Hz0iAA3gDD4WXUNgSaG4PEPwLHDB0JBtGkqj+FW24xOA0MgD49uBG1qATMsX1ZPU7QKWbmo4MOwpVxNyGf58alkPd4eA/wn0dgPal3ZwhZr7WC2OJ7k9iAK3NlnUCNtX3gEXMFAVEFu6zdsi07T/pwIgsjXS1MjzzVPpMI+JIWiidYYzhLIANBboQra5V8RiiL9clAwlaToqEV/pbhnb+HA/gGDP8V6i06Kdeh001NGyExEhXLlCZFgbcYg8muylyeB00aP2+BNe9AC0uBddXP89X0uIPfi2XNsp7SGjIE07NeGMOJkS9Ap1fmgRn1UandsEudMz3MBaZhkNKE5tBuBdjJDiZSayW6AZcIHFamEQgxXXKAaDqqi9EYg5EIrlJX90DoLNvVNWmZoxTwCCr2BJXzFWdw3oNukC3PSvpoKl4EAl7oyvBn50Lsoxi4mWW7moVDj9FxIw8Adiw6n8GN7gfpAWJ7CBoJdckARqQd0Pw+wrBURHvRLArM+B1+Lcv5XKWtoBwRs94cSeRlwbTs/CgHoDCZRX3+P+08mPXQPmvz8Of98N7K0wrvUELvR8SmF9LK6v52vh/x5gLr0MAfS8t1oDdkgbdDgEu4TwyT2T3ZYwW326k9afJ1SR87nN0YV6HpG0nonVeIMG6CAfC+9AdmSKwVwabkUNTvKv20KvYFRWApgrqzMCSoHsmsQA0Tdr4uanZ+6wyxVBFyw3phJAWqNinPs6tc5xd9RN3YSokJdpVnKGtvzRUV/s5FygKmQB4B0A2D+m6DDf6zyLy79K2sPdQTaa36AC8DgmEtsbOTCDMUGU/Q5U6Cu8lR2U6MMp6MfS9vr8lrGrpbiUr5Hf14GKikxkRoOcYW/TRHk5Na34fIMhdM7+PoXN3oaa4iwqiQcBN0IqbAJDI2buV93yN97EPCiNHK5Pw50q/VBbFW4icZAYRvIBmwzsR+WtIAiZIAEqMZrRlfgK9h3nHbWFLI31cI1F9Fp6VBTpA9Hu/MPiMbWIDUGiGKp+1kdVdbohkdAW9kgIFQYkuWfmEnzPB+aRBXM/cc+gZ9CNFVWXcDe0IoPYEQDYW6XohLVf99xDU6QHIlt2ASngQKvozVEUN2k+18RfoI8j3cSgPoUJHLn6Cdq0GvVd4jyVa81f5dzcGLZtEaI5qi1zjoO+bmRlljgfIqNMbIHR30F6mMuLCJGZzYDOKiMdCFg7fFyGQf4PEYmC6OCUEShbhWr6Slv75BrzmzFwrtj0/hGThE5QNmwhu5CIkCmehW5B03AxmiXuzBPCTHY0cz5a+WFHVRnp607UCUsOY0GdOwI2fIHCuSws51mm0zw3ZQRyldkktsjJqpCqM1jfmbTtyqXdBS+PjCNvFE4AN7QIswqH+70A7ayC7LgnQqvkgBAciSEmhsY5SlaHVsKU4QJfghVGpG6Pqfg0mQW5oLBnec0wExxr0pHgWMnQSRia4Jys49jdt+6Y4NFVHIQe/fGl8BK5z4cqg9vU6BPM9ZPmZqUprGPvodTyIYCf4fOyBcvkaFMEGo5gGFdK78Ouf0DXpYmVcmWcgQaKVGOyGFUSi18QSIlg0kWm2wD5cMSfayROD/1hgb3a9C5Aa22vKQluq7FI+B8F2Jfg3Bn9RAticYVyhxQUxLp9E5I/SUpV/CgnB0hOA7ekC/GDa7npwH1yhCMX5tm0hKbBwjvbzHL/XEcEcc7USXQWVER5AeU+ZBoembZ1iHjcFZS83OAIx9sfW/as2ojC7N0Dh3/bQ7EM4aAezxKUR37nKu8C6DXI2fQBNhtwwIywaeHSN4QfR/XpPYqjgBnLJw3DgjNdgf5GOycRUuyWzcA0uAIxSeWn1mjgHVmO6RZLBdqQ3wh6UcO1yWQ/TKLsvd9FJzAw47tR0wJoOPcuJ6UAp9ucd3AtPwWhQDRalXf9ZRP4txIJTTwBkaxgBy3DD/xQRkaEfQHoD8Ql9mHbC954BZHeB4KTIdNtirzEOeBEe0gzqg7uYO2Zmtl8iw+0ZPAHR2sr1n6ItXqA6zldUgffVOlXE/NDozt/UwZDAs4mZtY9xIOeoYjJT1Vgk8HVgrxTjmmbFexqEQ8aKQq2TR/w0JK/vcPidhapIhZzOjcjUxKgEyhbM//tgnLyE0qcCRE/XiMVAOu/XYPPkwOmorHcv3P/KFBJdSPwawx4qMKKYyCVTQTu/o/BvFOPzk7Tju49gtIgnANshAqT6/D9CoIcV4i7m5skV7nyHaM1T/GcBVTk1mDkGBz4GtqMr34FcGvQMDPKYAfECcpYjZPO9CMDuwmggJEg+HmqOmxo+bhpRQmxuGLAU7fshHF46dx2a+yURulZyh/d93fvJjafDulG9FuEw/DE8P0eokH4OldEHmEsVZiywDT4BiXGZeyWX8tcVwGOZ6VJ1TbMgxUjuubQ6Hv8gLa33LejJy/BM/BVn3X4EJNuFjoBl8DTYtzMk6Xs4g7T9/zPEjKbbImaVb3nwzyPAvDwEkp+lNbE5QJt6JyIvy+/VN8I3vcgcdYG5U4PAmwMAuIdAP4CwzR6UA9nir6FSt4CC3gJt3T4SEiKUC+NimBugTPOAIKoeWozlDSr/VD5vzSfo3rwPB5cdgdw14H+JcEqxhlz4BknpX8Ovd8N1m4Rk4CPGWoVJ2uotMhFjsv8cHacSmhrJNToWTznnZ9FxGIL/P0lrhvbbkEyPce9/hs14jk6PegUQs9MV4aIm4jkyNElrjQTmZAXjyBOADQbxWFT6HqR2R6iIPmFDj031GksCBvg6wJ9nGDmUwAQsQSVTB8GXACFauWLaVuaGjlZApEPMz6RimxWzaQwdb4Y2enJPYwAGiszIDF9XQaRmls/uhhihn6XRP3hMAZK5sULtclVsQZ01KiKVe01BaZyBsVEaINg2mYj1kKyPMc4q0GlrbtnResw5/w4KjZfSann8LiQB34eEZoAAWcEMa4hz4jg8C0cdArvWJhlIDBiYXQLFNmg3dHIDe3JPADao+h9i9vUVaGRDgO4aBBd9qHYRELMrZFZ3kElTIKcEKOUcvPI8vJ+FoZZxnp8ZC2GrnKfZuP6/0qhhEclLr4DaoGizFWJED62idhN5T8VcPMdYJEXiUhiA4GNVHhZo1IVKIjb2SCKJFe9zgQ5VHmEMNBvCbf+S5zYz1NfadH+61EImW+ZNeL1AB+MbacW81C1vF2eLwPZ7GX5d4/l438E4wrMsMcJXpaFpngHUOjGJuycAsvlc3gGU/L5B9psZGdzatMuba7QBNEAtIJxBtDUZA+cQUlniZ2dGVcy6chU4oGcQ5JgjyaGIi6VyVYbGU6NDkGA00sOhd1/BsrzlqCGN4CVGAETSv/4cc9jeFbzm+0wA1MTpY3idG7rUUwerbAUOIjWMiTTS3UqNeVC2TVXSDcY9cwjinAIH0IVAosH/hbS6F2of/hUQ/wdGOps04iFozj10gVT+dxBhGnXl/jQRhss0dHUVDHgGE6PZthlZ5Vvc/ucsn8IeY6DTB2YmPzZAvTTy0Cmq9nnYNEl4uAQo/BKtf4po8OCtUNGKac1PAezLjITlBHPwCsEpi7ThU2TJbIulxhHL2v9+aZt8AWOe2Q0AZAmCfw+fhUZGdQi8f4XK4AuAAS23ObnnimMONPG7jvCI0xViTsmKvWDbxT08I7dhTmxL4J/BNyPFTPyTGUU9ZfDXseI30rb4/4u0YL+vwFYhLiAx3R6VOn8DKvM0nJGn6JgO8Hm7FkBrJGgnEANjd3e2RRTWrU4AYjS02rTutPWpSN9nRvKzF+HG0xhmHDoKi/CzTlCdL/AqoL2eQyr3jbQ4AGoQVOgUTAymoDIJwxQiGFN81qFx3GOiMUUikkeCZnJPB+cC74s626zSmxVMjQzve4kgq+/xJHzfM2mBS+pOqBiPHSNulNzj7P8itEN/DEHg4olHAKmRjh6a59bqI7B1ympfDD5j26t+6uKfQeyLYMkzOG3WTzzm3Alnya9C4P97aWf+r4yraCW/tLOm4qcKhNET4DicV8/DZy5RcDQd1HuZolOXGsxTsY0W1vkWtv174O/uAFVfoX2uh6UaohwiaKYrQHENrqly0SsYq+is6QRMgBwyovswFHqL95eZ91ahDVeZLkJplAfF2LsOIJajow1NFHoYJwzDvz/A9fnSJKA27y0DCGmBTsniBuC5GglVap7nD9LS1X6PeadiPL4Kv35+T0I9Nvj/JfzsIwSALsyrOTpJIy19HoaVcVmsjHhUuY0HpXyuoKhJ+Cn4/xnGcF0AkqXGp+QbaWf8KiFOrYoKwTtdQXNOUTX3w//Rs+odRl5FxGSqC9LGDYo8i2WptvWZzreE52+r/31UhnS7q3AAaqDcB/3vqjlyYuxU9+VzTvoe2vYpgn+O9/MmbCjVpx9gg07B2y+QFFRGT78wAbRGxbsH8M8QCYB2Ny6gOqiffXSHatlW8I0B5YzD52wAwvwhHCQfw8FqHQAJ5KmN5CzHEychGP85fO8X4aD6PlRAJYJh9oVJjVKh3kkrJf37kAScdqwKaiKc9AzPag6myNLwp5uIuU25xZ0AUs2mSJ57uC7JFR2txx51jmDstG+8QiwWRAxtuYl04RqcaS/CPn6P8WNXBKGSyMiqMeNM2TIWy9YkALE5v2A+v4/W1QDz/xFwAJTEzG8496RG+D4O2F25NPdRuc0JRHcUZfsyZOjPUKEmOHDoNUCjmnO8Jgg+BAC9Dq9nRiRHrT11U5dGzyC/5cyXrASL9Nf38zJ8fSMtIEmr538Tkf8bgveJCaKV4Z4vV3QKFpD61I7LGXTZD8PP35fP8QR3tZP+EN73/xSR/yPtCOCiA5xoMYDTBO8px0HeQzK4wNfaUEanJvlstphBZDtABa7vY7JPbnoesdNDYbLGoORjSUtikoLEdBdehe7CCfbarGMMGNvRqLd8lLXRCQApfjsIYnrTR6C/vMJ8awAv+WcAt9xU0pUIas7OCN5TPMEUhy07BPuYVfdM5lobRkCBef8EAe/c0ADHwBW8NGY5zJI1EFQGGZ7esdVfGPAeLXxVgKTCLP+b8N4YsBZG0pM+AZWZTScmm68j1U1tmAdfaiV9LK2ByP8Irz9I2/5fdogPXSBhYZVXgeudwc52CawG592zbeNIy9V8+sEKca25MYt6Sm58DbbRBI537PwR55FeoW1iO6p6dqkR16fQvTsCALLqQLfGfvXAv+EJQAZ5S614h9ikGSrtV2jLD4zz2+iWs+8kwiqoI+Y7LyLGO8OIRXASqTas3rV2F6wjW2HUBXeRWPRXaBfwPSdfIP7ToFshqC5zo6nPDbkXPvsCSnMjYB0u5JKmU0R46al5z32McN5IS3/6TtoxwAvjo3CXVromLT+EjsX/lnYE8KFjGuI1qtISz5N+dhW7Ghuq6xTaFCU6T9s+/ydbaBeJehOu0QXGdJVpmzdPcO8Vq/AxPKsDYFaI8cnMuM6OTBMjKsYEmu6lz4Bpmj1xpd2YIkA6Ks3sCcADIJ9HULj6JmzUGijQnfD3L4zkLlWy+ncIEomx0LTz18q0CVOjcJdewbdPIsI4Wo3UYeNx/s8xSP8GFf1VPuB3RUk3YFRkKz6bVkqH4V6dhT9/Bbe5T9LO2T+tUBPk9x8A6/AqBP5fh6+Krzi4wtzpqvl5DVW8H6Vt/f+fUPm/R/BvOiyKkpqx0hQz7AKqaKziqm1FSV9hAbyPYNeg8l+aJPop73sBRkyO4K/W2a8hY5xFAIED+dwgrDG+IwUKmT7ogJl0YwQSoyR68N+SDsCBtOCvX4VfN6CfZRC+2AEQcIxq/K40sVXa8w2CcbPi397k0GiMuY2soGolEQnh5JYzzi9JAOagFF7H8dd79lJaTEAvBO/T0FIc4/vWCNwDVGJ9/P5VCPZvpUU+fxMOvGe431fd3+YKhcXzEOz/Xdq5//8XkpNJh8Fxltc9wqGv3YwEjJAZAH+VV05/S1yHkVFdbvw2hsBaPLUccAlp5wTdqwVGPzna+Sk6PgWExkZmTyyhpjfpODbEA/4WYgBspv4s/PkoPLAN+OB9owvQN45uzT2BepLInPpLEoxYV6C554B+l/fWmIrxqkMhJjjyGkyBT+HPZxDrkPA1QbB/EQ5kpXe+ha2pmrXsAdOxaqxjOzV0cZxB6OWPIvKv0rb//yS/BCx23cL2AO1rMcDShan8qy3T+k9WnJOKpn8eXoqoT0xHqh/+/ALdrKfixtOfQrtpOg48Cy+6hTZIGqboro2RMDbGCfDUAACna7AXfG1oApBEKt/ciJroA9wzmvo9zN8z08a6T1RvDJiSRP48uUMSkHRMLKWJdCaaCC1QDGthH8FoiARtL/zbsVxqlH8jbXv/dTiYlfb3AofbwHDg5QrE/MIAK/lVrXL/Xdr2/19DkjLteHucojAKflW7V7VUXhqQZbOlVX6MB69aHq9h0jWECmcNo519yM1aoa7qCSmgYkZwBZ7tIc7LGYK5npG7BivAxEKdOH8KX0+BgfAkwBOARw38lD3NzMPPmbgYhD2Thb5pjSUr2vnJDeausarCut5ZrMCqjkOMk5tcIUz01DKpC0jkzvEerYUscRO1sWlOTXIwwGwyAaVPzUy+gs7BGPfyuhFIg/b3cajyVdJVHQZVMvRnaWmKPwKw2PXDLgM24mXokByiuzI2mJdiyxDT7Br2IrS3MRLL1+E6svVP1zkVqcqM42ch8fFg88B2yhR9GhiPEVUulPDrNDznqmaoHTMVDkqMYJSOj1QB8x2SyW3Gi3gC8MhWpilabwfhNQSopYoA82pjgiORjkG+ol2cXJEENJGAYMUoykhV0BiQ4CoWgDV46Rkg3FMnAKUx3NAX26UWyDdEALLOhIU5ZHN89n2wPd4isI2uuHdXveeP0rb0/xCC/DvwmhdIAlaJFXXdwnYH1+sVPOzPQrLzczjIS7A4kg2fpzL4j40+vmB0+ALsoR3oJTC49/C1CInjCBa6YrqLNOd6aNqcpfhpB6CCmBG18efhHN0Nvx+GzytmpHAS9sP7kDxPt1woyhOAR7I1TYzQxRgzOhV6SVGNinHRIwhmEOkE5NegWZNr2m2xSj4x5jGzCNJakfwxTm4SkXIdYUb3lJ0Azga1Uv6EFqJFBycQZjoE9TJBO3pp5tMlgIW7qMre4J6PjIaC3AAtre/5R2lBff/TIPsLYyXaFbWzu2hjKE7iq7BX+tA0+BN+v4xYqW6aZGpqgv9eRP8jgaHOnlyC/1JgKBIEfj07CuPLMQLltwfA3UW49g8JFqQJl+6nHLoPZ3i26aRZhz12jOsgcknX/YjXKYCwXv17AnDvgT81PPvUBHA92FThb89o/NeG05ygMzAwMp53NcBJIuOFmCa1qsgdhQ23iACw7DgiN9dAAUeFkfB8SvpRjcPhhxBEp5GuSo73r1ajX6EtXYbrcgFtgznUy3pwKPsG1L7BLT87KYvH0s4x/yjtjJ+iPrVxUlzHQEja6E7YJ9+EpCkJQWAfLWwBrXFpNCaaDRIM0wR6F94gI2OelEPKewDEfGK6fUN0Hmm00wtfR0bkay7tqKmAel71CEDAoZE2V2rrETp3ej3OkKD0jPPlz+H9n3bI/tjXhiUAqeGyp4ZTnhvp2lHE6Y8a+RpMGtBcxib4f0klnawAEjWm3XwM4MyF0fJX5y0LYstNAlCjghl1QIa0AjDo5xBMj6F5QL2DHHoN5+H/vYDRyFk4XI6NzXGOtix9zAcY81QmEVsFVFxi5vku3A891E7gjdCsMbUoNYlhYgyxXoZrehD+booAMEFV+MF0Ajah+idwb9fQgXeNHsgQxlgZ9l8fxYMq4w3CPh6iy1UbNH2Narv3QJ0723E8xWfkeaJnpGpuFKBNT8Bm6BmsjLb9Jz739wTgIYP/CK25NNIZyFdQ92ojy1qgkhSMCPiz0geg/BEcdy6XvvV/kLbtfIZZooDe1kNFkRjJTukI1zgW/D8ieJ+bf7PEPF8rDO1+fETX5gKAvI8w2BlFRG3EUA6TK8CUtWl3HoV78Ef5fO6/WMNKP1nhfjkEC6JBEqDJct+0rRNpcQJnSOYKJGrVBs3+h/DqoJbEc3SV6IaXRlTm9NVH8lBDIEiM90ITrnNzT9LUq4oQghkrzPdJee5jvEXDpyHGXTMz2lDMyKewRy9cKMoTgIfapD3Y2Y6RsdqWPbNZlcZNYT2bGN/rTD4H0g2MX/p9tuAK8MiP0Gr+I8xjlqAnCgxzDqDZbZ3c8shsvXmi4K+CI38NgfRDOEAydGI4Q68xmpFwOOn91URtCgreHIcs29KqWqfywv0rFA1r8Jc/oerX9/zHEOzOO6Lnf5tEOda10r2zB+5/H5RXVrP9UAl/He7XCzgrVlCTkw0D//VMgTGCi+QB5t50kSOmaGHOGGt+1QdttY+iQ0Wlzu6xfZ4Y/40B2FAl1FBPUUwNMQZb4L0VEPyZ4rMtw/+32v+LbbbV9QTg4ed0u+AuN8a/2vqbVwBvcf5Mrf2+AdAN7sn3PjZjvgiH6VF4fQQCt4fZdYm25DO5tAceY95YR1gAVrnwMccADP5/klYg5/chcCxBPaoQVDnr1M99guexMnz0FPdsbCqRj6jeehgFpCsSsTMkYH+SFqugbf/3a0TtE5PI9kwXTMK1eAZBpAN8pSIiO22HcjnPVgXGn5FYbUrwT01x8Qp89z0g4HtG3XKBoM/qPcczNkWrvDBjL7bkz9H9+5LnLTGfSc+1MTA1cwA7FfjXGMbCOei7FQqpC+zXRaj6P4EmO/EOgCcA993CTBG0R3ioewZJnpnZMpHLCzyUOQ65HQSmUUT9r7oHbXzO+z9hXqYI3Ffh80yMk1gaDuzvQjX2xlAa64gWQGbGII+VBOg1PgrB9H+LyP8Skf8If5biALVjCpqVaFWRGCc7tRxV9TUGeq1cTsJ13ZdL5kd6Bc9fZXzVdvhjOAxZxaxT5d/DXJfAM205vxKRb8NXNUd6Y9rbEqlYdR+Mb+GbsG4AwHF4rr4N++0Q7fEdXB8N2Gegus1gsMTR4RzqkWcQicrMc6+V9fQW8/P0ijMphZ+J7oUx5J45+tRz/xzvZYbP1MNztDAy13PsuTPDkvHlCcAXg5VSQxHbBSBnhKrFouITQ0ejm9UQrzGCfs+oddmNmGEzpF+AMD9DZalOhQNUDEvTGt8Nwf9V2Mh942OdXFEBJI9I+9O58A/SmuL8jxBYfw6fp48xjB6ibHVWCM4SaV8PQyv2H6QV+nmGA5mBem78za2wUoVE7C/SYi/+FH4/g08DwZZpxxXxYs50tKetjIDN1xBOeonqNlkxO7bKmE9tbvNQyoivpDWL+vtwXYYAFufYd/MQ9DJTYLC4UK39EgC6Je5JAiDyBMn/de3/JDKqTA0zRYGxzyGGNcJ7KtBNk0ggX6CT0TfJT2Gug9Ib5175ewJwn5UMkf452nOHhobTM2Id1uqxB93zHWzqNCLwU6EdV+KhF7TThkZV7ibB32qpU+b2RXhfGQA4BbLsPrJ4VmnpA5n43ERG1H5/rd7fSSuL+7+kbf8rqLFGmzRDwmCr7PqKluYoVKv/JCL/Eg7rDIeotix7EQMf2jBr9fZjSFbeY65Julf5AGOg++6OUa9isELbv0ACsAdtjENQZPtXuE5mkT22ScqAmRm1fSWtVfRrg6nhZ1+E66ZiQZ8M+C1FMsuAmwAvsEQicYKuU31DIPQBfAj6aMlPsA8ohT2US66/YBxahZ8v4aueUxkMjUZXKCNKRObblycAXxT8x6C95Ubc59AAmKgG10SCrVZz+ytUAa0aXw03L3J7BwjEu0Zh7qaa/8QwlAg4lg/POWFmkqHH1vqnKiETmARVzDQE0t9L2/r/V2nBdGc4cCpT3d+GrZBihv21iPwmJAM9wzg4Db/vG2wI55czIP7n4Xtoi7RE9yCT7mpg2ARAW9j78GHPEawKjLt20EkbRZLnVZrxqdlf9YbQ/3je7OOMOQQepzF7j3N17aScQatiEam0KfizBKVOWTJnNxCUYqfi+9CteBP+rAnP9buwF+dIEt6GhIVMpxwz/x1QYKc4d4bQQxijY8ok2+KlEk8CPAH4UpDfAea8PbS7djD7zYycbGEq6AKbdRSR4RWj301U/YmZ02l1+Mxk6dclAU1EBlgDviLXJQQlghM5msi+EH9wX3a+FxhLZLg+nPv/L2lb/38MlY2taO7qx81nYw+HdB/dBH025kjeyLg4xpxTwr95Fe7rBVgGxxC9KToiaJJEpJ4Tk+TuwdxnH9dGtS40SbDg1zzCGrHBPzGJ1GIDDF4sqHgfHUIWF40BoKZGj2QnPI8TuP6xqi+RZLFtrm6S70wHoblGq+CZtCOw/yQiv5MWr7AXvveRtJib34fvrZbFr8Krj/NRk0cdOxyGTgHHGUyO9tD16OGajCKjCF+eANzpgGMr7mXYWH1TCfdNNVIYDW1Kxar0LD2ulzg8KbhTGe44VQZ1IxQGeJeYNqGV6l1lK6vUsznwDXqQPAOAK3vkSrQ273eBavkdgIsUP5mGw+ZPof3/h/D72RcE/FX89aEZ+/Tw7GqA5CxW56960M7CtX6G9ugCegw/QfluiWfjKef/FpA3xvNRAUiqlejr8PmGAKKp7fUeEoBhJMmM/dwcydQEQkzlmld8tOvdNV09q6nBSp4Jfw7xLYoI9c11KSLCSZy7n9+g/Z+hCPkmdMH+TlrQ4l64HztQ31wi6VPA5xgjswVYCSM4HPaQFCRIIqiOmCOR6F/jleLLE4BrwX7cRIfhIX9ugmFMwGWBzPsC9JYSGewuDvMTPMAJkofCeL5X4JkPMT9tTFVUG/e0zICnxIAKJxD++WtoWQs233fhGlzlR267CjftDDRXjA/qiBnJDMIvf5HP+fwNApAqGaoO+PE9CcRQnOUgVDAvMN9OIjQuAfWTqGXlKVc47F5C6/4kfI9zoz0w70AHIDES10R06zPbg0HNi7BvdgxGokKSuYtDPWaWxHZujYClY5aZ2Qv1mo0EmFTuILD1jUZIAtpcYYI+rcMzI6lbYfyUwy+iwIiJiPvrkPMUF9oFDmpogIh65u2F5yBFZ2MXokR9vCdB0aVU3RneZ25A1yzA0juCon15AvC3h7UP9PI+QErP0QFIIOqzALVGOfUncGorMMPtg9P6EZudBh+szGcGrUtHQYtwVVT/boRNkJsgqdza96FSVtrZedhUr8N7Who6YxLh2VdG3vY6r4LGIOVTMwqpcTBd4JA/DlXzX0Jb8QcE99p0UajP/6U0IAqnjMPB9L2I/DYkSC+QFCYG3V+apE4tTrXK6gEtP8Y1X2KuuYDUcFckTVOTjGqVqZ2Jsan+9yMBTUz34xCSt3mEAZAYbQYdkcyMeVaC+12vSeu/ZzqNLwCyFTxHYvbGIiIaNEZXKkEXszDjsgvgaGhsdZMEMzFS55rknuPvChRBKqvdC+fojjmXRvg/mcHnDM24LzFdItvR5JiseQIQrK81TgB2jI77s/A6wCGWYyMugeJWaVIN/uemdaVtqUn4dz3jEzDAhihh8TpFa2yM+fDSdArO0Bl4hgN1CFpfikD0UdrZ+L+G17vwuZ6bDZRco1c/N9n5wKC4m4hZTYFgxkNEjAHOh9AGfxcqf7WE/XmFvWdtRif1PQuYaLvzH8Pre3SFkkgniIF7CT3z4/Dvdg2TguyABZ6V045ImrL9P0DbfgfVn4IjX0Mhk7S9AV5j0+5eJZS0SjFRW/85MAayZtV/Bke/tyGpfBuu365J2hMztjtHks75P7syKTRFdk1xUYIKfIY/a1YkfRJR+9RuzCfgC3gPGoyExqB55hGnQkoSUxCNgkRUWS0M3fZcLj0MHgsXkhiDNWcerHECsIsA+sJUL0NknRUC1SlazUTezs2MvoyIZWTmULS8f44AMmzQOuLep99nD9SbZeRwVXvVH6Wdkf9rqKhnUDPMDTVuiQPIenafhk1XYWwywkFQRT7PHBuagkecRb5Dq1+TAHUEm6Ad3kTGCs09BTqaGR1KO7f8VQj8KliT4x7UMCP5CO/yGq1vFV/Zg00w2QMTaDMch898iuuVPKH5D0djRKfv4xnbC8FLr0+GilzFk/ZN4tu/ocslbZ0n0LIfwNe+WXGduqz6NwjX8ZvQWfoalLohAI+12UtTAER7hjGSGexOvkJ//ygk2keQ/a5X0P0y8xxk8MmokAhnZpwxMN1L6kIkEROxMcYguyimKLE9AWiZWhqfMBYqH3h/2O4o3Tg9CVjDBIDUpJHxx6Z5D92pPhjP6Tkqc8spjwGbFqC6pAbsUxm71xRjgSEO1wu0AfcQYGdyOWMdQ2rzQ2ih/xGz9ATz/goz9yNwdkdGVOQUh8cSAJ2xcTucGgvdKQ4rJgCNsfP8ISQqH7Gplw/c4rOJ2Q5mmK8x99d7oY5jtXHvU7nhvrkeQ1jeapU8wr2ZYuRxgkOZnudi9AQe48CxnO/X0uIgnptO0z4SgD0j9jJE4jA2PO7kFtoP/Lx9mDBlpjXcrEE3IMV1eRM6AKr8x9HgEuOsJc6GGu1yiyHqraDP6nOmfgo/g3JXRZhCudEbSXA+q97GORIx7VzsGGzCwAha9QxGifduDMDgFOfIcXi/MyN/rGPV9yZhbh4JM5YaT4bGjK1kAzUrNi4BYJZbAWFemSTgwmhOn5m2fKz9vOrG19iUSaStlBpJTwEQiHMzbaVpdnweNsJrQ2FcQvNfg/ckbMo5KljOtfQz7yHLV7DaT0DZDwAG0uTmDD4DtnpPDP2LP+vE/J+F2WAPndUPjFnNHgL1LHzmqfEhVx61MioOw2Gueg05hJRYOdNEijiGJZgjtJu2Jk6PcdjFQJBfhy7GHu7hEM/AQD4Hue0gQRzcwdwqAf6AaPk5bG6nsIjtMhiQn0Ud/l4jebK00iW6acUKr5FeBPiXoPM2A0j5xND+Ypr5MQ1/2+Kfo/rNYTushkUjMy6oI9VzHsEZUTCtAOhTwtcMe4Bdt8eyAE4MfimNAJtXSX+vG0h1axIAqrOlqIQzo9muFdopwDjFHa1vraJdYtC8HBekpv1emvaZBhhNTk4QbFXop8QhMAFTQYU73qP6P0Egfm1EXUokAD+H79czvNxz02I8M0j2xLQmGwNKmgNH8diZM1unmvxpxT8Ln5n0RM5SF0gY9kJr97WhvNmKisqEAtVI7TjkQHbXAHHa6u2xOgCv4AdBZ7rGmNSQnjoy6obWGjm5hVAORxB8NpQGSi2O+pGDukRkn+sIqHQItb/v8JwcYjRUGjGfMmLTm2Dv95A0VBgtnYAZo8/Nu/D7iysCZmJU+Pqm86Qqoi+kxS68hfbDyFTGZLNQyjk3TCWbiJcQCeqbmXtl2FePFfxjY5WY86FNctmx8SSgYwnAzKDJz9GmYnV6BrBJcc+VqfVJjx0kc1SHiXkgU7QVz+UShJOG4F0ZvewSm/kU9ERt5elh8QamLTqXVPe6n1B1DaAwdo5Z9sWKuX0a2SDNCpMeeUTRIYKlBKjmnpFpXuA1R0fmbfi1zndfo9rPVtCVcnMPdwHuUqpVjjHOH+RSI+Ah9QFYwT8PAetb+RwL0cMsls9Xhkqud4VkdXMDRUkGhTGkhnMEE+3KzB4pGNgEqW+EdirTGSTfX+f+/yytpPSvw3PCzlBiuo8LdAAXYAKIkRCfotV/ZhKAd9LSfn8yDpO3LVbUD+NbabEx3+F56Jux1gzna24sz68KoglwBxJJgGpTNJQP3A1LjB9FZrpN2RUJQGPE4nx1LAG4QJaamxtYgztPkN99V6bM5odIPgrz8FcR/fXMUItmeFjrsDEbuZypT03nokKS00Mn4X14KR1S8QQTJAhnGJWQrzxFO/s2Aeqp5mSs6nnPM0P1Kw0TozIyzRNUbjR/ylYEuiRiOKWGOV+HhGIfYNAfwvs7Nspt1RcwHlZd/xwI7u+kNaf5h5AA8HkogI04RwKwDybKVRoQyS2q7ByBdABgmbayNdiljyAORCof6YwVMB0X4X6xg/JWWgEdTQC+C9dziPOPz9sce4kJTo6fV+D5PcGY8hjPygfgVCbXgOXYlevhvOmFz/FrEfnP0oIX30aAi+foWM4xylC2jMUopVewjkojrlbhe5WPAMBLImZU9FnIImPcxNAVfXU4AZhgc+Vm7l4BFf9QkqxJpPWc4lCvjN93fQVVJwfzoMEMPwHI7iKSxNSoeOdA3Sro8SBs1hSHzBF4xbbVtY5a7TXarYtI0LZaBrVJxkrIFV+YCusqWqUFEPVNsNhH4rUARVWR1os7JACJATKJ+Uwp9A/ehgP/78LXtxhP6LOpHSA1ltHvt39FZZZ8QdWtSdUhcAdnRlOgfITxyCAE7+9CFb8Tfu4RcDJ1uI7fhcD/a7BK3kIxMTMW21XEmXOCPaeA1Tn+32n4uT+En32MjtyJAZjWcrVmh+6DFMI9yun/dUhgfht+T5fNCToUDQCKc5xH6hD43GBdVmmHrOoAPAb6Po0ILqVGqjrW0bTgQAcBdjQBKFDFWtlb+6A9ZPC3My6KXCxv2OZiVr8MwVtBbFOAF4sVVLpqhWTwsWnzz9ERqVa0C9ftgbd2vcUNuxRJ5NmpVwT32OFWm25BCbxAzyCw+5B7PTC6CPUdRH162HMUaRqGn/EmtP7fAP2/Z5gJaUSut0LV2tyDj4QFUVm/igbgwF1QVB+qAuM8/3kI5t+He1KGKrsPHNE30mrm/3MI/q8NkyI1FF9qbSyBN9F5dwUKXoZK+720DJ+/hk7IOZKGKUTKrrsmTEAIMhzAPVRVMfcw+kgQHJsIoPgUAF9iRYZm9CEmsMdGovUj4zysNHtMrl2Mf0dp9rl3AzqYAFjt+WRFUGgeQVGqNO9laUBA170HtrHVICc3FersmsrIBsIlxgpsTZYPmBQ95ViguQNPXlHQ6nP/AqIsyYrgzwOuB42AEUCXFZgiNVwDVTnuIxzc6lvqzw+NUl+FQ/4ACnWcT/ciBli1kQoeYixwXxzpWMIU09ZQPY8pfubyATESDIhazddISvQaaMX8O7jiDSOVb2VAc8SZzIw8bopWvmJ5fgwJwM8Y93GEcJuunA2yqWmD9yImTrTcLs3ZusBZQhXH2rAG8khSSknowvin1I9YGDQRxkQsKaCJ2VPimjwBuOVNforg0yCoJsa2trwDwIX2wtPIBr3pg9hcIbLyUElRzGq2yxtHq+VXmOv+Z2ln5S9R2VyH/dBZe4ZRFNHUGaiBr41mQu8WM+8MYNN9o3SZAIT4XC5lsAlEtF2xEloV+j1LWP/2zFgok9u7tTVGLbFA9ThDcKmRiM2MRGz1QOC/HpKeMexuc+BCitABeAtWTUz9sFkReGuDPakj7fVZSAZ/CM/FR8MiWN4RJFebYE5w4gLMqdQE+SJyhpX48wyJ5xT4B3Z1clP41ABpn9xAxfC+rcgpVZyaBKBecXZb3JavjtsBP0W1SYpIaTbeXTPHeoUIUfMFCcpj0amyiM52V5MADcrfich/E5H/HoL/1+Gg768A/lk+sc7Ud814JjGqaUMYBr1EC3mCg6q+hn8+NMqXh9BpJ91uH8ps+1BttM9kiupb0AHI0QWpgU3JVowDkhsA0jgLn0B0qYJCnBotze4IRL0pO8IqeTbAToyA+J9BU2Jguiir/CditNHUqPP1YbS0MEylCdr9d0XIN0YXhdexgG11YSS9FxhbziACNsczMIEA2BE6CzugQw7wb5bGFfSj0WGpHyEBKIw4202TJg/8a5QAyBONICQyk7+Ph6dZQ390iVBouvpe1SzorbSI7n+RS2vU/hUHRRrxu9fgW0eCeYYqKwvt3ZcAA9JaNSbskkOdcBdArJdG6bCP4DYCh38PyYcVi8kBSBuhCxBjQdgWvqzQvLhODlgNoXoGgLZEN0KlvKf32AWwTIS+odhSGluBbmdyiaCv0elLIwh4CvBoMB3j/tagnPbM/agNZuhL1TMbY/jF76Vgz74BgVZQ65tg5j81suilYdr0IDZVo5vTAFR7DvDxkXEwfOhzznZB0ysEfp4Co+AJwAYkAc0aB+6HmLetg4RmCpW/F9By798gcUkiFXqz4pmwtKIDBJgXcimGMzdVESVdd01lvw/1tq+gQpdA2GeIYNozHO4k8n5V8riKiD6JaQM3EQ2M3hVJAHU63oXgkuA9UrwpNWqTyQPoI/Ths3EBdk0PIxNVP5yGzzszRlg9wzqyoMo+ErcKP68xrIFsxejsPrEXlRFGO8JzN0InZBb+Tu2vTzCyscp/Ga5nYbwMpnAb/AC9/3PzjDeP3K2tI2DJmyrA+vIEYGOq9YfaYJZitw6byfL5k3sAQGYrrhFdCt+GwLMLQyGlZ1boKuhc/xnaqwPj076HtmuJqnVgAF/JCh1/UqVqVI8ZHCkLtKjpba/JSRIJiGIMsI6hZtcYeeAhguJDdY8s6rs0gLTEYAT6mI2rYqTtslhuOUFugiSuMUZLtQFD5iuU6O4jKa8AJD6HxPgp3n8NDYRPUNBsDFPEYlKYHBLAOQO1kW6gxQNTPO96bvnyBMDXPYIxmzV4vwWC70UIsvkdwG63BR4q/7zB7PcjgnWFef5zzPt3UYmxlU13vQJqknlEc37VzD65QvRHDbXUSXOCrsErBMv8ChvqGVrBn0CZ1Bb5DsBj8wcGiNkxDdvbM7Tw2b6fGzzGfki8dpA40fb3AjoPKUR5CDJbGp+AHro11T0FyhqgYp39qzR1bhgMU4NBEIAia5O49Mx4aIFneQ4dknchCTjFtXzqM8qLNk8AfG1xN4RV6QdpbYy/hwHQ4AEq0AQ67M+lRZdn4dA8DcGwRjWmgkIvwTunfn+GNvUQymwVaIdDiO30b4DkrzGHFtO61tbxDyGIN7heB3ASbAw7poxQTwsAxOh214OHw0OgxBvDSKhwXxrQbDkPX0Y+Vy8EuAPQLBMYTFG1kwGHqHsNkufGOjq9xwS0McH5IwTB+hGK8QRKmD2j/0+dDBoYVWjpn2PUc2zsfs8jGiaPXekn5n549e8JgK8tXToP/VFEfi8toG4Pc8zrKuYvwR2oXXEJ8F6ByjrBfP8V5FoTA0YbwhJ7Dy1ZimMNoLCXXkNBLYD8rtGSXoQD/T146ho0D1E1Wv96VvM9jCuGaK3X+Ll0mFw8AEq8AvVO7bQLtO5P4IlxHumm5EgYpmA00AhInT3PoAPB/1tjpMD5+OyB/CH483IkHwOIP/GzFHi2BuhK9JCc9IxWQoLvO4E19gmUNR8L9HcdYPu6P/PlCYAv2Q7w5jxURX9Am30If/PMgLS+BCNAZkQW8VsfQo62FwL/G6D8MwRLDbJE8O+iEiUew9Iz6xXATU1ATkJAKpAALDEXVoAX1QNVKa4yALcSc+QdfKZTJAZLJAppRK+guWFiJcatsFlx2C9xbUYI2EdQ6/sAmlwPwMtdVM4LE7T3Ipbc57hWAxgwXYTr+SNsqq0ZUnPPya5iMLS7McQztTAdgNgIiXiSAbQEMnQBJobSOEfbvwva+h7wPQHw5euzinAi7Zzy3+TSFW0pl1oAPfPKrgDT3eTnLaEWR4GYFGOAAdrqO6j+C1SlVsa4ZwBpFYKdtTOtDfWsgn+7Br8lDvwawWkIvrwi5tW+dmmc9WpUwXshAXgVrvcJWu4xqt9NAKSWhphekzzURpf+HIFYEx5Frp8iEXwO3EWOa6qdhDF08QfAZtTgzXO2r7bcP4YElMnQ4gFGHzUSPE0ABkjimoidd0xLn8lAH06bJZKIGb5P5W12TwB8+ZKOAwHPpNVgH8Gx7yXkdjXo7cDNbmBQ28ktDuFTKKIpBbBGddk31qXWn72AkEwJ0FqK1nyF6jo1Rigl2rVafV7AgladIkdQdtOA8MzoDPTALxdcFyuUNQhJwB6+Z/KF1Ct2U3Lw2Qtz3WJVYIHkLwkdgBRz/AUCHP08CnSPaiDqa0gM87pxtKOdgWNpsRTv0Wmo71F++Tow4NJY/Cb4bIVJQCh6lUWut5j/W3jg9wTAl691oi9Ow2Gs4iU/hKpvhIpHuffPwus55Hh7Zv6dXAHGOofV6ykqrgTCOykU8hrjLz/DmKBGkjA1xixspacG6T5FsD+G/e2ZCX4HcukmqXiDMWh7+TX0yco4cSb3THNLIoZGYqS5r+rGzNEWP4JoToGuRR259lr9S7hOU4jqiHk/CsCbwBjoBDz7qel+PGSbujZa96mRoq4jipTUhSgAIkwj37dyHr0nAL58rVMCoBXqaTjkT0I3YIyWOr3jX0orF/xt+PoyBIpxRPo1XWG4sgRffGmMfrTS1w5BGrF5raET8BFVdR8vK0WbYN6rfPy/ogq9gPxugtb3DGj3BBW+GGnb1HREanQa5gZVX9yjy1pj5LPrWwQhKhSS+SBgURT4NzVYEUskH2fAAGTGDGiGjs+FmZE/hh7+VVS4eoVPyE3+TxJh/njg9wTAl6+10y4gL/sCToxa5aRQdTuUFsimNrJfA6y3D+rdEDPj1LSrOT+1ktIlUOTTiCtZCRoggYQDSNmqEdABlN4EgL2PIfir+9yJ4X5rckFDmgLBkGOQsWEpJEaDfQqthdPwdX5PlLDagP9iHP9VnhppRCfBqufpyOUi/N0E3YAKHREd69QwOjqCvgTtdM/RMaieOGjetVr3Kt+XJwC+ZNM8HWhZGpP7zUPwfCctgOs/pKXqqZXwK4wJXoSvO2gH90Db0xnxFAGlAF/7AwJzbSrbxnDGM3zvA2kpjV+hO5EB6HUWqv6/hCTgQwhKSyPyUuIzUyv+FB2G3fAZleLH4EsrXFU5/BC+Tu7JDrYxwD7bkk4i1Ed6NAygpthDR6Awo5gZOkUFAINMEpfoIp2FrspHVPqk2nUh+Pvy5QmAL1+3aGXSKU0D6Z9DoNVE4LW0Ij/f45CnzC019hV/cAYEtSYAH4Gsr695bwnoWYfGfOYcSH4KwrwPwfgUQjT0RO8b4R4NXBm08hVMtgdxmQrz9TkAhqoK9wEc+eYecRyrrkkWGcMIlBR3kQAoELM01D2BKuAMIkg9MCJSjFc+hGt8aoCeXeDD+/LlCYAvX1+AGahMInAqly3eU3CpdZ6vmgKUHp5ADOY9/uwCI4DZLYBVKSpLfa/T8LMJIqTe+8UK2lljnAhTo/jWg1/BBO9bkGwsETQJfLvPDsAq9cnEdEYyA3QTY9s7xPvOoNg4NEA+ZU7kUGLcARtCr68mO2cQVmKnx4O/L08AfPla40SgMhKjmXGCUwrYMex4C3Dm34XuwV/gkDc1c/fqFkHSOhAuYfuaIHlZYq49vQaElhq65Bzt78ZwwjVQstuxMD4Ap0YjXx7B5ClDu573LzfJgYDGp1iPcfjzc4AEG2g20AVxFdNjbqp/F6Px5QmAL18bRCNcopXfQ7V/jOpfEHwnQOK/h8Le0nComzsKDenc+cTQvBq06MtrAlKN90sO+QLqgKURE6rkUkyJegM0yJk/MvLdCiYlCOIJRhw1NBjGEGKqwRLpwd2vj6RuGn59hs/JLk6BzpFX/748AfDla4M6AQU4+yX45SNUiDWoYVNI0F6Y6rC5B3VDVuwxlPxVs/PGzP0buPTNQH+zre0MAMe+kQk+BtVw+UBVcBIRFqqNbHEGQGQDrEJpOjg59A703/SBCxigw3OKjoYq/B2hwzJ3frwvTwB8+drsJGBuOOMDBI0cIEK2hBfGJU86onlOB7mZUdgr4Xy3gCjRIYB9NL1RC+FPhm0g92yznBrNhMYwGRpDC6zwOVMkMGMkC7kBE2bQWRDjHqg4hyN81sUT8Px9+fIEwJcveVwaYW2CCvEABNJRAKjq6Ey4QWIyNwA6BngVBoolM6WhAFq2wX0H/9zM4itzT6pIZ2AO1b8eugMSUcWj0FEK2+ILyCifQFDJg78vTwB8+dpSlkACvf4CtL8SgbLpeFLTrEDbJxFxoiVofzlsd6cYHdRGLEjuec6fRkYbtbkHxG0sDLivMmC+GaSFxbz3Ah4Ix6j6iXFwwJ8vTwB8+dpShUHOmtOI3nqzJroINxHimRtb4BLVcAnxHbnCqOc+EoHmCmZEgySgMM53uXyuezDDuGCGgF9DZyGBeRA/qwd+X54A+PLliUC0zb8pgLDa6Okfy6U2QAUwXIn5eWESo8eSehZ0ZhokKbXxLqDYUw1L3ylUAGf4/AuIJHnw9+UJgC9fvjZaN52dDG39K02ukJYmV0McaYGRCC2CH+I91SssgK1csJVVtp+Hzn9nYGvMMTooTdLgwd+XJwC+fPmSbQA+lqiAGwTLHpQIL6Al8NDJSG0SgdswI9j6nwDEuQBdcwaPg7nh9nvw9+UJgC9fvrZqvKHUP22b94F3sGJD1QPgHyw7gZX9bT/LAoJOKgu8gIPfEtX+0vn9vnxdrqRpfB/48rVlKwU1LoXCnmUNpKiyH4oF8SXsgtS4NQ6N0t8CFX/VYQqnL1+eAPjy5evx9j6CfhIJrIkB33WVAaHmQfpK0OUoTcXvh50vX54A+PLl64bJwTqAIjN0LK4DF/ry5csTAF++fG1Y0iK30EPw5UscBOjLly9fshEAR1++fMntQDS+fPny5cuXL08AfPny5cuXL1+eAPjy5cuXL1++PAHw5cuXL1++fHkC4MuXL1++fPnyBMCXL1++fPny5QmAL1++fPny5csTAF++fPny5cuXJwC+fPny5cuXL08AfPny5cuXL1+eAPjy5cuXL1++PAHw5cuXL1++fHkC4MuXL1++fPnyBMCXL1++fPnydZv1/wOttdys/F54GAAAAABJRU5ErkJggg==';

  // Atatürk portresi ve imzası (Erzincan yamacındaki gibi), kuleye dönük
  const portraitBuilder = new MeshBuilder();
  (function buildPortrait() {
    const R = 20420, H = 2500, W = H * 0.5, y0 = 250;
    const ca = Math.cos(PORTRAIT_ANGLE), sa = Math.sin(PORTRAIT_ANGLE);
    const p = (side, y) => [ca * R - sa * side * W * 0.5, y, sa * R + ca * side * W * 0.5];
    portraitBuilder.addQuad(p(-1, y0), p(1, y0), p(1, y0 + H), p(-1, y0 + H), [-ca, 0, -sa], [1.35, 1.35, 1.35, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]);
  })();
  const meshPortrait = portraitBuilder.upload();
  let portraitTex = null;
  const portraitImg = new Image();
  portraitImg.onload = () => { portraitTex = uploadCanvasTexture(portraitImg); };
  portraitImg.src = 'data:image/png;base64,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';

  const worldMarkingsBuilder = new MeshBuilder();

  // --- REALISTIC CONCRETE APRONS, TAXILANES & FULL ERA SAFETY CLEARANCE ENVELOPES (1000248835.jpg!) ---
  AIRPORT.APRONS.forEach((ap) => {
    pavementBuilder.addExtrudedPolygon(ap.polygon, 0, 0.05, [0.38, 0.39, 0.40, 1], [0.49, 0.50, 0.50, 1]);
    if (ap.taxilanePts && ap.taxilanePts.length > 1) {
      worldMarkingsBuilder.addPolylineRibbon(ap.taxilanePts, 0.58, 0.072, [0.96, 0.78, 0.12, 1]);
    }
  });

  // Jetway Underpass Service Roads (dark road strip + white lane borders + dashed white centerline under jetbridges!)
  if (AIRPORT.SERVICE_ROADS) {
    AIRPORT.SERVICE_ROADS.forEach((sr) => {
      pavementBuilder.addPolylineRibbon(sr.points, sr.width, 0.064, [0.24, 0.27, 0.31, 1]);
      const hw = sr.width * 0.46;
      const leftEdge = [];
      const rightEdge = [];
      for (let i = 0; i < sr.points.length; i++) {
        const prev = sr.points[Math.max(0, i - 1)];
        const next = sr.points[Math.min(sr.points.length - 1, i + 1)];
        const dx = next[0] - prev[0];
        const dz = next[1] - prev[1];
        const len = Math.max(0.1, Math.hypot(dx, dz));
        const nx = -dz / len;
        const nz = dx / len;
        leftEdge.push([sr.points[i][0] + nx * hw, sr.points[i][1] + nz * hw]);
        rightEdge.push([sr.points[i][0] - nx * hw, sr.points[i][1] - nz * hw]);
      }
      worldMarkingsBuilder.addPolylineRibbon(leftEdge, 0.38, 0.073, [0.92, 0.94, 0.96, 1]);
      worldMarkingsBuilder.addPolylineRibbon(rightEdge, 0.38, 0.073, [0.92, 0.94, 0.96, 1]);
      // Dashed centerline along jetway underpass road
      for (let i = 0; i < sr.points.length - 1; i++) {
        const [x1, z1] = sr.points[i];
        const [x2, z2] = sr.points[i + 1];
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        const dashes = Math.max(1, Math.floor(segLen / 10));
        for (let k = 0; k < dashes; k++) {
          const t0 = k / dashes;
          const t1 = Math.min(1, t0 + 0.45 / dashes);
          worldMarkingsBuilder.addPolylineRibbon(
            [[x1 + (x2 - x1) * t0, z1 + (z2 - z1) * t0], [x1 + (x2 - x1) * t1, z1 + (z2 - z1) * t1]],
            0.28,
            0.074,
            [0.95, 0.96, 0.98, 1]
          );
        }
      }
    });
  }

  // Equipment Restraint Area (ERA) Chamfered White + Red Safety Envelopes + GSE Staging Boxes for EVERY Stand!
  AIRPORT.WAYPOINTS.filter((w) => w.category === 'stand').forEach((st) => {
    const noseAng = typeof st.standNoseAngleRad === 'number' ? st.standNoseAngleRad : Math.PI * 0.5;
    const fx = Math.cos(noseAng); // +f points toward nose / gate
    const fz = Math.sin(noseAng);
    const rx = -fz;               // +r points starboard (right)
    const rz = fx;
    const pt = (f, r) => [st.x + fx * f + rx * r, st.y + fz * f + rz * r];

    const padPoly = [pt(-18, -15), pt(18, -15), pt(18, 15), pt(-18, 15)];
    pavementBuilder.addExtrudedPolygon(padPoly, 0.05, 0.058, [0.49, 0.50, 0.50, 1], [0.49, 0.50, 0.50, 1]);

    const whiteLine = [0.95, 0.96, 0.98, 1];
    const redLine = [0.88, 0.20, 0.20, 1];
    const yelLine = [0.96, 0.78, 0.12, 1];

    // Outer Chamfered Octagonal White ERA Safety Clearance Line (matching real apron photo 1000248835.jpg!)
    const eraPoly = [
      pt(20.5, -9.2), pt(20.5, 9.2),
      pt(6.5, 19.8),  pt(-8.8, 19.8),
      pt(-22.5, 10.5), pt(-22.5, -10.5),
      pt(-8.8, -19.8), pt(6.5, -19.8),
      pt(20.5, -9.2)
    ];
    worldMarkingsBuilder.addPolylineRibbon(eraPoly, 0.52, 0.074, whiteLine);

    // Inner Red Equipment Restraint Line
    const redEra = [
      pt(19.2, -8.5), pt(19.2, 8.5),
      pt(5.8, 18.4),  pt(-8.2, 18.4),
      pt(-21.2, 9.8), pt(-21.2, -9.8),
      pt(-8.2, -18.4), pt(5.8, -18.4),
      pt(19.2, -8.5)
    ];
    worldMarkingsBuilder.addPolylineRibbon(redEra, 0.34, 0.076, redLine);

    // White GSE Equipment Staging Box safely to starboard-front of stand
    const gseBox = [pt(8.0, 11.2), pt(17.5, 11.2), pt(17.5, 17.5), pt(8.0, 17.5), pt(8.0, 11.2)];
    worldMarkingsBuilder.addPolylineRibbon(gseBox, 0.35, 0.075, whiteLine);

    // If stand has jetbridge, draw red jetbridge wheel safety box on port-front side
    if (st.hasJetbridge && AIRPORT.JETBRIDGES.length) {
      const jbZone = [pt(6.5, -15.5), pt(18.0, -15.5), pt(18.0, -6.0), pt(6.5, -6.0), pt(6.5, -15.5)];
      worldMarkingsBuilder.addPolylineRibbon(jbZone, 0.38, 0.075, redLine);
      worldMarkingsBuilder.addPolylineRibbon([pt(6.5, -15.5), pt(18.0, -6.0)], 0.28, 0.075, redLine);
      worldMarkingsBuilder.addPolylineRibbon([pt(18.0, -15.5), pt(6.5, -6.0)], 0.28, 0.075, redLine);
    }

    // Yellow lead-in centerline & multi-type nosewheel stop-bars
    worldMarkingsBuilder.addPolylineRibbon([pt(-16, 0), pt(14.5, 0)], 0.60, 0.078, yelLine);
    worldMarkingsBuilder.addPolylineRibbon([pt(13.5, -4.4), pt(13.5, 4.4)], 0.80, 0.079, yelLine);
    worldMarkingsBuilder.addPolylineRibbon([pt(10.0, -3.2), pt(10.0, 3.2)], 0.52, 0.079, whiteLine);
    worldMarkingsBuilder.addPolylineRibbon([pt(6.8, -2.6), pt(6.8, 2.6)], 0.45, 0.079, whiteLine);
  });

  // --- FLARED TAXIWAY INTERSECTION FILLETS & TAXIWAYS ---
  if (AIRPORT.TAXIWAY_FILLETS) {
    AIRPORT.TAXIWAY_FILLETS.forEach((poly) => {
      pavementBuilder.addExtrudedPolygon(poly, 0, 0.076, [0.22, 0.26, 0.30, 1], [0.17, 0.20, 0.24, 1]);
    });
  }

  AIRPORT.TAXIWAYS.forEach((twy) => {
    pavementBuilder.addPolylineRibbon(twy.points, twy.width + 4.5, 0.055, [0.22, 0.26, 0.30, 1]);
    pavementBuilder.addPolylineRibbon(twy.points, twy.width, 0.075, [0.17, 0.20, 0.24, 1]);
    worldMarkingsBuilder.addPolylineRibbon(twy.points, 0.58, 0.096, [0.97, 0.80, 0.12, 1]);
  });

  // --- CURVED YELLOW TAXIWAY LEAD-ON / LEAD-OFF LINES ONTO RUNWAYS & APRONS ---
  if (AIRPORT.YELLOW_TAXI_ARCS) {
    AIRPORT.YELLOW_TAXI_ARCS.forEach((arc) => {
      if (arc && arc.length >= 2) {
        worldMarkingsBuilder.addPolylineRibbon(arc, 0.56, 0.138, [0.98, 0.82, 0.12, 1]);
      }
    });
  }

  // Apron 5 hareket noktaları (kırmızı)
  AIRPORT.WAYPOINTS.filter((w) => w.category === 'pushback' && w.apronId === 'APRON_5').forEach((w) => {
    worldMarkingsBuilder.addPolylineRibbon([[w.x - 2.2, w.y], [w.x + 2.2, w.y]], 4.4, 0.142, [0.09, 0.11, 0.14, 1]);
    worldMarkingsBuilder.addPolylineRibbon([[w.x - 1.6, w.y], [w.x + 1.6, w.y]], 3.2, 0.146, [0.94, 0.27, 0.27, 1]);
  });

  // --- RUNWAY HOLD-SHORT BARS & ELEVATED WIG-WAG GUARD LIGHTS ---
  if (AIRPORT.HOLD_SHORT_BARS) {
    AIRPORT.HOLD_SHORT_BARS.forEach((hb) => {
      const dx = hb.x2 - hb.x1;
      const dz = hb.y2 - hb.y1;
      const len = Math.max(1, Math.hypot(dx, dz));
      const px = -dz / len;
      const pz = dx / len;
      worldMarkingsBuilder.addPolylineRibbon([[hb.x1, hb.y1], [hb.x2, hb.y2]], 3.2, 0.133, [0.82, 0.14, 0.14, 1]);
      worldMarkingsBuilder.addPolylineRibbon(
        [[hb.x1 + px * 0.75, hb.y1 + pz * 0.75], [hb.x2 + px * 0.75, hb.y2 + pz * 0.75]],
        0.55,
        0.139,
        [0.98, 0.84, 0.12, 1]
      );
      worldMarkingsBuilder.addPolylineRibbon(
        [[hb.x1 - px * 0.75, hb.y1 - pz * 0.75], [hb.x2 - px * 0.75, hb.y2 - pz * 0.75]],
        0.55,
        0.139,
        [0.98, 0.84, 0.12, 1]
      );
      worldLightsBuilder.addBox(hb.x1 - (dx / len) * 1.6, 0.75, hb.y1 - (dz / len) * 1.6, 1.1, 0.9, 1.1, [1.0, 0.72, 0.08, 1]);
      worldLightsBuilder.addBox(hb.x2 + (dx / len) * 1.6, 0.75, hb.y2 + (dz / len) * 1.6, 1.1, 0.9, 1.1, [1.0, 0.72, 0.08, 1]);
    });
  }

  function buildRunwayMesh(rwy) {
    const mb = new MeshBuilder();
    const hw = rwy.width * 0.5;
    mb.addQuad(
      [rwy.xStart, 0.12, rwy.y - hw],
      [rwy.xStart, 0.12, rwy.y + hw],
      [rwy.xEnd, 0.12, rwy.y + hw],
      [rwy.xEnd, 0.12, rwy.y - hw],
      [0, 1, 0],
      [1, 1, 1, 1],
      [[0, 0], [0, 1], [1, 1], [1, 0]]
    );
    return mb.upload();
  }
  const meshRwy03L = buildRunwayMesh(AIRPORT.RUNWAYS[0]);
  const meshRwy03R = buildRunwayMesh(AIRPORT.RUNWAYS[1]);

  AIRPORT.RUNWAYS.forEach((rwy) => {
    const hw = rwy.width * 0.5 + 1.5;
    [-1, 1].forEach((side) => worldMarkingsBuilder.addPolylineRibbon([[rwy.xStart, rwy.y + side * (hw + 1.5)], [rwy.xEnd, rwy.y + side * (hw + 1.5)]], 1.8, 0.14, [0.97, 0.97, 0.94, 1]));
    for (let x = rwy.xStart; x <= rwy.xEnd; x += 60) {
      worldLightsBuilder.addBox(x, 0.45, rwy.y - hw, 1.1, 0.7, 1.1, [1.0, 0.96, 0.84, 1]);
      worldLightsBuilder.addBox(x, 0.45, rwy.y + hw, 1.1, 0.7, 1.1, [1.0, 0.96, 0.84, 1]);
    }
    const papiZ = rwy.y - hw - 12;
    [0, 4, 8, 12].forEach((off, idx) => {
      const col = idx < 2 ? [1.0, 0.98, 0.92, 1] : [1.0, 0.16, 0.16, 1];
      worldLightsBuilder.addBox(rwy.xStart + 320, 0.8, papiZ - off, 1.8, 0.9, 1.8, col);
      worldLightsBuilder.addBox(rwy.xEnd - 320, 0.8, papiZ - off, 1.8, 0.9, 1.8, col);
    });
    for (let d = 50; d <= 450; d += 50) {
      worldLightsBuilder.addBox(rwy.xStart - d, 0.7, rwy.y, 1.2, 0.7, 9, [1.0, 0.95, 0.80, 1]);
      worldLightsBuilder.addBox(rwy.xEnd + d, 0.7, rwy.y, 1.2, 0.7, 9, [1.0, 0.95, 0.80, 1]);
    }
  });

  // Eşik ışıkları: pist boşken yeşil, meşgulken kırmızı
  const thresholdLights = AIRPORT.RUNWAYS.map((rwy) => {
    const build = (col) => {
      const mb = new MeshBuilder();
      const hw = rwy.width * 0.5 + 1.5;
      [rwy.xStart + 2, rwy.xEnd - 2].forEach((x) => {
        for (let z = rwy.y - hw + 2; z <= rwy.y + hw - 2; z += 4.5) mb.addBox(x, 0.45, z, 1.2, 0.6, 1.2, col);
        mb.addBox(x, 0.5, rwy.y, 5, 0.6, rwy.width + 36, col);
        [-1, 1].forEach((side) => [8, 13, 18].forEach((off) => mb.addBox(x, 1.6, rwy.y + side * (rwy.width * 0.5 + off), 2.4, 2.4, 2.4, col)));
      });
      return mb.upload();
    };
    return { rwy, free: build([0.1, 1.0, 0.35, 1]), busy: build([1.0, 0.1, 0.1, 1]) };
  });
  // Pist meşgul: eşikler arasında, yerde ya da 40 m altında bir araç/uçak var
  const isRunwayBusy = (rwy) => Array.from(acRenderMap.values()).some((a) =>
    Math.abs(a.ry - rwy.y) <= 30 && a.rx >= rwy.xStart - 30 && a.rx <= rwy.xEnd + 30 && a.rz < 40);

  // --- TERMINAL BUILDINGS, ELEVATED 3D PASSENGER JETBRIDGES (Clearance for buses underneath!) & FLOODLIGHTS ---
  // Modern terminal mimarisi: dalgalı koyu metal çatı, sıcak ışıklı yüksek cam cephe, oval ışıklıklar
  function addModernBuilding(mb, glow, b) {
    let area = 0, per = 0;
    b.polygon.forEach(([x1, z1], i) => {
      const [x2, z2] = b.polygon[(i + 1) % b.polygon.length];
      area += x1 * z2 - x2 * z1;
      per += Math.hypot(x2 - x1, z2 - z1);
    });
    // Dalga eğrisi pürüzsüz olsun diye uzun kenarları böl
    const src = area > 0 ? b.polygon.slice() : b.polygon.slice().reverse();
    const poly = [];
    src.forEach(([x1, z1], i) => {
      const [x2, z2] = src[(i + 1) % src.length];
      const parts = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 8));
      for (let k = 0; k < parts; k++) poly.push([x1 + (x2 - x1) * k / parts, z1 + (z2 - z1) * k / parts]);
    });
    const n = poly.length, width = Math.abs(area) / per, h = b.height;
    const edgeN = poly.map(([x1, z1], i) => {
      const [x2, z2] = poly[(i + 1) % n];
      const l = Math.max(0.001, Math.hypot(x2 - x1, z2 - z1));
      return [(z2 - z1) / l, -(x2 - x1) / l, l];
    });
    // Dalga konuma bağlı: karşılıklı iki cephe birlikte yükselip alçalır
    const wave = poly.map(([x, z]) => Math.sin((x + z * 0.6) * Math.PI * 2 / 85) * h * 0.3);
    // d > 0 dışa, d < 0 içe öteleme; y sayı ya da köşe başına fonksiyon
    const ring = (d, y) => poly.map(([x, z], i) => {
      const a = edgeN[(i + n - 1) % n], c = edgeN[i];
      const k = d / Math.max(0.5, 1 + a[0] * c[0] + a[1] * c[1]);
      return [x + (a[0] + c[0]) * k, typeof y === 'function' ? y(i) : y, z + (a[1] + c[1]) * k];
    });
    const along = [0];
    edgeN.forEach((e) => along.push(along[along.length - 1] + e[2]));
    const band = (lo, hi, col, target = mb, mat = 0, tLo = 0, tHi = 0) => {
      const faces = lo.map((_, i) => {
        const j = (i + 1) % n;
        const u = [lo[j][0] - lo[i][0], lo[j][1] - lo[i][1], lo[j][2] - lo[i][2]];
        const v = [hi[i][0] - lo[i][0], hi[i][1] - lo[i][1], hi[i][2] - lo[i][2]];
        let m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.max(0.001, Math.hypot(m[0], m[1], m[2])) * (m[1] < -0.001 ? -1 : 1);
        return Math.abs(m[1]) < 0.001 ? [edgeN[i][0], 0, edgeN[i][1]] : [m[0] / l, m[1] / l, m[2] / l];
      });
      // Komşu yüzlerin normalini yumuşak geçişte birleştir (keskin köşeler korunur)
      const smooth = (i, k) => {
        const a = faces[i], c = faces[(k + n) % n];
        if (a[0] * c[0] + a[1] * c[1] + a[2] * c[2] < 0.8) return a;
        const m = [a[0] + c[0], a[1] + c[1], a[2] + c[2]], l = Math.hypot(m[0], m[1], m[2]);
        return [m[0] / l, m[1] / l, m[2] / l];
      };
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, n0 = smooth(i, i - 1), n1 = smooth(i, i + 1);
        const v = (p, m, t, k) => target.pushVert(p[0], p[1], p[2], m[0], m[1], m[2], col[0], col[1], col[2], col[3], along[k], mat === 6 ? 6.5 : mat ? mat + t * 0.9 : 0);
        v(lo[i], n0, tLo, i); v(lo[j], n1, tLo, i + 1); v(hi[j], n1, tHi, i + 1);
        v(lo[i], n0, tLo, i); v(hi[j], n1, tHi, i + 1); v(hi[i], n0, tHi, i);
      }
    };
    const metal = [0.30, 0.33, 0.39, 1], metalHi = [0.38, 0.41, 0.47, 1], rib = [0.66, 0.69, 0.74, 1];
    const warm = [0.98, 0.86, 0.50, 1], warmHi = [0.72, 0.74, 0.58, 1], frame = [0.22, 0.24, 0.28, 1];
    const at = (f, add) => (i) => h + wave[i] * f + add;

    // Cephe: koyu kaide, dalgaya uyan ışıklı cam, kat çizgileri
    band(ring(0, 0), ring(0, 1), frame);
    band(ring(0, 1), ring(0, (i) => (h + wave[i]) * 0.45), warm, glow, 5, 0, 0.45);
    band(ring(0, (i) => (h + wave[i]) * 0.45), ring(0, at(1, 0)), warmHi, glow, 5, 0.45, 1);
    poly.forEach(([x1, z1], i) => {
      const [nx, nz] = edgeN[i], y = h + wave[i];
      mb.addBox(x1 + nx * 0.2, y * 0.5, z1 + nz * 0.2, 0.22, y, 0.22, [0.55, 0.58, 0.63, 1]);
    });
    // Kalın dalgalı saçak ve yumuşak kavisli metal çatı
    const eave = ring(4.5, at(1, 0)), lip = ring(5, at(1, 2.2));
    band(ring(0, at(1, -0.1)), eave, frame);
    band(eave, lip, metalHi, mb, 6);
    const r0 = ring(3.6, at(1, 2.6));
    band(lip, r0, rib);
    const r1 = ring(-width * 0.08, at(0.7, 5)), r1b = ring(-width * 0.095, at(0.66, 5.3));
    const r2 = ring(-width * 0.2, at(0.35, 6.4)), r2b = ring(-width * 0.215, at(0.3, 6.6));
    const r3 = ring(-width * 0.3, h + 7);
    band(r0, r1, metal, mb, 6);
    band(r1, r1b, rib);
    band(r1b, r2, metalHi, mb, 6);
    band(r2, r2b, rib);
    band(r2b, r3, metal, mb, 6);
    // Çatı kapağı (içbükey plan için kulak kesme üçgenlemesi)
    const cross = (a, c, d) => (c[0] - a[0]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[0] - a[0]);
    const idx = r3.map((_, i) => i);
    while (idx.length >= 3) {
      let ear = idx.findIndex((cur, k) => {
        const A = r3[idx[(k + idx.length - 1) % idx.length]], B = r3[cur], C = r3[idx[(k + 1) % idx.length]];
        return cross(A, B, C) > 0 && !idx.some((q) => {
          const P = r3[q];
          return P !== A && P !== B && P !== C && cross(A, B, P) >= 0 && cross(B, C, P) >= 0 && cross(C, A, P) >= 0;
        });
      });
      if (ear < 0) ear = 0;
      mb.addTri(r3[idx[(ear + idx.length - 1) % idx.length]], r3[idx[ear]], r3[idx[(ear + 1) % idx.length]], [0, 1, 0], metalHi, [0, 6.5], [0, 6.5], [0, 6.5]);
      idx.splice(ear, 1);
    }
    // Sırt boyunca oval sarı ışıklıklar
    const placed = [];
    poly.forEach(([x, z], i) => {
      const [nx, nz] = edgeN[i];
      let depth = Infinity; // karşı cepheye uzaklık
      for (let k = 0; k < n; k++) {
        const [ax, az] = poly[k], [bx, bz] = poly[(k + 1) % n];
        const ex = bx - ax, ez = bz - az, den = ex * nz - ez * nx;
        if (Math.abs(den) < 1e-6) continue;
        const t = (ex * (z - az) - ez * (x - ax)) / den, u = (nz * (x - ax) - nx * (z - az)) / den;
        if (t > 1 && t < depth && u >= 0 && u <= 1) depth = t;
      }
      if (!isFinite(depth) || depth < 24) return;
      const cx = x - nx * depth * 0.5, cz = z - nz * depth * 0.5;
      if (placed.some(([px, pz]) => Math.hypot(px - cx, pz - cz) < 34)) return;
      placed.push([cx, cz]);
      const rw = Math.min(12, depth * 0.2), rl = 4;
      const pt = (a) => [cx - nz * Math.cos(a) * rw + nx * Math.sin(a) * rl, h + 7.15, cz + nx * Math.cos(a) * rw + nz * Math.sin(a) * rl];
      // Oval tamamen düz çatının üstünde değilse çizme (dar kol ve köşelerde taşmasın)
      const onRoof = ([px, , pz]) => r3.reduce((inside, p1, k) => {
        const p2 = r3[(k + 1) % r3.length];
        return (p1[2] > pz) !== (p2[2] > pz) && px < p1[0] + (p2[0] - p1[0]) * (pz - p1[2]) / (p2[2] - p1[2]) ? !inside : inside;
      }, false);
      if (!Array.from({ length: 12 }, (_, k) => pt(k * Math.PI / 6)).every(onRoof)) { placed.pop(); return; }
      // Halkalar: [ölçek, yükseklik]; beton/alüminyum kaide üzerine bombeli cam
      const at2 = (k, sc, y) => {
        const a = (k / 24) * Math.PI * 2;
        const lx = Math.cos(a) * rw * sc, lz = Math.sin(a) * rl * sc;
        return { p: [cx - nz * lx + nx * lz, h + y, cz + nx * lx + nz * lz], lx, a };
      };
      const vert = (q, m, col, uy) => mb.pushVert(q.p[0], q.p[1], q.p[2], m[0], m[1], m[2], col[0], col[1], col[2], 1, q.lx + 20, uy);
      const radial = (a, tilt) => {
        const ox = -nz * Math.cos(a) * rl + nx * Math.sin(a) * rw, oz = nx * Math.cos(a) * rl + nz * Math.sin(a) * rw;
        const l = Math.hypot(ox, oz) || 1, k = Math.sin(tilt);
        return [(ox / l) * k, Math.cos(tilt), (oz / l) * k];
      };
      const strip = (s0, y0, s1, y1, t0, t1, col, u0, u1) => {
        for (let k = 0; k < 24; k++) {
          const A = at2(k, s0, y0), B = at2(k + 1, s0, y0), C = at2(k + 1, s1, y1), D = at2(k, s1, y1);
          vert(A, radial(A.a, t0), col, u0); vert(B, radial(B.a, t0), col, u0); vert(C, radial(C.a, t1), col, u1);
          vert(A, radial(A.a, t0), col, u0); vert(C, radial(C.a, t1), col, u1); vert(D, radial(D.a, t1), col, u1);
        }
      };
      const curb = [0.54, 0.54, 0.55], trim = [0.78, 0.74, 0.66], pane = [0.16, 0.24, 0.32];
      strip(1.22, 7.04, 1.45, 7.03, 0, 0, [0.38, 0.41, 0.47], 8.0, 8.9);
      strip(1.22, 7.02, 1.12, 7.75, 1.2, 1.2, curb, 0, 0);
      strip(1.12, 7.75, 1.0, 7.8, 0, 0, trim, 0, 0);
      strip(1.0, 7.8, 0.7, 8.55, 0.55, 0.32, pane, 7.0, 7.3);
      strip(0.7, 8.55, 0.38, 8.95, 0.32, 0.15, pane, 7.3, 7.6);
      strip(0.38, 8.95, 0, 9.1, 0.15, 0, pane, 7.6, 7.9);
    });
  }

  // Apron ışık haritası (bir kez çizilir): bina dibi gölgesi, sıcak ışık yansıması, tekerlek izleri
  const apronMap = (function buildApronMap() {
    const cv = document.createElement('canvas');
    cv.width = 2048;
    cv.height = 1024;
    const g = cv.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(cv.width / 3300, 0, 0, cv.height / 1750, 1900 * cv.width / 3300, 650 * cv.height / 1750);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = g.lineJoin = 'round';
    const stroke = (pts, width, color, close) => {
      g.beginPath();
      pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
      if (close) g.closePath();
      g.lineWidth = width;
      g.strokeStyle = color;
      g.stroke();
    };
    AIRPORT.BUILDINGS.forEach((b) => {
      // üst üste binen ince şeritler yumuşak geçiş verir
      [70, 56, 44, 34, 26].forEach((w) => stroke(b.polygon, w, 'rgba(0,255,0,0.09)', true));
      [16, 11, 7].forEach((w) => stroke(b.polygon, w, 'rgba(255,0,0,0.14)', true));
    });
    const rubber = (pts, gauge) => [-gauge, gauge].forEach((off) => {
      const side = pts.map(([x, z], i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const l = Math.max(0.1, Math.hypot(b[0] - a[0], b[1] - a[1]));
        return [x - ((b[1] - a[1]) / l) * off, z + ((b[0] - a[0]) / l) * off];
      });
      stroke(side, 3.4, 'rgba(255,0,0,0.07)');
      stroke(side, 1.6, 'rgba(255,0,0,0.11)');
    });
    AIRPORT.APRONS.forEach((ap) => { if (ap.taxilanePts) rubber(ap.taxilanePts, 3.6); });
    AIRPORT.WAYPOINTS.filter((w) => w.category === 'stand').forEach((st) => {
      const a = typeof st.standNoseAngleRad === 'number' ? st.standNoseAngleRad : Math.PI * 0.5;
      const fx = Math.cos(a), fz = Math.sin(a);
      rubber([[st.x - fx * 30, st.y - fz * 30], [st.x + fx * 8, st.y + fz * 8]], 3.2);
      // motor altı ve burun altında hafif yağ lekeleri
      [[-1, -6, 3.2], [-1, 6, 3.2], [9, 0, 2.2]].forEach(([f, r, rad]) => {
        const x = st.x + fx * f - fz * r, z = st.y + fz * f + fx * r;
        const gr = g.createRadialGradient(x, z, 0, x, z, rad);
        gr.addColorStop(0, 'rgba(255,0,0,0.22)');
        gr.addColorStop(1, 'rgba(255,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x - rad, z - rad, rad * 2, rad * 2);
      });
    });
    return uploadCanvasTexture(cv);
  })();

  // --- TERMINAL BUILDINGS ---
  AIRPORT.BUILDINGS.forEach((b) => addModernBuilding(buildingsBuilder, worldLightsBuilder, b));

  if (AIRPORT.JETBRIDGES) {
    AIRPORT.JETBRIDGES.forEach((jb) => {
      const { x1, y1: z1, x2, y2: z2 } = jb;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.max(1, Math.hypot(dx, dz));
      const nx = (-dz / len) * 1.8;
      const nz = (dx / len) * 1.8;
      // Elevated so passenger apron buses (3.0m tall) pass cleanly underneath the jetbridge tunnel!
      const yTerm = 6.2;
      const yCab = 5.2;
      const bridgeCol = [0.76, 0.80, 0.85, 1];
      const glassStrip = [0.18, 0.32, 0.46, 1];
      buildingsBuilder.addQuad([x1 - nx, yTerm + 1.4, z1 - nz], [x1 + nx, yTerm + 1.4, z1 + nz], [x2 + nx, yCab + 1.4, z2 + nz], [x2 - nx, yCab + 1.4, z2 - nz], [0, 1, 0], bridgeCol);
      buildingsBuilder.addQuad([x1 - nx, yTerm - 1.2, z1 - nz], [x2 - nx, yCab - 1.2, z2 - nz], [x2 - nx, yCab + 1.4, z2 - nz], [x1 - nx, yTerm + 1.4, z1 - nz], [-nx, 0, -nz], bridgeCol);
      buildingsBuilder.addQuad([x1 + nx, yTerm - 1.2, z1 + nz], [x1 + nx, yTerm + 1.4, z1 + nz], [x2 + nx, yCab + 1.4, z2 + nz], [x2 + nx, yCab - 1.2, z2 + nz], [nx, 0, nz], bridgeCol);
      // Terminal rotunda pillar + outer cab support column (keeps central underpass road 100% open!)
      buildingsBuilder.addBox(x1, 3.8, z1, 4.0, 7.6, 4.0, [0.64, 0.69, 0.75, 1]);
      buildingsBuilder.addBox(x2 * 0.95 + x1 * 0.05, (yCab - 1.0) * 0.5, z2 * 0.95 + z1 * 0.05, 0.85, yCab - 1.0, 2.5, [0.45, 0.50, 0.56, 1]);
      buildingsBuilder.addBox(x2, yCab + 0.1, z2, 4.4, 3.0, 4.4, glassStrip);
      buildingsBuilder.addBox(x2 + (dx / len) * 1.6, yCab, z2 + (dz / len) * 1.6, 2.6, 2.8, 2.6, [0.14, 0.16, 0.19, 1]);
    });
  }

  buildingsBuilder.addBox(AIRPORT.TOWER.x, 24, AIRPORT.TOWER.y, 3.6, 48, 3.6, [0.68, 0.72, 0.76, 1]);

  const WINDSOCK_POS = { x: -340, z: 105 };
  buildingsBuilder.addBox(WINDSOCK_POS.x, 4.5, WINDSOCK_POS.z, 0.35, 9, 0.35, [0.88, 0.90, 0.92, 1]);

  const meshSkyDome = skyDomeBuilder.upload();
  const meshTerrainOuter = terrainBuilder.upload();
  const meshWetPavement = pavementBuilder.upload();
  const meshBuildingsLit = buildingsBuilder.upload();
  const meshSurfaceMarkings = worldMarkingsBuilder.upload();
  const meshWorldLights = worldLightsBuilder.upload();

  const meshWindsock = (function () {
    const mb = new MeshBuilder();
    for (let i = 0; i < 5; i++) {
      const col = i % 2 === 0 ? [0.96, 0.38, 0.10, 1] : [0.96, 0.96, 0.98, 1];
      const x1 = 0.3 + i * 1.1;
      const w = 1.15 - i * 0.16;
      mb.addBox(x1 + 0.55, 0, 0, 1.1, w, w, col);
    }
    return mb.upload();
  })();

  const meshPuddleUnit = (function () {
    const mb = new MeshBuilder();
    const segs = 16;
    const innerCol = [0.22, 0.54, 0.78, 1];
    const rimCol = [0.35, 0.66, 0.88, 1];
    for (let i = 0; i < segs; i++) {
      const a1 = (i / segs) * Math.PI * 2;
      const a2 = ((i + 1) / segs) * Math.PI * 2;
      const r1 = (1.0 + 0.14 * Math.sin(a1 * 3 + 0.7)) * 1.18;
      const r2 = (1.0 + 0.14 * Math.sin(a2 * 3 + 0.7)) * 1.18;
      mb.addTri([0, 0.145, 0], [Math.cos(a1) * r1 * 0.85, 0.145, Math.sin(a1) * r1 * 0.68], [Math.cos(a2) * r2 * 0.85, 0.145, Math.sin(a2) * r2 * 0.68], [0, 1, 0], innerCol);
      mb.addQuad([Math.cos(a1) * r1 * 0.85, 0.144, Math.sin(a1) * r1 * 0.68], [Math.cos(a1) * r1, 0.144, Math.sin(a1) * r1 * 0.8], [Math.cos(a2) * r2, 0.144, Math.sin(a2) * r2 * 0.8], [Math.cos(a2) * r2 * 0.85, 0.144, Math.sin(a2) * r2 * 0.68], [0, 1, 0], rimCol);
    }
    return mb.upload();
  })();

  const meshSmokeCube = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [0.22, 0.24, 0.27, 1]);
    return mb.upload();
  })();
  const meshFireOrange = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [1.0, 0.45, 0.08, 1]);
    return mb.upload();
  })();
  const meshFireYellow = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [1.0, 0.86, 0.22, 1]);
    return mb.upload();
  })();

  // ============================================================================
  // HIGH-PRECISION REALISTIC 3D AIRCRAFT FLEET MODELS
  // (Smooth 20-Seg Fuselages, 6-Ring Ogive Radomes, Contoured Flush Cockpit Glass,
  //  Multi-Blade Propellers, ZERO Nose Light Cubes, & Retractable Gear!)
  // ============================================================================
  function buildNavLightsForSpan(wingX, halfSpanZ, wingY, dorsalY, tailX = -12, tailY = 4) {
    const mb = new MeshBuilder();
    // Subtle, flush, realistic aviation LED emitters ONLY at wingtips, dorsal spine & tailcone (NO nose light cube!)
    mb.addFrustumX(wingX - 0.18, wingY, -halfSpanZ, 0.16, 0.16, wingX + 0.18, wingY, -halfSpanZ, 0.10, 0.10, [1.0, 0.12, 0.12, 1], 8, true, true);
    mb.addFrustumX(wingX - 0.18, wingY, halfSpanZ, 0.16, 0.16, wingX + 0.18, wingY, halfSpanZ, 0.10, 0.10, [0.12, 1.0, 0.28, 1], 8, true, true);
    mb.addFrustumX(-0.22, dorsalY + 0.08, 0, 0.15, 0.12, 0.22, dorsalY + 0.08, 0, 0.15, 0.12, [1.0, 0.15, 0.06, 1], 8, true, true);
    mb.addFrustumX(tailX - 0.15, tailY, 0, 0.14, 0.14, tailX + 0.15, tailY, 0, 0.14, 0.14, [1.0, 0.99, 0.95, 1], 8, true, true);
    return mb.upload();
  }

  // Smooth 6-Ring Parabolic Ogive Nose Radome with natural downward aerodynamic droop
  function addOgiveRadome(mb, xBase, cy, rY, rZ, noseLen, droopY, bodyCol, tipCol, segs = 20) {
    const rings = 6;
    for (let i = 0; i < rings; i++) {
      const t1 = i / rings;
      const t2 = (i + 1) / rings;
      const x1 = xBase + t1 * noseLen;
      const x2 = xBase + t2 * noseLen;
      const y1 = cy - droopY * Math.pow(t1, 1.55);
      const y2 = cy - droopY * Math.pow(t2, 1.55);
      const prof1 = Math.pow(Math.max(0, 1 - t1 * t1), 0.56);
      const prof2 = i === rings - 1 ? 0.04 : Math.pow(Math.max(0, 1 - t2 * t2), 0.56);
      const col = i >= rings - 1 && tipCol ? tipCol : bodyCol;
      mb.addFrustumX(x1, y1, 0, rY * prof1, rZ * prof1, x2, y2, 0, rY * prof2, rZ * prof2, col, segs, false, i === rings - 1);
    }
  }

  // Smooth 4-Ring Tapered Rear Fuselage Tailcone curving upward to metallic APU exhaust nozzle
  function addSmoothTailCone(mb, xRearBase, cy, rY, rZ, tailLen, riseY, bodyCol, segs = 20) {
    const rings = 4;
    for (let i = 0; i < rings; i++) {
      const t1 = i / rings;
      const t2 = (i + 1) / rings;
      const xA = xRearBase - t2 * tailLen;
      const xB = xRearBase - t1 * tailLen;
      const yA = cy + riseY * Math.pow(t2, 1.35);
      const yB = cy + riseY * Math.pow(t1, 1.35);
      const sA = Math.max(0.14, 1 - Math.pow(t2, 1.18) * 0.86);
      const sB = Math.max(0.14, 1 - Math.pow(t1, 1.18) * 0.86);
      mb.addFrustumX(xA, yA, 0, rY * sA, rZ * sA * 0.92, xB, yB, 0, rY * sB, rZ * sB * 0.92, bodyCol, segs);
    }
    const apuX = xRearBase - tailLen;
    const apuY = cy + riseY;
    mb.addFrustumX(apuX - tailLen * 0.11, apuY + riseY * 0.05, 0, rY * 0.08, rZ * 0.08, apuX, apuY, 0, rY * 0.14, rZ * 0.13, [0.36, 0.40, 0.46, 1], 10, true, false);
  }

  // Flush Contoured Multi-Pane Cockpit Windshield (hugs upper radome contour without protruding!)
  function addContouredWindshield(mb, xStart, xEnd, cy, rY, rZ, glassCol) {
    const arcAngles = [-0.88, -0.52, -0.17, 0.17, 0.52, 0.88];
    const yCenterF = cy + rY * 0.10;
    const yCenterR = cy + rY * 0.24;
    for (let i = 0; i < arcAngles.length - 1; i++) {
      const a1 = arcAngles[i];
      const a2 = arcAngles[i + 1];
      const zR1 = Math.sin(a1) * rZ * 0.94;
      const yR1 = yCenterR + Math.cos(a1) * rY * 0.56;
      const zR2 = Math.sin(a2) * rZ * 0.94;
      const yR2 = yCenterR + Math.cos(a2) * rY * 0.56;

      const zF1 = Math.sin(a1) * rZ * 0.70;
      const yF1 = yCenterF + Math.cos(a1) * rY * 0.34;
      const zF2 = Math.sin(a2) * rZ * 0.70;
      const yF2 = yCenterF + Math.cos(a2) * rY * 0.34;

      const n = [0.42, 0.75, Math.sin((a1 + a2) * 0.5) * 0.52];
      mb.addQuad([xStart, yR1, zR1], [xStart, yR2, zR2], [xEnd, yF2, zF2], [xEnd, yF1, zF1], n, glassCol);
    }
  }

  // Flush Curved Cabin Window Strip & Entry Door Outlines on Cylindrical Fuselage Sides
  function addCabinWindowsAndDoors(mb, cylHalf, cy, rY, rZ, numWins, winLen, winH, glassCol, doorCol) {
    const span = cylHalf * 1.66;
    const step = numWins > 1 ? span / (numWins - 1) : 0;
    const yBot = cy + rY * 0.08;
    const yTop = yBot + winH;
    for (let s = -1; s <= 1; s += 2) {
      const zSide = s * (rZ * 0.992);
      const n = [0, 0.12, s];
      for (let w = 0; w < numWins; w++) {
        const wx = cylHalf * 0.80 - w * step;
        const p1 = [wx - winLen * 0.5, yBot, zSide];
        const p2 = [wx + winLen * 0.5, yBot, zSide];
        const p3 = [wx + winLen * 0.5, yTop, zSide];
        const p4 = [wx - winLen * 0.5, yTop, zSide];
        if (s > 0) mb.addQuad(p1, p2, p3, p4, n, glassCol);
        else mb.addQuad(p2, p1, p4, p3, n, glassCol);
      }
      // Forward & Aft Passenger Door Outlines
      if (doorCol) {
        [cylHalf * 0.91, -cylHalf * 0.89].forEach((dx) => {
          const dw = winLen * 1.45;
          const dBot = cy - rY * 0.24;
          const dTop = cy + rY * 0.44;
          const p1 = [dx - dw * 0.5, dBot, zSide];
          const p2 = [dx + dw * 0.5, dBot, zSide];
          const p3 = [dx + dw * 0.5, dTop, zSide];
          const p4 = [dx - dw * 0.5, dTop, zSide];
          if (s > 0) mb.addQuad(p1, p2, p3, p4, n, doorCol);
          else mb.addQuad(p2, p1, p4, p3, n, doorCol);
        });
      }
    }
  }

  // High-Detail 16-Segment Turbofan Engine Nacelle (Sculpted Inlet Lip, Fan Disc, Bypass Cowl & Core Nozzle)
  function addTurbofanNacelle(mb, cx, cy, cz, len, radius, cowlingCol) {
    const silver = [0.82, 0.86, 0.91, 1];
    const fanDark = [0.09, 0.12, 0.16, 1];
    const exhaustCol = [0.28, 0.32, 0.37, 1];
    const xFront = cx + len * 0.5;
    const xRear = cx - len * 0.5;
    // Contoured metallic inlet lip
    mb.addFrustumX(xFront - len * 0.12, cy, cz, radius, radius, xFront, cy, cz, radius * 0.86, radius * 0.86, silver, 28);
    mb.addFrustumX(xFront - len * 0.18, cy, cz, radius * 0.78, radius * 0.78, xFront, cy, cz, radius * 0.86, radius * 0.86, [0.45, 0.50, 0.56, 1], 28);
    // Dark recessed fan blades + polished titanium spinner cone
    mb.addFrustumX(xFront - len * 0.19, cy, cz, 0.01, 0.01, xFront - len * 0.16, cy, cz, radius * 0.79, radius * 0.79, fanDark, 28, false, true);
    mb.addFrustumX(xFront - len * 0.16, cy, cz, radius * 0.22, radius * 0.22, xFront - len * 0.04, cy, cz, 0.02, 0.02, silver, 10, false, true);
    // Sculpted outer bypass barrel (2 smooth stages)
    mb.addFrustumX(cx - len * 0.08, cy, cz, radius * 1.02, radius * 0.99, xFront - len * 0.12, cy, cz, radius, radius, cowlingCol, 28);
    mb.addFrustumX(xRear + len * 0.18, cy, cz, radius * 0.84, radius * 0.84, cx - len * 0.08, cy, cz, radius * 1.02, radius * 0.99, cowlingCol, 28);
    // Primary metallic core exhaust cone
    mb.addFrustumX(xRear - len * 0.10, cy, cz, radius * 0.44, radius * 0.44, xRear + len * 0.18, cy, cz, radius * 0.78, radius * 0.78, exhaustCol, 22, true, false);
  }

  // Real 3D Multi-Blade Propeller + Spinner Cone + Subtle Motion Disc
  function addPropellerAssembly(mb, xBase, py, pz, bladeRadius, numBlades, spinnerLen, spinnerR, spinnerCol) {
    const bladeDark = [0.13, 0.15, 0.18, 1];
    const tipYellow = [0.96, 0.80, 0.12, 1];
    mb.addFrustumX(xBase, py, pz, spinnerR, spinnerR, xBase + spinnerLen * 0.65, py, pz, spinnerR * 0.52, spinnerR * 0.52, spinnerCol, 12);
    mb.addFrustumX(xBase + spinnerLen * 0.65, py, pz, spinnerR * 0.52, spinnerR * 0.52, xBase + spinnerLen, py, pz, 0.02, 0.02, spinnerCol, 10, false, true);

    const bx = xBase + spinnerLen * 0.34;
    const halfChord = Math.max(0.07, bladeRadius * 0.075);
    for (let b = 0; b < numBlades; b++) {
      const ang = (b / numBlades) * Math.PI * 2 + 0.38;
      const dy = Math.sin(ang);
      const dz = Math.cos(ang);
      const pyIn = py + dy * (spinnerR * 0.7);
      const pzIn = pz + dz * (spinnerR * 0.7);
      const pyMid = py + dy * (bladeRadius * 0.86);
      const pzMid = pz + dz * (bladeRadius * 0.86);
      const pyTip = py + dy * bladeRadius;
      const pzTip = pz + dz * bladeRadius;

      const cyPerp = -dz * halfChord;
      const czPerp = dy * halfChord;
      const pitchX = halfChord * 0.45;

      const p1 = [bx - pitchX, pyIn - cyPerp * 0.7, pzIn - czPerp * 0.7];
      const p2 = [bx + pitchX, pyIn + cyPerp * 0.7, pzIn + czPerp * 0.7];
      const p3 = [bx + pitchX * 0.7, pyMid + cyPerp, pzMid + czPerp];
      const p4 = [bx - pitchX * 0.7, pyMid - cyPerp, pzMid - czPerp];
      mb.addQuad(p1, p2, p3, p4, [1, 0, 0], bladeDark);
      mb.addQuad(p4, p3, p2, p1, [-1, 0, 0], bladeDark);

      const t1 = [bx - pitchX * 0.5, pyTip - cyPerp * 0.65, pzTip - czPerp * 0.65];
      const t2 = [bx + pitchX * 0.5, pyTip + cyPerp * 0.65, pzTip + czPerp * 0.65];
      mb.addQuad(p4, p3, t2, t1, [1, 0, 0], tipYellow);
      mb.addQuad(t1, t2, p3, p4, [-1, 0, 0], tipYellow);
    }
    // Thin subtle motion-blur ring
    mb.addFrustumX(bx - 0.015, py, pz, bladeRadius, bladeRadius, bx + 0.015, py, pz, bladeRadius, bladeRadius, [0.78, 0.85, 0.92, 0.28], 16, true, true);
  }

  // 1. GULFSTREAM IV & GULFSTREAM V (20-Seg Fuselage, 6-Ring Ogive Nose, Panoramic Oval Windows & Rear Rolls-Royce Nacelles!)
  function buildGulfstreamMesh(isG5) {
    const mb = new MeshBuilder();
    const gb = new MeshBuilder();
    const white = [0.97, 0.98, 1.0, 1];
    const belly = [0.85, 0.89, 0.93, 1];
    const stripe = [0.85, 0.09, 0.13, 1];
    const gold = [0.97, 0.98, 1.0, 1];
    const glass = [0.08, 0.15, 0.24, 1];
    const nacCol = [0.94, 0.96, 1.0, 1];

    const cylHalf = isG5 ? 10.2 : 8.8;
    const rY = 1.24;
    const rZ = 1.18;
    const cy = 2.05;
    const halfSpan = isG5 ? 14.2 : 11.8;
    const tailTopY = isG5 ? 7.9 : 7.2;

    mb.addFrustumX(-cylHalf, cy, 0, rY, rZ, cylHalf, cy, 0, rY, rZ, white, 20);
    addSmoothTailCone(mb, -cylHalf, cy, rY, rZ, 5.4, 0.56, white, 20);
    addOgiveRadome(mb, cylHalf, cy, rY, rZ, 5.0, 0.34, white, [0.22, 0.26, 0.30, 1], 20);

    // Executive double cheatline + flush contoured wraparound windshield + Gulfstream panoramic oval windows
    mb.addFrustumX(-cylHalf - 1.2, cy - 0.14, 0, 0.18, rZ * 0.96 + 0.018, cylHalf + 1.5, cy - 0.16, 0, 0.14, rZ * 0.84 + 0.018, stripe, 16);
    mb.addFrustumX(-cylHalf - 1.0, cy - 0.30, 0, 0.08, rZ * 0.95 + 0.016, cylHalf + 1.2, cy - 0.30, 0, 0.07, rZ * 0.80 + 0.016, gold, 16);
    addContouredWindshield(mb, cylHalf + 0.35, cylHalf + 2.15, cy, rY, rZ, glass);
    addCabinWindowsAndDoors(mb, cylHalf * 0.82, cy, rY, rZ, isG5 ? 7 : 6, 0.96, 0.48, glass, [0.76, 0.81, 0.87, 1]);

    // Wing-body fairing + Swept Low Airfoil Wings + Canted Gulfstream Winglets + Rear Turbofans
    mb.addFrustumX(-4.2, cy - 0.72, 0, 0.50, rZ * 1.12, 4.4, cy - 0.72, 0, 0.46, rZ * 1.08, belly, 14, true, true);
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(3.8, -3.1, 1.42, s * 1.04, -3.2, -6.2, 1.94, s * halfSpan, 0.46, 0.16, white, belly);
      mb.addFin3D(-3.3, -6.1, 1.90, -4.5, -6.5, 4.38, s * halfSpan, s * (halfSpan + 0.48), 0.11, stripe);
      mb.addAirfoilWing(-6.2, -8.8, 2.52, s * 0.95, -6.4, -8.7, 2.58, s * 2.18, 0.24, 0.20, white, belly);
      addTurbofanNacelle(mb, -7.6, 2.62, s * 2.18, 5.1, 0.78, nacCol);
    }

    // Dorsal Fin Fillet + Swept Vertical Stabilizer + T-Tail Bullet & Swept Stabilizer
    mb.addFin3D(-5.5, -9.2, cy + rY * 0.85, -8.4, -9.4, cy + rY * 1.45, 0, 0, 0.14, white);
    mb.addFin3D(-8.2, -13.3, cy + 0.95, -12.4, -15.4, tailTopY, 0, 0, 0.22, stripe);
    mb.addFrustumX(-15.7, tailTopY, 0, 0.20, 0.20, -11.6, tailTopY, 0, 0.26, 0.26, white, 12, true, true);
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(-12.0, -14.8, tailTopY, 0, -14.0, -15.8, tailTopY - 0.14, s * (isG5 ? 4.4 : 3.9), 0.22, 0.09, white, belly);
    }

    gb.addLandingGearAssembly(cylHalf + 1.2, 1.35, 0.36, 0, 0.36, 0.20, true, false);
    gb.addLandingGearAssembly(-1.3, 1.38, 0.45, -2.15, 0.45, 0.26, true, false);
    gb.addLandingGearAssembly(-1.3, 1.38, 0.45, 2.15, 0.45, 0.26, true, false);

    return {
      mesh: mb.upload(),
      gear: gb.upload(),
      fixedGear: false,
      lights: buildNavLightsForSpan(-4.7, halfSpan + 0.15, 1.95, cy + rY, -cylHalf - 5.4, cy + 0.56)
    };
  }

  // 2. BEECHCRAFT KING AIR 200 (Smooth Pressurized Cabin, PT6A Nacelles + Real 4-Blade Propellers & T-Tail!)
  function buildBeech200Mesh() {
    const mb = new MeshBuilder();
    const gb = new MeshBuilder();
    const white = [0.97, 0.98, 1.0, 1];
    const belly = [0.85, 0.88, 0.92, 1];
    const navy = [0.85, 0.09, 0.13, 1];
    const gold = [0.97, 0.98, 1.0, 1];
    const glass = [0.09, 0.18, 0.27, 1];

    const cy = 1.72;
    const rY = 0.98;
    const rZ = 0.92;
    mb.addFrustumX(-4.8, cy, 0, rY, rZ, 4.8, cy, 0, rY, rZ, white, 18);
    addSmoothTailCone(mb, -4.8, cy, rY, rZ, 3.1, 0.34, white, 18);
    addOgiveRadome(mb, 4.8, cy, rY, rZ, 3.3, 0.26, white, [0.18, 0.22, 0.26, 1], 18);

    mb.addFrustumX(-5.2, cy - 0.14, 0, 0.14, rZ + 0.015, 5.8, cy - 0.16, 0, 0.11, rZ * 0.78 + 0.015, navy, 14);
    mb.addFrustumX(-5.0, cy - 0.27, 0, 0.07, rZ + 0.014, 5.5, cy - 0.27, 0, 0.06, rZ * 0.75 + 0.014, gold, 14);
    addContouredWindshield(mb, 4.35, 5.95, cy, rY, rZ, glass);
    addCabinWindowsAndDoors(mb, 3.6, cy, rY, rZ, 5, 0.56, 0.42, glass, null);

    // Straight Low Airfoil Wings + Sculpted PT6A Turboprop Nacelles + Chrome Exhaust Stacks + 4-Blade Props!
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(2.1, -0.7, 1.22, s * 0.84, 1.4, -0.4, 1.64, s * 8.65, 0.36, 0.14, white, belly);
      mb.addFrustumX(-0.6, 1.32, s * 3.25, 0.36, 0.34, 1.4, 1.32, s * 3.25, 0.54, 0.50, white, 14, true, false);
      mb.addFrustumX(1.4, 1.32, s * 3.25, 0.54, 0.50, 3.85, 1.34, s * 3.25, 0.44, 0.42, white, 14);
      // Lower chin air scoop on PT6 nacelle
      mb.addFrustumX(2.4, 1.02, s * 3.25, 0.22, 0.24, 3.75, 1.08, s * 3.25, 0.18, 0.22, navy, 10, true, true);
      addPropellerAssembly(mb, 3.85, 1.34, s * 3.25, 1.36, 4, 0.72, 0.26, [0.86, 0.90, 0.95, 1]);
    }

    mb.addFin3D(-3.0, -5.0, cy + 0.75, -4.6, -5.2, cy + 1.25, 0, 0, 0.10, white);
    mb.addFin3D(-4.5, -7.2, cy + 0.72, -6.2, -8.2, 5.45, 0, 0, 0.16, navy);
    mb.addFrustumX(-8.3, 5.44, 0, 0.16, 0.16, -5.9, 5.44, 0, 0.20, 0.20, white, 10, true, true);
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(-6.1, -7.8, 5.42, 0, -6.8, -8.1, 5.42, s * 2.85, 0.18, 0.08, white, belly);
    }

    gb.addLandingGearAssembly(5.9, 1.15, 0.34, 0, 0.34, 0.18, false, false);
    gb.addLandingGearAssembly(0.9, 1.18, 0.40, -3.25, 0.40, 0.20, true, false);
    gb.addLandingGearAssembly(0.9, 1.18, 0.40, 3.25, 0.40, 0.20, true, false);

    return {
      mesh: mb.upload(),
      gear: gb.upload(),
      fixedGear: false,
      lights: buildNavLightsForSpan(0.8, 8.72, 1.64, cy + rY, -7.9, cy + 0.34)
    };
  }

  // 3. BEECHCRAFT BEECHJET 400A (Smooth Ogive Light Jet + Flush Windshield + Rear JT15D Turbofans!)
  function buildBeech400Mesh() {
    const mb = new MeshBuilder();
    const gb = new MeshBuilder();
    const white = [0.97, 0.98, 1.0, 1];
    const belly = [0.85, 0.88, 0.92, 1];
    const accent = [0.85, 0.09, 0.13, 1];
    const glass = [0.09, 0.17, 0.26, 1];

    const cy = 1.68;
    const rY = 0.96;
    const rZ = 0.92;
    mb.addFrustumX(-5.4, cy, 0, rY, rZ, 5.4, cy, 0, rY, rZ, white, 18);
    addSmoothTailCone(mb, -5.4, cy, rY, rZ, 3.1, 0.38, white, 18);
    addOgiveRadome(mb, 5.4, cy, rY, rZ, 3.6, 0.28, white, [0.20, 0.24, 0.28, 1], 18);

    mb.addFrustumX(-5.8, cy - 0.14, 0, 0.15, rZ + 0.015, 6.4, cy - 0.16, 0, 0.12, rZ * 0.76 + 0.015, accent, 14);
    addContouredWindshield(mb, 4.85, 6.55, cy, rY, rZ, glass);
    addCabinWindowsAndDoors(mb, 4.1, cy, rY, rZ, 5, 0.54, 0.40, glass, null);

    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(2.3, -1.8, 1.12, s * 0.84, -1.4, -3.5, 1.46, s * 7.35, 0.34, 0.13, white, belly);
      mb.addAirfoilWing(-3.4, -5.2, 2.12, s * 0.82, -3.5, -5.1, 2.16, s * 1.62, 0.20, 0.16, white, belly);
      addTurbofanNacelle(mb, -4.3, 2.18, s * 1.62, 3.5, 0.54, [0.92, 0.95, 0.99, 1]);
    }

    mb.addFin3D(-4.9, -7.8, cy + 0.72, -6.8, -8.8, 5.25, 0, 0, 0.16, accent);
    mb.addFrustumX(-8.9, 5.24, 0, 0.16, 0.16, -6.5, 5.24, 0, 0.20, 0.20, white, 10, true, true);
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(-6.7, -8.4, 5.22, 0, -7.5, -8.8, 5.18, s * 2.55, 0.18, 0.08, white, belly);
    }

    gb.addLandingGearAssembly(6.4, 1.1, 0.32, 0, 0.32, 0.16, false, false);
    gb.addLandingGearAssembly(-0.6, 1.12, 0.38, -1.75, 0.38, 0.20, true, false);
    gb.addLandingGearAssembly(-0.6, 1.12, 0.38, 1.75, 0.38, 0.20, true, false);

    return {
      mesh: mb.upload(),
      gear: gb.upload(),
      fixedGear: false,
      lights: buildNavLightsForSpan(-2.5, 7.42, 1.48, cy + rY, -8.5, cy + 0.38)
    };
  }

  // 4. BOMBARDIER DASH 8 Q400 (20-Seg Slender Regional Airframe + PW150A Nacelles + 6-Blade Scimitar Props!)
  function buildDash8Mesh() {
    const mb = new MeshBuilder();
    const gb = new MeshBuilder();
    const white = [0.96, 0.98, 1.0, 1];
    const belly = [0.84, 0.88, 0.92, 1];
    const teal = [0.85, 0.09, 0.13, 1];
    const glass = [0.09, 0.18, 0.28, 1];

    const cy = 2.15;
    const rY = 1.36;
    const rZ = 1.32;
    mb.addFrustumX(-12.2, cy, 0, rY, rZ, 12.8, cy, 0, rY, rZ, white, 20);
    addSmoothTailCone(mb, -12.2, cy, rY, rZ, 5.0, 0.64, white, 20);
    addOgiveRadome(mb, 12.8, cy, rY, rZ, 4.7, 0.38, white, [0.16, 0.20, 0.24, 1], 20);

    mb.addFrustumX(-12.8, cy - 0.28, 0, 0.20, rZ + 0.018, 14.0, cy - 0.30, 0, 0.16, rZ * 0.82 + 0.018, teal, 16);
    addContouredWindshield(mb, 13.0, 15.1, cy, rY, rZ, glass);
    addCabinWindowsAndDoors(mb, 11.2, cy, rY, rZ, 16, 0.44, 0.44, glass, [0.74, 0.80, 0.86, 1]);

    // Aerodynamic High-Wing Saddle Fairing + High Straight Wings + Long PW150A Nacelles + 6-Blade Props!
    mb.addFrustumX(-1.4, cy + rY * 0.92, 0, 0.38, 1.48, 3.8, cy + rY * 0.92, 0, 0.36, 1.42, white, 12, true, true);
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(3.3, -0.3, 3.56, s * 1.22, 2.1, 0.1, 3.66, s * 14.25, 0.46, 0.17, white, belly);
      mb.addFrustumX(-1.4, 2.92, s * 4.85, 0.42, 0.40, 2.2, 2.86, s * 4.85, 0.68, 0.64, teal, 14, true, false);
      mb.addFrustumX(2.2, 2.86, s * 4.85, 0.68, 0.64, 5.85, 2.86, s * 4.85, 0.56, 0.54, teal, 14);
      addPropellerAssembly(mb, 5.85, 2.86, s * 4.85, 2.05, 6, 0.96, 0.36, [0.92, 0.95, 0.98, 1]);
    }

    // Long Q400 Dorsal Fin Fillet + Swept Vertical Tail + Bullet T-Tail
    mb.addFin3D(-7.2, -11.4, cy + rY * 0.82, -10.8, -11.6, cy + rY * 1.65, 0, 0, 0.16, teal);
    mb.addFin3D(-10.8, -15.6, cy + 1.05, -13.6, -16.8, 8.45, 0, 0, 0.24, teal);
    mb.addFrustumX(-17.1, 8.45, 0, 0.24, 0.24, -13.1, 8.45, 0, 0.28, 0.28, white, 12, true, true);
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(-13.4, -16.2, 8.42, 0, -14.4, -16.6, 8.42, s * 4.65, 0.24, 0.10, white, belly);
    }

    gb.addLandingGearAssembly(13.6, 1.35, 0.38, 0, 0.38, 0.20, true, false);
    gb.addLandingGearAssembly(1.1, 2.65, 0.48, -4.85, 0.48, 0.24, true, false);
    gb.addLandingGearAssembly(1.1, 2.65, 0.48, 4.85, 0.48, 0.24, true, false);

    return {
      mesh: mb.upload(),
      gear: gb.upload(),
      fixedGear: false,
      lights: buildNavLightsForSpan(1.5, 14.32, 3.68, cy + rY + 0.25, -17.2, cy + 0.64)
    };
  }

  // 5. CESSNA 172 SKYHAWK (Sculpted Cowling, Panoramic Cabin Glass, Wing V-Struts, 2-Blade Prop & Wheel Spats!)
  function buildC172Mesh() {
    const mb = new MeshBuilder();
    const gb = new MeshBuilder();
    const white = [0.97, 0.99, 1.0, 1];
    const belly = [0.86, 0.90, 0.94, 1];
    const trim = [0.85, 0.09, 0.13, 1];
    const glass = [0.10, 0.21, 0.31, 1];

    // Sculpted Cabin + Tapered Lycoming Engine Cowling + Empennage Tailcone
    mb.addFrustumX(-1.8, 1.48, 0, 0.86, 0.80, 2.4, 1.48, 0, 0.86, 0.80, white, 16);
    mb.addFrustumX(2.4, 1.42, 0, 0.80, 0.78, 3.8, 1.38, 0, 0.66, 0.72, white, 16);
    mb.addFrustumX(3.8, 1.38, 0, 0.66, 0.72, 4.65, 1.36, 0, 0.44, 0.56, white, 16, false, true);
    mb.addFrustumX(-7.2, 1.62, 0, 0.20, 0.16, -1.8, 1.48, 0, 0.82, 0.76, white, 16, true, false);
    mb.addFrustumX(-6.8, 1.38, 0, 0.12, 0.20, 4.4, 1.24, 0, 0.15, 0.81, trim, 12);

    // Flush Contoured Windshield + Side Cabin Windows + Rear Omni-Vision Window
    addContouredWindshield(mb, 1.55, 2.85, 1.54, 0.88, 0.80, glass);
    addCabinWindowsAndDoors(mb, 1.15, 1.55, 0.82, 0.79, 2, 1.15, 0.52, glass, null);

    // High Cambered Airfoil Wing + Wing Struts + 2-Blade Propeller & Chrome Spinner
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(2.35, 0.05, 2.56, s * 0.55, 2.15, 0.42, 2.72, s * 6.22, 0.26, 0.13, white, belly);
      const stPts = [[1.25, 0.98, s * 0.72], [1.38, 0.98, s * 0.72], [1.48, 2.56, s * 3.40], [1.35, 2.56, s * 3.40]];
      mb.addQuad(stPts[0], stPts[1], stPts[2], stPts[3], [0, 0, s], white);
      mb.addQuad(stPts[3], stPts[2], stPts[1], stPts[0], [0, 0, -s], white);
    }

    mb.addFin3D(-3.8, -5.6, 1.56, -5.4, -5.8, 2.05, 0, 0, 0.08, trim);
    mb.addFin3D(-5.3, -7.4, 1.62, -6.6, -7.8, 3.85, 0, 0, 0.12, trim);
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(-6.0, -7.4, 1.68, 0, -6.4, -7.5, 1.68, s * 2.35, 0.14, 0.07, white, belly);
    }
    addPropellerAssembly(mb, 4.65, 1.36, 0, 1.24, 2, 0.68, 0.25, trim);

    gb.addLandingGearAssembly(3.5, 1.02, 0.30, 0, 0.28, 0.16, false, false);
    gb.addLandingGearAssembly(0.5, 1.05, 0.32, -1.42, 0.30, 0.18, false, false);
    gb.addLandingGearAssembly(0.5, 1.05, 0.32, 1.42, 0.30, 0.18, false, false);
    gb.addFrustumX(3.05, 0.36, 0, 0.20, 0.16, 3.95, 0.36, 0, 0.14, 0.12, white, 10, true, true);
    gb.addFrustumX(0.05, 0.38, -1.42, 0.22, 0.17, 0.95, 0.38, -1.42, 0.14, 0.12, trim, 10, true, true);
    gb.addFrustumX(0.05, 0.38, 1.42, 0.22, 0.17, 0.95, 0.38, 1.42, 0.14, 0.12, trim, 10, true, true);

    return {
      mesh: mb.upload(),
      gear: gb.upload(),
      fixedGear: true,
      lights: buildNavLightsForSpan(1.3, 6.26, 2.72, 2.62, -7.4, 1.65)
    };
  }

  // 6. PROCEDURAL HIGH-RES AIRLINE LIVERY TEXTURES & COMMERCIAL JET AIRLINERS
  //    (THY, Pegasus, AJet, Emirates, Lufthansa, Default — matching uploaded reference photos!)
  function uploadCanvasTexture(tc) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function createAirlineLiveryPack(code) {
    // 1. Fuselage Side Billboard Texture (1024x256, transparent background for crisp hull wrap!)
    const sc = document.createElement('canvas');
    sc.width = 1024;
    sc.height = 256;
    const g = sc.getContext('2d');
    g.clearRect(0, 0, 1024, 256);

    // 2. Vertical Tail Fin Texture (512x512, opaque vibrant airline tail!)
    const tc = document.createElement('canvas');
    tc.width = 512;
    tc.height = 512;
    const tg = tc.getContext('2d');

    let wingletCol = [0.12, 0.48, 0.86, 1];
    let sideCanvasR = null;
    let bellyAccentCol = null;

    if (code === 'THY') {
      // TURKISH AIRLINES: pencere üstünde lacivert-mavi yazı, küçük bayrak, tescil, arka gövdede gri lale
      const paintSide = (g, right) => {
        const mx = (x, w) => (right ? 2048 - x - w : x); // sağ yüzde konumlar aynalanır, yazı aynalanmaz
        g.fillStyle = '#132f86';
        g.font = 'bold 80px "Montserrat", "Century Gothic", "Segoe UI", Arial, sans-serif';
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.fillText('TURKISH AIRLINES', mx(190, 850), 84, 850);
        // Türk bayrağı
        g.fillStyle = '#d91620';
        g.fillRect(mx(1085, 54), 78, 54, 34);
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(mx(1085, 54) + 18, 95, 10, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#d91620';
        g.beginPath(); g.arc(mx(1085, 54) + 22, 95, 8, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(mx(1085, 54) + 34, 95, 3.5, 0, Math.PI * 2); g.fill();
        // Arka gövdede silik gri lale kıvrımları
        g.strokeStyle = 'rgba(148, 163, 184, 0.38)';
        g.lineCap = 'round';
        g.save();
        if (right) { g.translate(2048, 0); g.scale(-1, 1); }
        [[34, 0], [22, 38], [14, 68]].forEach(([w, d]) => {
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(1280, 250);
          g.bezierCurveTo(1400, 90 + d, 1560, 60 + d, 1660, 120 + d);
          g.stroke();
        });
        g.restore();
        g.fillStyle = '#1e293b';
        g.font = 'bold 28px Arial, sans-serif';
        g.fillText('TC-LGJ', mx(1800, 110), 160);
      };
      sc.width = 2048; // gövde panelinin en/boy oranı: harfler yatayda uzamasın
      paintSide(g, false);
      const rc = document.createElement('canvas');
      rc.width = 2048;
      rc.height = 256;
      paintSide(rc.getContext('2d'), true);
      sideCanvasR = rc;

      // Kuyruk: kırmızı zemin, beyaz halka içinde turna
      tg.fillStyle = '#d20f1f';
      tg.fillRect(0, 0, 512, 512);
      tg.fillStyle = '#ffffff';
      tg.beginPath(); tg.arc(285, 265, 150, 0, Math.PI * 2); tg.fill();
      tg.fillStyle = '#d20f1f';
      tg.beginPath(); tg.arc(285, 265, 126, 0, Math.PI * 2); tg.fill();
      tg.fillStyle = '#ffffff';
      tg.beginPath();
      tg.moveTo(160, 270);
      tg.quadraticCurveTo(245, 262, 285, 238);
      tg.bezierCurveTo(285, 175, 325, 140, 385, 150);
      tg.bezierCurveTo(335, 175, 325, 215, 350, 250);
      tg.quadraticCurveTo(385, 300, 370, 370);
      tg.quadraticCurveTo(320, 290, 160, 270);
      tg.fill();
      wingletCol = [0.86, 0.10, 0.14, 1];
    } else if (code === 'PEGASUS') {
      // PEGASUS (1000248850.jpg): Bold red "flypgs.com" + bright golden-yellow tail with diagonal red "PEGASUS"
      g.fillStyle = '#dc2626';
      g.font = '900 84px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('flypgs.com', 108, 118);
      // Red door outlines matching photo
      g.strokeStyle = '#dc2626';
      g.lineWidth = 6;
      g.strokeRect(58, 72, 34, 110);
      g.strokeRect(510, 88, 26, 72);
      g.strokeRect(548, 88, 26, 72);

      // Tail: Vivid golden yellow with diagonal bold red "PEGASUS" lettering!
      const yGrad = tg.createLinearGradient(0, 0, 512, 512);
      yGrad.addColorStop(0, '#facc15');
      yGrad.addColorStop(1, '#f59e0b');
      tg.fillStyle = yGrad;
      tg.fillRect(0, 0, 512, 512);
      tg.save();
      tg.translate(275, 265);
      tg.rotate(-0.88);
      tg.fillStyle = '#d91620';
      tg.font = '900 90px "Segoe UI", Arial, sans-serif';
      tg.textAlign = 'center';
      tg.textBaseline = 'middle';
      tg.fillText('PEGASUS', 0, 0);
      tg.restore();
      wingletCol = [0.97, 0.72, 0.06, 1];
    } else if (code === 'AJET') {
      // AJET (1000248848.jpg): Bold blue/navy "AJet" + blue aft sweep + cobalt blue tail with crisp white "A"
      g.fillStyle = '#0369a1';
      g.beginPath();
      g.moveTo(118, 165);
      g.lineTo(175, 42);
      g.lineTo(222, 165);
      g.lineTo(192, 165);
      g.lineTo(172, 108);
      g.lineTo(148, 165);
      g.closePath();
      g.fill();
      g.fillStyle = '#0c2340';
      g.font = '900 104px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('Jet', 228, 116);
      // Blue aft fuselage sweep near tail
      g.fillStyle = '#0284c7';
      g.beginPath();
      g.moveTo(760, 256);
      g.lineTo(940, 120);
      g.lineTo(1024, 120);
      g.lineTo(1024, 256);
      g.closePath();
      g.fill();
      g.fillStyle = '#0c2340';
      g.font = 'bold 28px "Segoe UI", Arial, sans-serif';
      g.fillText('AnadoluJet', 690, 215);

      // Tail: Vibrant cobalt blue with bold white stylized "A"
      const bGrad = tg.createLinearGradient(0, 0, 512, 512);
      bGrad.addColorStop(0, '#0284c7');
      bGrad.addColorStop(1, '#1d4ed8');
      tg.fillStyle = bGrad;
      tg.fillRect(0, 0, 512, 512);
      tg.strokeStyle = '#ffffff';
      tg.lineWidth = 34;
      tg.lineJoin = 'miter';
      tg.beginPath();
      tg.moveTo(130, 415);
      tg.lineTo(260, 95);
      tg.lineTo(395, 415);
      tg.stroke();
      tg.beginPath();
      tg.moveTo(175, 310);
      tg.lineTo(335, 250);
      tg.stroke();
      wingletCol = [0.04, 0.48, 0.84, 1];
    } else if (code === 'EMIRATES') {
      // EMIRATES (1000248844.jpg): Large metallic gold "Emirates" + red lower belly + UAE tricolor flag tail!
      const goldGrad = g.createLinearGradient(0, 40, 0, 185);
      goldGrad.addColorStop(0, '#e5c158');
      goldGrad.addColorStop(0.5, '#b8860b');
      goldGrad.addColorStop(1, '#d4af37');
      g.fillStyle = goldGrad;
      g.font = '900 108px Georgia, "Times New Roman", serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('Emirates', 92, 110);
      // Signature red belly strip
      g.fillStyle = '#c8102e';
      g.fillRect(360, 205, 520, 51);
      g.fillStyle = '#f8fafc';
      g.font = 'italic bold 28px Georgia, serif';
      g.fillText('Emirates', 530, 232);

      // Tail: Flowing UAE Flag ribbons (Red, Green, White, Black)
      tg.fillStyle = '#f8fafc';
      tg.fillRect(0, 0, 512, 512);
      tg.fillStyle = '#c8102e';
      tg.fillRect(0, 0, 145, 512);
      tg.fillStyle = '#007a3d';
      tg.beginPath();
      tg.moveTo(145, 0); tg.lineTo(512, 0); tg.lineTo(512, 175);
      tg.quadraticCurveTo(320, 210, 145, 165); tg.closePath(); tg.fill();
      tg.fillStyle = '#111827';
      tg.beginPath();
      tg.moveTo(145, 345); tg.quadraticCurveTo(320, 315, 512, 345);
      tg.lineTo(512, 512); tg.lineTo(145, 512); tg.closePath(); tg.fill();
      wingletCol = [0.78, 0.08, 0.16, 1];
      bellyAccentCol = [0.78, 0.08, 0.16, 1];
    } else if (code === 'LUFTHANSA') {
      // LUFTHANSA: Deep navy "Lufthansa" + yellow welcome accent + deep navy tail with white circle & crane
      g.fillStyle = '#05164d';
      g.font = '900 66px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('Lufthansa', 120, 96);
      // Iconic small yellow rectangle accent near forward door
      g.fillStyle = '#facc15';
      g.fillRect(72, 108, 28, 12);
      // Deep navy sweeping aft fuselage
      g.fillStyle = '#05164d';
      g.beginPath();
      g.moveTo(740, 256);
      g.lineTo(915, 95);
      g.lineTo(1024, 95);
      g.lineTo(1024, 256);
      g.closePath();
      g.fill();

      // Tail: Deep Lufthansa Navy with crisp white circle & stylized flying crane!
      tg.fillStyle = '#05164d';
      tg.fillRect(0, 0, 512, 512);
      tg.strokeStyle = '#ffffff';
      tg.lineWidth = 20;
      tg.beginPath();
      tg.arc(262, 258, 134, 0, Math.PI * 2);
      tg.stroke();
      tg.fillStyle = '#ffffff';
      tg.beginPath();
      tg.moveTo(155, 255);
      tg.lineTo(365, 225);
      tg.lineTo(275, 268);
      tg.lineTo(320, 325);
      tg.lineTo(235, 282);
      tg.closePath();
      tg.fill();
      wingletCol = [0.04, 0.10, 0.34, 1];
    } else {
      // DEFAULT: Clean modern blue-silver executive/airliner stripe
      g.fillStyle = '#0284c7';
      g.fillRect(60, 152, 920, 14);
      g.fillStyle = '#38bdf8';
      g.fillRect(60, 170, 920, 7);
      tg.fillStyle = '#0369a1';
      tg.fillRect(0, 0, 512, 512);
      tg.fillStyle = '#38bdf8';
      tg.beginPath();
      tg.moveTo(0, 390); tg.lineTo(512, 180); tg.lineTo(512, 260); tg.lineTo(0, 465); tg.closePath(); tg.fill();
      wingletCol = [0.08, 0.52, 0.82, 1];
    }

    return {
      code,
      sideTexR: sideCanvasR ? uploadCanvasTexture(sideCanvasR) : null,
      sideTex: uploadCanvasTexture(sc),
      tailTex: uploadCanvasTexture(tc),
      wingletCol,
      bellyAccentCol
    };
  }

  const LIVERY_PACKS = {
    THY: createAirlineLiveryPack('THY'),
    PEGASUS: createAirlineLiveryPack('PEGASUS'),
    AJET: createAirlineLiveryPack('AJET'),
    EMIRATES: createAirlineLiveryPack('EMIRATES'),
    LUFTHANSA: createAirlineLiveryPack('LUFTHANSA'),
    DEFAULT: createAirlineLiveryPack('DEFAULT')
  };

  function getLiveryPackForAc(ac) {
    const code = AIRPORT.resolveAircraftLivery ? AIRPORT.resolveAircraftLivery(ac.livery, ac.callsign) : 'DEFAULT';
    return LIVERY_PACKS[code] || LIVERY_PACKS.DEFAULT;
  }

  function buildAirlinerMesh(lengthScale = 1.0, isWidebody = false) {
    const mb = new MeshBuilder();
    const gb = new MeshBuilder();
    const tailMb = new MeshBuilder();
    const sideMb = new MeshBuilder();
    const sideRMb = new MeshBuilder();
    const white = [0.96, 0.98, 1.0, 1];
    const belly = [0.80, 0.84, 0.89, 1];
    const glass = [0.08, 0.15, 0.24, 1];
    const engineCol = [0.93, 0.95, 0.99, 1];

    const cylHalf = 12.8 * lengthScale;
    const rY = (isWidebody ? 2.05 : 1.92) * lengthScale * (isWidebody ? 0.86 : 1.0);
    const rZ = (isWidebody ? 1.98 : 1.84) * lengthScale * (isWidebody ? 0.86 : 1.0);
    const cy = 2.55 * lengthScale;
    const span = 17.8 * lengthScale;

    mb.addFrustumX(-cylHalf, cy, 0, rY, rZ, cylHalf, cy, 0, rY, rZ, white, 36);
    mb.addFrustumX(-5.2 * lengthScale, cy - rY * 0.64, 0, rY * 0.46, rZ * 1.07, 5.4 * lengthScale, cy - rY * 0.64, 0, rY * 0.43, rZ * 1.04, belly, 14, true, true);

    addOgiveRadome(mb, cylHalf, cy, rY, rZ, 5.5 * lengthScale, 0.52 * lengthScale, white, [0.88, 0.91, 0.95, 1], 36);
    addContouredWindshield(mb, cylHalf + 0.55 * lengthScale, cylHalf + 2.75 * lengthScale, cy, rY, rZ, glass);
    addCabinWindowsAndDoors(
      mb,
      cylHalf,
      cy,
      rY,
      rZ,
      isWidebody ? 40 : 34,
      0.21 * lengthScale,
      0.34 * lengthScale,
      glass,
      [0.72, 0.78, 0.85, 1]
    );
    addSmoothTailCone(mb, -cylHalf, cy, rY, rZ, 6.8 * lengthScale, rY * 0.40, white, 36);

    // Curved Left & Right Fuselage Livery Billboard Panels (properly UV-mapped left-to-right on BOTH sides!)
    const xF = cylHalf * 0.96;
    const xR = -cylHalf * 0.98;
    const bbSegs = 8;
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < bbSegs; k++) {
        // Angle from upper cabin (+52 deg) down to lower fuselage (-42 deg)
        const a1 = (0.90 - (k / bbSegs) * 1.62);
        const a2 = (0.90 - ((k + 1) / bbSegs) * 1.62);
        const y1 = cy + Math.sin(a1) * (rY + 0.045);
        const z1 = s * Math.cos(a1) * (rZ + 0.045);
        const y2 = cy + Math.sin(a2) * (rY + 0.045);
        const z2 = s * Math.cos(a2) * (rZ + 0.045);
        const v1 = k / bbSegs;
        const v2 = (k + 1) / bbSegs;
        const n = [0, Math.sin((a1 + a2) * 0.5), s * Math.cos((a1 + a2) * 0.5)];
        if (s > 0) {
          // +Z yüzü: yazı dışarıdan düz okunacak şekilde
          sideRMb.addQuad([xF, y1, z1], [xR, y1, z1], [xR, y2, z2], [xF, y2, z2], n, [1, 1, 1, 1], [[1, v1], [0, v1], [0, v2], [1, v2]]);
        } else {
          // -Z yüzü: yazı dışarıdan düz okunacak şekilde
          sideMb.addQuad([xR, y1, z1], [xF, y1, z1], [xF, y2, z2], [xR, y2, z2], n, [1, 1, 1, 1], [[1, v1], [0, v1], [0, v2], [1, v2]]);
        }
      }
    }

    // Swept 3D Cambered Airfoil Wings + Flap Track Fairings + Winglets + High-Bypass Turbofans
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(
        5.1 * lengthScale,
        -3.3 * lengthScale,
        cy - rY * 0.32,
        s * rZ * 0.86,
        -2.8 * lengthScale,
        -6.8 * lengthScale,
        cy + rY * 0.28,
        s * span,
        0.74 * lengthScale,
        0.21 * lengthScale,
        [0.66, 0.69, 0.73, 1],
        [0.55, 0.58, 0.63, 1]
      );
      // Winglets carry tail texture color cleanly!
      tailMb.addFin3D(
        -3.0 * lengthScale,
        -6.6 * lengthScale,
        cy + rY * 0.25,
        -4.5 * lengthScale,
        -7.1 * lengthScale,
        cy + rY * 1.68,
        s * span,
        s * (span + 0.58 * lengthScale),
        0.13 * lengthScale,
        [1, 1, 1, 1],
        [0.02, 0.02] // düz kuyruk rengi: winglet'te logo tekrarlanmasın
      );
      [0.34, 0.54, 0.74].forEach((f) => {
        const fx = (-2.2 - f * 3.5) * lengthScale;
        const fz = s * span * f;
        const fy = cy - rY * 0.32 + f * rY * 0.52 - 0.24 * lengthScale;
        mb.addFrustumX(fx - 1.5 * lengthScale, fy, fz, 0.13 * lengthScale, 0.11 * lengthScale, fx + 0.8 * lengthScale, fy, fz, 0.17 * lengthScale, 0.14 * lengthScale, belly, 8, true, true);
      });
      const engZ = s * 5.9 * lengthScale;
      const engY = cy - rY * 0.70;
      mb.addFin3D(3.4 * lengthScale, -0.5 * lengthScale, engY + 0.45 * lengthScale, 2.2 * lengthScale, -1.3 * lengthScale, cy - rY * 0.16, engZ, engZ, 0.18 * lengthScale, belly);
      addTurbofanNacelle(mb, 2.3 * lengthScale, engY, engZ, 4.9 * lengthScale, 1.10 * lengthScale, engineCol);
    }

    // Swept 3D Horizontal Tailplane
    for (let s = -1; s <= 1; s += 2) {
      mb.addAirfoilWing(
        -cylHalf - 0.8 * lengthScale,
        -cylHalf - 4.9 * lengthScale,
        cy + rY * 0.26,
        s * 0.45,
        -cylHalf - 3.9 * lengthScale,
        -cylHalf - 6.3 * lengthScale,
        cy + rY * 0.64,
        s * 6.5 * lengthScale,
        0.34 * lengthScale,
        0.11 * lengthScale,
        [0.90, 0.93, 0.97, 1],
        belly
      );
    }

    // UV-Mapped Vertical Tail Fin (BOTH sides textured crisply with THY / Pegasus / AJet / Emirates / Lufthansa tail logo!)
    const bxF = -cylHalf * 0.74;
    const bxR = -cylHalf - 5.3 * lengthScale;
    const by = cy + rY * 0.72;
    const txF = -cylHalf - 3.7 * lengthScale;
    const txR = -cylHalf - 6.6 * lengthScale;
    const ty = cy + rY + 7.1 * lengthScale;
    const ht = 0.27 * lengthScale;

    // Starboard (+Z) & Port (-Z) textured tail fin faces + leading/trailing/top caps
    tailMb.addQuad([bxF, by, ht], [bxR, by, ht], [txR, ty, ht * 0.6], [txF, ty, ht * 0.6], [0, 0.08, 1], [1, 1, 1, 1], [[0.06, 0.98], [0.96, 0.98], [0.96, 0.04], [0.16, 0.04]]);
    tailMb.addQuad([bxR, by, -ht], [bxF, by, -ht], [txF, ty, -ht * 0.6], [txR, ty, -ht * 0.6], [0, 0.08, -1], [1, 1, 1, 1], [[0.96, 0.98], [0.06, 0.98], [0.16, 0.04], [0.96, 0.04]]);
    tailMb.addQuad([bxF, by, -ht], [bxF, by, ht], [txF, ty, ht * 0.6], [txF, ty, -ht * 0.6], [0.85, 0.5, 0], [1, 1, 1, 1], [[0.05, 0.95], [0.08, 0.95], [0.08, 0.05], [0.05, 0.05]]);
    tailMb.addQuad([bxR, by, ht], [bxR, by, -ht], [txR, ty, -ht * 0.6], [txR, ty, ht * 0.6], [-0.95, 0.1, 0], [1, 1, 1, 1], [[0.95, 0.95], [0.98, 0.95], [0.98, 0.05], [0.95, 0.05]]);
    tailMb.addQuad([txF, ty, -ht * 0.6], [txF, ty, ht * 0.6], [txR, ty, ht * 0.6], [txR, ty, -ht * 0.6], [0, 1, 0], [1, 1, 1, 1], [[0.1, 0.04], [0.1, 0.06], [0.9, 0.06], [0.9, 0.04]]);

    gb.addLandingGearAssembly(cylHalf + 1.4 * lengthScale, cy - rY * 0.75, 0.45 * lengthScale, 0, 0.44 * lengthScale, 0.24 * lengthScale, true, false);
    gb.addLandingGearAssembly(-1.4 * lengthScale, cy - rY * 0.55, 0.58 * lengthScale, -3.1 * lengthScale, 0.56 * lengthScale, 0.30 * lengthScale, true, isWidebody);
    gb.addLandingGearAssembly(-1.4 * lengthScale, cy - rY * 0.55, 0.58 * lengthScale, 3.1 * lengthScale, 0.56 * lengthScale, 0.30 * lengthScale, true, isWidebody);

    return {
      mesh: mb.upload(),
      tailMesh: tailMb.upload(),
      sideMesh: sideMb.upload(),
      sideMeshR: sideRMb.upload(),
      gear: gb.upload(),
      isLiveryAirliner: true,
      fixedGear: false,
      lights: buildNavLightsForSpan(
        -4.8 * lengthScale,
        span + 0.15 * lengthScale,
        cy + rY * 0.28,
        cy + rY,
        -cylHalf - 6.9 * lengthScale,
        cy + rY * 0.40
      )
    };
  }

  // 7. RED & WHITE 3D HELICOPTER MODELS (EC35 Eurocopter EC135, A109 Leonardo AW109, B412 Bell 412EP)
  function buildHeliRotorMesh(bladeRadius, numBlades) {
    const mb = new MeshBuilder();
    const hub = [0.22, 0.25, 0.29, 1];
    const bladeDark = [0.14, 0.16, 0.20, 1];
    const tipRed = [0.92, 0.14, 0.16, 1];
    mb.addBox(0, 0, 0, 0.65, 0.30, 0.65, hub);
    for (let i = 0; i < numBlades; i++) {
      const a = (i / numBlades) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = -sa * 0.20;
      const pz = ca * 0.20;
      const rMid = bladeRadius * 0.84;
      const p1 = [ca * 0.3 - px, 0.04, sa * 0.3 - pz];
      const p2 = [ca * 0.3 + px, 0.04, sa * 0.3 + pz];
      const p3 = [ca * rMid + px, 0.04, sa * rMid + pz];
      const p4 = [ca * rMid - px, 0.04, sa * rMid - pz];
      mb.addQuad(p1, p2, p3, p4, [0, 1, 0], bladeDark);
      mb.addQuad(p4, p3, p2, p1, [0, -1, 0], bladeDark);

      const t1 = [ca * bladeRadius - px * 0.85, 0.04, sa * bladeRadius - pz * 0.85];
      const t2 = [ca * bladeRadius + px * 0.85, 0.04, sa * bladeRadius + pz * 0.85];
      mb.addQuad(p4, p3, t2, t1, [0, 1, 0], tipRed);
      mb.addQuad(t1, t2, p3, p4, [0, -1, 0], tipRed);
    }
    return mb.upload();
  }

  function buildHelicopterMesh(variant) {
    const mb = new MeshBuilder();
    const gb = new MeshBuilder();
    const white = [0.97, 0.98, 1.0, 1];
    const red = [0.88, 0.12, 0.15, 1];
    const darkRed = [0.68, 0.09, 0.12, 1];
    const glass = [0.09, 0.19, 0.29, 1];
    const metal = [0.35, 0.40, 0.46, 1];

    const isEC35 = variant === 'EC35';
    const isA109 = variant === 'A109';
    const isB412 = variant === 'B412';

    const scaleL = isB412 ? 1.25 : isA109 ? 1.08 : 1.0;
    const cy = isB412 ? 1.85 : 1.58;
    const rY = (isB412 ? 1.15 : 0.98) * (isA109 ? 0.92 : 1.0);
    const rZ = (isB412 ? 1.12 : 0.96) * (isA109 ? 0.88 : 1.0);
    const cabHalf = 2.55 * scaleL;

    // Lower Red Fuselage Hull + Upper White Cabin Cowling (Signature Red & White EMS/VIP Livery!)
    mb.addFrustumX(-cabHalf, cy, 0, rY, rZ, cabHalf * 0.65, cy, 0, rY, rZ, white, 16);
    mb.addFrustumX(-cabHalf * 1.02, cy - rY * 0.34, 0, rY * 0.68, rZ * 1.02, cabHalf * 0.88, cy - rY * 0.36, 0, rY * 0.62, rZ * 0.98, red, 16, true, true);
    // Sculpted Nose (A109 sharper executive nose, EC135/B412 rounded panoramic nose)
    addOgiveRadome(mb, cabHalf * 0.65, cy - 0.06, rY * 0.98, rZ * 0.96, (isA109 ? 2.85 : 2.15) * scaleL, 0.38, red, white, 16);
    addContouredWindshield(mb, cabHalf * 0.25, cabHalf * 1.12, cy + 0.05, rY, rZ, glass);
    addCabinWindowsAndDoors(mb, cabHalf * 0.72, cy + 0.06, rY, rZ, isB412 ? 3 : 2, 0.92 * scaleL, 0.56, glass, null);

    // Upper Twin-Turbine Engine Doghouse & Rotor Mast Housing (Red-White)
    mb.addFrustumX(-cabHalf * 0.95, cy + rY * 0.82, 0, 0.42, 0.62, cabHalf * 0.35, cy + rY * 0.86, 0, 0.46, 0.64, red, 12, true, true);
    const mastY = cy + rY + 0.95;
    mb.addBox(0, (cy + rY + mastY) * 0.5, 0, 0.34, 1.0, 0.34, metal);

    // Slender Tapered Tail Boom (White with Red Racing Stripe)
    const tailLen = (isB412 ? 6.8 : 5.6) * scaleL;
    mb.addFrustumX(-cabHalf - tailLen, cy + 0.58, 0, 0.24, 0.22, -cabHalf, cy + 0.22, 0, 0.62, 0.56, white, 12);
    mb.addFrustumX(-cabHalf - tailLen * 0.9, cy + 0.50, 0, 0.14, 0.24, -cabHalf + 0.2, cy + 0.16, 0, 0.20, 0.59, red, 10);

    // Horizontal Tail Stabilizer
    const stabX = -cabHalf - tailLen * 0.62;
    mb.addAirfoilWing(stabX + 0.45, stabX - 0.35, cy + 0.48, 0, stabX + 0.25, stabX - 0.35, cy + 0.48, 1.55 * scaleL, 0.12, 0.06, red, darkRed);
    mb.addAirfoilWing(stabX + 0.45, stabX - 0.35, cy + 0.48, 0, stabX + 0.25, stabX - 0.35, cy + 0.48, -1.55 * scaleL, 0.12, 0.06, red, darkRed);

    // Tail Fin & Rotor: EC135 has iconic shrouded Fenestron ring; A109/B412 have swept vertical fin + tail rotor!
    const tailX = -cabHalf - tailLen;
    if (isEC35) {
      mb.addFin3D(tailX + 0.95, tailX - 0.75, cy + 0.15, tailX + 0.10, tailX - 1.05, cy + 2.55, 0, 0, 0.16, red);
      mb.addBox(tailX - 0.15, cy + 1.05, 0, 0.95, 0.95, 0.36, white);
      mb.addBox(tailX - 0.15, cy + 1.05, 0, 0.62, 0.62, 0.42, [0.10, 0.14, 0.18, 1]);
    } else {
      mb.addFin3D(tailX + 0.85, tailX - 0.45, cy + 0.32, tailX + 0.05, tailX - 0.85, cy + 2.45 * scaleL, 0, 0, 0.14, red);
      mb.addBox(tailX - 0.25, cy + 1.85 * scaleL, 0.34, 0.20, 1.65, 0.10, [0.14, 0.16, 0.20, 1]);
      mb.addBox(tailX - 0.25, cy + 1.85 * scaleL, 0.34, 1.65, 0.20, 0.10, [0.14, 0.16, 0.20, 1]);
    }

    // Landing Gear: A109 has sleek wheeled gear; EC135 & B412 have twin tubular skids!
    if (isA109) {
      gb.addLandingGearAssembly(cabHalf * 1.15, cy - rY * 0.65, 0.28, 0, 0.26, 0.15, false, false);
      gb.addLandingGearAssembly(-0.55, cy - rY * 0.60, 0.30, -1.25, 0.28, 0.16, false, false);
      gb.addLandingGearAssembly(-0.55, cy - rY * 0.60, 0.30, 1.25, 0.28, 0.16, false, false);
    } else {
      const skidZ = isB412 ? 1.38 : 1.18;
      const skidLen = isB412 ? 4.8 : 3.9;
      [-skidZ, skidZ].forEach((sz) => {
        gb.addBox(0.2, 0.16, sz, skidLen, 0.14, 0.14, metal);
        gb.addBox(1.1, (cy - rY * 0.65) * 0.5, sz * 0.86, 0.14, cy - rY * 0.55, 0.14, metal);
        gb.addBox(-1.0, (cy - rY * 0.65) * 0.5, sz * 0.86, 0.14, cy - rY * 0.55, 0.14, metal);
      });
    }

    const rotorR = isB412 ? 7.0 : isA109 ? 5.5 : 5.15;
    return {
      mesh: mb.upload(),
      gear: gb.upload(),
      rotor: buildHeliRotorMesh(rotorR, 4),
      rotorY: mastY,
      isHeli: true,
      fixedGear: !isA109,
      lights: buildNavLightsForSpan(0.2, rZ + 0.3, cy, mastY + 0.12, tailX - 0.6, cy + 2.3)
    };
  }

  // THY kaplaması: küçük uçaklara gövde yazısı ve kuyruk dokusu
  function addThyPanels(entry, xF, xR, cy, rY, rZ, fin) {
    const tail = new MeshBuilder();
    const side = new MeshBuilder();
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 4; k++) {
        const a1 = 0.9 - (k / 4) * 1.62, a2 = 0.9 - ((k + 1) / 4) * 1.62;
        const y1 = cy + Math.sin(a1) * (rY + 0.045), z1 = s * Math.cos(a1) * (rZ + 0.045);
        const y2 = cy + Math.sin(a2) * (rY + 0.045), z2 = s * Math.cos(a2) * (rZ + 0.045);
        const v1 = k / 4, v2 = (k + 1) / 4, n = [0, Math.sin((a1 + a2) / 2), s * Math.cos((a1 + a2) / 2)];
        if (s > 0) side.addQuad([xF, y1, z1], [xR, y1, z1], [xR, y2, z2], [xF, y2, z2], n, [1, 1, 1, 1], [[0, v1], [1, v1], [1, v2], [0, v2]]);
        else side.addQuad([xR, y1, z1], [xF, y1, z1], [xF, y2, z2], [xR, y2, z2], n, [1, 1, 1, 1], [[1, v1], [0, v1], [0, v2], [1, v2]]);
      }
    }
    const [bF, bR, by, tF, tR, ty, t] = fin;
    const z = t + 0.04;
    tail.addQuad([bF, by, z], [bR, by, z], [tR, ty, z], [tF, ty, z], [0, 0, 1], [1, 1, 1, 1], [[0.06, 0.98], [0.96, 0.98], [0.96, 0.04], [0.16, 0.04]]);
    tail.addQuad([bR, by, -z], [bF, by, -z], [tF, ty, -z], [tR, ty, -z], [0, 0, -1], [1, 1, 1, 1], [[0.96, 0.98], [0.06, 0.98], [0.16, 0.04], [0.96, 0.04]]);
    Object.assign(entry, { tailMesh: tail.upload(), sideMesh: side.upload(), isLiveryAirliner: true });
  }

  const fleetModels = {
    GLF4: buildGulfstreamMesh(false),
    GLF5: buildGulfstreamMesh(true),
    BE20: buildBeech200Mesh(),
    BE40: buildBeech400Mesh(),
    C172: buildC172Mesh(),
    DH8D: buildDash8Mesh(),
    B738: buildAirlinerMesh(1.0, false),
    A320: buildAirlinerMesh(0.96, false),
    A333: buildAirlinerMesh(1.48, true),
    EC35: buildHelicopterMesh('EC35'),
    A109: buildHelicopterMesh('A109'),
    B412: buildHelicopterMesh('B412')
  };

  addThyPanels(fleetModels.GLF4, 8.4, -8.6, 2.05, 1.24, 1.18, [-8.2, -13.3, 3.0, -12.4, -15.4, 7.2, 0.22]);
  addThyPanels(fleetModels.GLF5, 9.8, -10.0, 2.05, 1.24, 1.18, [-8.2, -13.3, 3.0, -12.4, -15.4, 7.9, 0.22]);
  addThyPanels(fleetModels.BE20, 4.6, -4.7, 1.72, 0.98, 0.92, [-4.5, -7.2, 2.44, -6.2, -8.2, 5.45, 0.16]);
  addThyPanels(fleetModels.BE40, 5.2, -5.3, 1.68, 0.96, 0.92, [-4.9, -7.8, 2.4, -6.8, -8.8, 5.25, 0.16]);
  addThyPanels(fleetModels.DH8D, 12.2, -11.8, 2.15, 1.36, 1.32, [-10.8, -15.6, 3.2, -13.6, -16.8, 8.45, 0.24]);
  addThyPanels(fleetModels.C172, 2.3, -1.8, 1.48, 0.86, 0.8, [-5.3, -7.4, 1.62, -6.6, -7.8, 3.85, 0.12]);

  function selectAircraftModelEntry(ac) {
    const t = ac.aircraftType || (ac.rules === 'VFR' ? 'GLF4' : 'B738');
    return fleetModels[t] || fleetModels.B738;
  }

  // GROUND VEHICLES & PERSON MESHES
  const meshFollowMe = (function () {
    const mb = new MeshBuilder();
    const yellow = [0.98, 0.80, 0.08, 1];
    const black = [0.12, 0.14, 0.16, 1];
    mb.addBox(0, 0.8, 0, 5.2, 1.0, 2.2, yellow);
    mb.addBox(-0.3, 1.6, 0, 2.8, 0.85, 2.0, yellow);
    mb.addBox(0.8, 1.6, 0, 0.8, 0.7, 1.9, [0.14, 0.24, 0.34, 1]);
    mb.addBox(-1.5, 2.35, 0, 0.25, 0.75, 1.7, black);
    mb.addBox(-1.45, 2.35, -0.45, 0.28, 0.35, 0.45, yellow);
    mb.addBox(-1.45, 2.35, 0.45, 0.28, 0.35, 0.45, yellow);
    [-1.6, 1.6].forEach((wx) => [-1.05, 1.05].forEach((wz) => mb.addBox(wx, 0.4, wz, 0.85, 0.8, 0.35, black)));
    return mb.upload();
  })();

  const meshFireTruck = (function () {
    const mb = new MeshBuilder();
    const red = [0.88, 0.12, 0.12, 1];
    const white = [0.95, 0.96, 0.98, 1];
    const dark = [0.14, 0.16, 0.18, 1];
    mb.addBox(0, 1.7, 0, 11.2, 2.4, 3.0, red);
    mb.addBox(0, 1.5, 0, 11.25, 0.45, 3.04, white);
    mb.addBox(4.8, 2.2, 0, 1.7, 1.1, 2.85, [0.12, 0.22, 0.32, 1]);
    mb.addBox(3.5, 3.25, 0, 2.2, 0.55, 0.55, white);
    [-3.8, 0, 3.8].forEach((wx) => [-1.45, 1.45].forEach((wz) => mb.addBox(wx, 0.6, wz, 1.25, 1.2, 0.45, dark)));
    return mb.upload();
  })();

  const meshAmbulance = (function () {
    const mb = new MeshBuilder();
    const white = [0.96, 0.98, 1.0, 1];
    const red = [0.88, 0.14, 0.16, 1];
    const dark = [0.14, 0.16, 0.18, 1];
    mb.addBox(-0.5, 1.55, 0, 5.4, 2.2, 2.35, white);
    mb.addBox(-0.5, 1.4, 0, 5.45, 0.42, 2.4, red);
    mb.addBox(2.8, 1.15, 0, 1.6, 1.4, 2.25, white);
    mb.addBox(2.6, 1.85, 0, 1.0, 0.75, 2.15, [0.14, 0.24, 0.34, 1]);
    [-2.0, 2.2].forEach((wx) => [-1.15, 1.15].forEach((wz) => mb.addBox(wx, 0.45, wz, 0.9, 0.9, 0.35, dark)));
    return mb.upload();
  })();

  // Sleek Towbarless Pushback Towcar (matching 1000248840.jpg!)
  const meshPushback = (function () {
    const mb = new MeshBuilder();
    const white = [0.94, 0.96, 0.98, 1];
    const yellow = [0.96, 0.74, 0.08, 1];
    const dark = [0.14, 0.16, 0.19, 1];
    const glass = [0.12, 0.22, 0.32, 1];
    mb.addBox(0, 0.78, 0, 6.8, 0.96, 3.1, white);
    mb.addBox(0, 0.42, 0, 6.9, 0.28, 3.18, yellow);
    mb.addBox(-1.6, 0.92, 0, 2.0, 0.45, 2.2, dark); // Nose-wheel cradle bay
    mb.addBox(1.7, 1.48, 0, 2.1, 0.76, 2.3, glass);
    mb.addBox(1.7, 1.90, 0, 2.2, 0.14, 2.35, white);
    [-2.1, 2.1].forEach((wx) => [-1.45, 1.45].forEach((wz) => mb.addBox(wx, 0.48, wz, 1.05, 0.96, 0.42, dark)));
    return mb.upload();
  })();

  // --- AMBIENT JETWAY UNDERPASS & APRON GROUND HANDLING 3D MODELS ---
  // Passenger Apron Bus (3.0m tall -> clears 4.3m elevated jetbridge tunnels cleanly!)
  const meshApronBus = (function () {
    const mb = new MeshBuilder();
    const white = [0.95, 0.97, 0.99, 1];
    const blue = [0.06, 0.44, 0.76, 1];
    const glass = [0.11, 0.20, 0.30, 1];
    const dark = [0.14, 0.16, 0.19, 1];
    mb.addBox(0, 1.55, 0, 11.4, 2.45, 2.75, white);
    mb.addBox(0, 0.78, 0, 11.48, 0.65, 2.80, blue);
    mb.addBox(0.3, 1.95, 0, 10.6, 0.92, 2.80, glass);
    mb.addBox(5.65, 1.95, 0, 0.18, 1.15, 2.55, glass);
    mb.addBox(0, 2.86, 0, 4.8, 0.24, 1.8, [0.82, 0.86, 0.90, 1]); // Roof AC pod
    [-3.6, 3.6].forEach((wx) => [-1.35, 1.35].forEach((wz) => mb.addBox(wx, 0.48, wz, 1.0, 0.96, 0.38, dark)));
    return mb.upload();
  })();

  // Baggage Tractor + 2 Coupled Luggage Carts (for jetway service road & parked aircraft handling!)
  const meshBaggageTrain = (function () {
    const mb = new MeshBuilder();
    const yel = [0.96, 0.76, 0.10, 1];
    const wht = [0.92, 0.95, 0.98, 1];
    const dark = [0.16, 0.18, 0.22, 1];
    // Tug
    mb.addBox(4.2, 0.72, 0, 3.0, 0.85, 1.7, yel);
    mb.addBox(4.4, 1.45, 0, 1.5, 0.85, 1.55, [0.14, 0.22, 0.32, 1]);
    // 2 luggage carts with colorful bags
    [0.6, -3.4].forEach((cx) => {
      mb.addBox(cx + 1.8, 0.45, 0, 0.9, 0.12, 0.14, dark);
      mb.addBox(cx, 0.55, 0, 2.9, 0.22, 1.75, [0.64, 0.68, 0.74, 1]);
      mb.addBox(cx, 1.72, 0, 2.9, 0.12, 1.75, wht);
      mb.addBox(cx - 0.6, 1.05, -0.32, 0.85, 0.68, 0.62, [0.76, 0.16, 0.18, 1]);
      mb.addBox(cx + 0.5, 1.02, 0.35, 0.78, 0.62, 0.58, [0.12, 0.44, 0.78, 1]);
      mb.addBox(cx + 0.1, 1.08, -0.35, 0.70, 0.72, 0.55, [0.16, 0.58, 0.38, 1]);
      [-0.95, 0.95].forEach((ox) => [-0.85, 0.85].forEach((oz) => mb.addBox(cx + ox, 0.30, oz, 0.52, 0.52, 0.22, dark)));
    });
    return mb.upload();
  })();

  // TGS Passenger Boarding Stair Truck (matching 1000248842.jpg!)
  // Local coords: +X points toward the aircraft cabin door (top platform at x=+4.2, y=3.65m; bottom steps at x=-4.4, y=0.25m)
  const meshStairTruck = (function () {
    const mb = new MeshBuilder();
    const white = [0.96, 0.98, 1.0, 1];
    const red = [0.86, 0.14, 0.16, 1];
    const blue = [0.08, 0.32, 0.64, 1];
    const dark = [0.15, 0.17, 0.20, 1];
    // Truck chassis & cab
    mb.addBox(-0.2, 0.88, 0, 6.2, 0.68, 2.25, white);
    mb.addBox(1.5, 1.65, 0, 2.2, 1.18, 2.15, white);
    mb.addBox(2.2, 1.78, 0, 0.95, 0.75, 2.05, [0.12, 0.22, 0.32, 1]);
    [-2.2, 2.0].forEach((wx) => [-1.1, 1.1].forEach((wz) => mb.addBox(wx, 0.45, wz, 0.88, 0.88, 0.34, dark)));
    // Sloped stair steps & TGS side panels climbing from x=-4.4,y=0.25 -> x=+2.9,y=3.55
    const steps = 11;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const sx = -4.2 + t * 7.1;
      const sy = 0.35 + t * 3.18;
      mb.addBox(sx, sy, 0, 0.78, 0.24, 1.68, [0.76, 0.80, 0.85, 1]);
      // White TGS handrail side walls with red TGS stripe
      mb.addBox(sx, sy + 0.58, -0.88, 0.82, 0.92, 0.12, white);
      mb.addBox(sx, sy + 0.58, 0.88, 0.82, 0.92, 0.12, white);
      if (i >= 2 && i <= 6) {
        mb.addBox(sx, sy + 0.55, -0.95, 0.76, 0.42, 0.06, i < 4 ? red : blue);
        mb.addBox(sx, sy + 0.55, 0.95, 0.76, 0.42, 0.06, i < 4 ? red : blue);
      }
    }
    // Top boarding platform docking right to cabin door
    mb.addBox(3.65, 3.55, 0, 1.75, 0.26, 2.05, white);
    mb.addBox(3.65, 4.18, -1.0, 1.75, 0.95, 0.12, white);
    mb.addBox(3.65, 4.18, 1.0, 1.75, 0.95, 0.12, white);
    mb.addBox(3.65, 4.15, -1.07, 0.9, 0.45, 0.06, red);
    mb.addBox(3.65, 4.15, 1.07, 0.9, 0.45, 0.06, red);
    return mb.upload();
  })();

  // Baggage Belt Loader docked to starboard cargo hold
  const meshBeltLoader = (function () {
    const mb = new MeshBuilder();
    const yel = [0.95, 0.74, 0.10, 1];
    const dark = [0.16, 0.18, 0.22, 1];
    mb.addBox(0, 0.68, 0, 5.4, 0.78, 1.65, yel);
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      mb.addBox(-2.8 + t * 6.0, 0.85 + t * 1.45, 0, 1.15, 0.22, 0.95, dark);
    }
    [-1.8, 1.8].forEach((wx) => [-0.82, 0.82].forEach((wz) => mb.addBox(wx, 0.35, wz, 0.66, 0.66, 0.26, dark)));
    return mb.upload();
  })();

  // Articulated Person Parts (for animated Walking Pushback Technician, Marshaller with Glowing Wands & Boarding Passengers!)
  const meshUnitBoxWhite = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [0.94, 0.96, 0.98, 1]);
    return mb.upload();
  })();
  const meshUnitBoxVest = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [0.80, 0.98, 0.10, 1]); // Bright hi-vis yellow vest
    return mb.upload();
  })();
  const meshUnitBoxOrange = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [0.98, 0.46, 0.08, 1]); // Construction orange vest
    return mb.upload();
  })();
  const meshUnitBoxDark = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [0.14, 0.18, 0.25, 1]); // Trousers / boots
    return mb.upload();
  })();
  const meshUnitBoxSkin = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0, 0, 1, 1, 1, [0.92, 0.74, 0.60, 1]); // Head
    return mb.upload();
  })();
  const meshWandGlow = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0.34, 0, 0.12, 0.68, 0.12, [1.0, 0.34, 0.04, 1]); // Glowing orange/red marshalling wand!
    return mb.upload();
  })();

  function drawArticulatedPerson(wx, wy, wz, headingRad, opts) {
    const walkPhase = opts.walkPhase || 0;
    const isMoving = !!opts.isMoving;
    const vestMesh = opts.vestMesh || meshUnitBoxVest;
    const scale = opts.scale || 1.15;
    const strideDeg = isMoving ? Math.sin(walkPhase * 2.6) * 30 : 0;

    // Torso & head
    const baseMat = mat4AircraftTransform(wx, wy, wz, headingRad, 0, 0, scale);
    bindAndDrawMesh(vestMesh, mat4Multiply(baseMat, mat4TranslateScale(0, 1.24, 0, 0.42, 0.72, 0.62)));
    bindAndDrawMesh(meshUnitBoxSkin, mat4Multiply(baseMat, mat4TranslateScale(0, 1.80, 0, 0.34, 0.36, 0.34)));
    if (opts.headset) {
      bindAndDrawMesh(meshUnitBoxDark, mat4Multiply(baseMat, mat4TranslateScale(0, 1.82, 0, 0.24, 0.18, 0.44)));
    }
    // Animated swinging legs
    const legL = mat4Multiply(baseMat, mat4AircraftTransform(0, 0.88, -0.17, 0, strideDeg, 0, 1));
    const legR = mat4Multiply(baseMat, mat4AircraftTransform(0, 0.88, 0.17, 0, -strideDeg, 0, 1));
    bindAndDrawMesh(meshUnitBoxDark, mat4Multiply(legL, mat4TranslateScale(0, -0.44, 0, 0.24, 0.86, 0.24)));
    bindAndDrawMesh(meshUnitBoxDark, mat4Multiply(legR, mat4TranslateScale(0, -0.44, 0, 0.24, 0.86, 0.24)));

    // Articulated arms (for marshaller wands OR normal walking swing!)
    if (opts.marshallerMode) {
      const lRoll = opts.leftArmRollDeg || 0;
      const rRoll = opts.rightArmRollDeg || 0;
      const lPitch = opts.armPitchDeg || 0;
      const armL = mat4Multiply(baseMat, mat4AircraftTransform(0.05, 1.50, -0.38, 0, lPitch, lRoll, 1));
      const armR = mat4Multiply(baseMat, mat4AircraftTransform(0.05, 1.50, 0.38, 0, lPitch, rRoll, 1));
      bindAndDrawMesh(vestMesh, mat4Multiply(armL, mat4TranslateScale(0, 0.34, 0, 0.18, 0.68, 0.18)));
      bindAndDrawMesh(vestMesh, mat4Multiply(armR, mat4TranslateScale(0, 0.34, 0, 0.18, 0.68, 0.18)));
      // Glowing wands held at hands!
      bindAndDrawMesh(meshWandGlow, mat4Multiply(armL, mat4TranslateScale(0, 0.64, 0, 1.15, 1.15, 1.15)), { unlit: true });
      bindAndDrawMesh(meshWandGlow, mat4Multiply(armR, mat4TranslateScale(0, 0.64, 0, 1.15, 1.15, 1.15)), { unlit: true });
    } else {
      const armL = mat4Multiply(baseMat, mat4AircraftTransform(0, 1.48, -0.38, 0, -strideDeg * 0.8, 0, 1));
      const armR = mat4Multiply(baseMat, mat4AircraftTransform(0, 1.48, 0.38, 0, strideDeg * 0.8, 0, 1));
      bindAndDrawMesh(vestMesh, mat4Multiply(armL, mat4TranslateScale(0, -0.32, 0, 0.18, 0.64, 0.18)));
      bindAndDrawMesh(vestMesh, mat4Multiply(armR, mat4TranslateScale(0, -0.32, 0, 0.18, 0.64, 0.18)));
    }
  }

  // --- CONSTRUCTION ZONE 3D MODELS (Dump Truck, Bulldozer, Rotating Excavator, Jersey Barriers, ICAO "X") ---
  const meshBarrierRed = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0.55, 0, 3.6, 1.1, 0.72, [0.88, 0.14, 0.14, 1]);
    return mb.upload();
  })();
  const meshBarrierWhite = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0.55, 0, 3.6, 1.1, 0.72, [0.95, 0.96, 0.98, 1]);
    return mb.upload();
  })();
  const meshClosedXUnit = (function () {
    const mb = new MeshBuilder();
    const yel = [0.98, 0.82, 0.08, 1];
    // Unit-sized bright yellow ICAO "X" lying flat at y=0.175m
    const ptsA = [[-0.45, -0.35], [-0.35, -0.45], [0.45, 0.35], [0.35, 0.45]];
    const ptsB = [[0.35, -0.45], [0.45, -0.35], [-0.35, 0.45], [-0.45, 0.35]];
    mb.addQuad([ptsA[0][0], 0.175, ptsA[0][1]], [ptsA[1][0], 0.175, ptsA[1][1]], [ptsA[2][0], 0.175, ptsA[2][1]], [ptsA[3][0], 0.175, ptsA[3][1]], [0, 1, 0], yel);
    mb.addQuad([ptsB[0][0], 0.175, ptsB[0][1]], [ptsB[1][0], 0.175, ptsB[1][1]], [ptsB[2][0], 0.175, ptsB[2][1]], [ptsB[3][0], 0.175, ptsB[3][1]], [0, 1, 0], yel);
    return mb.upload();
  })();

  const meshDumpTruck = (function () {
    const mb = new MeshBuilder();
    const yel = [0.96, 0.70, 0.06, 1];
    const bed = [0.84, 0.42, 0.08, 1];
    const dirt = [0.42, 0.34, 0.24, 1];
    const dark = [0.14, 0.16, 0.18, 1];
    mb.addBox(3.4, 1.85, 0, 2.5, 2.2, 2.6, yel);
    mb.addBox(4.3, 2.25, 0, 0.8, 0.9, 2.45, [0.12, 0.22, 0.32, 1]);
    mb.addBox(-1.4, 2.15, 0, 6.2, 1.85, 2.75, bed);
    mb.addBox(-1.4, 3.15, 0, 5.2, 0.55, 2.35, dirt);
    mb.addBox(0.5, 0.85, 0, 8.8, 0.48, 2.2, dark);
    [-3.2, -1.6, 3.2].forEach((wx) => [-1.3, 1.3].forEach((wz) => mb.addBox(wx, 0.62, wz, 1.25, 1.25, 0.48, dark)));
    return mb.upload();
  })();

  const meshBulldozer = (function () {
    const mb = new MeshBuilder();
    const yel = [0.96, 0.72, 0.06, 1];
    const dark = [0.15, 0.17, 0.19, 1];
    const steel = [0.56, 0.60, 0.65, 1];
    // Caterpillar tracks
    [-1.45, 1.45].forEach((tz) => mb.addBox(0, 0.65, tz, 5.2, 1.25, 0.72, dark));
    // Engine hood & ROPS cab
    mb.addBox(0.8, 1.65, 0, 3.2, 1.35, 2.1, yel);
    mb.addBox(-1.1, 2.55, 0, 2.1, 1.65, 2.0, [0.14, 0.24, 0.34, 1]);
    mb.addBox(-1.1, 3.45, 0, 2.3, 0.18, 2.2, yel);
    // Heavy steel front dozer blade & push arms
    mb.addBox(3.4, 1.15, 0, 0.48, 1.75, 4.1, steel);
    mb.addBox(2.2, 0.85, -1.55, 2.4, 0.28, 0.28, yel);
    mb.addBox(2.2, 0.85, 1.55, 2.4, 0.28, 0.28, yel);
    return mb.upload();
  })();

  const meshExcavatorTracks = (function () {
    const mb = new MeshBuilder();
    const dark = [0.15, 0.17, 0.20, 1];
    [-1.4, 1.4].forEach((tz) => mb.addBox(0, 0.58, tz, 5.0, 1.15, 0.72, dark));
    mb.addBox(0, 0.85, 0, 3.2, 0.55, 2.2, dark);
    return mb.upload();
  })();
  const meshExcavatorCab = (function () {
    const mb = new MeshBuilder();
    const yel = [0.96, 0.74, 0.08, 1];
    const glass = [0.12, 0.22, 0.32, 1];
    mb.addBox(-0.8, 1.95, 0, 4.2, 1.45, 2.75, yel);
    mb.addBox(0.6, 2.55, -0.65, 1.9, 1.55, 1.25, glass);
    mb.addBox(0.6, 3.38, -0.65, 2.0, 0.16, 1.35, yel);
    return mb.upload();
  })();
  const meshExcavatorBoom = (function () {
    const mb = new MeshBuilder();
    const yel = [0.96, 0.74, 0.08, 1];
    const steel = [0.24, 0.28, 0.32, 1];
    // Boom + dipper stick + digging bucket pivoted at (0, 0, 0)
    mb.addBox(2.4, 1.35, 0.55, 5.2, 0.55, 0.45, yel);
    mb.addBox(5.2, 0.25, 0.55, 0.48, 3.4, 0.42, yel);
    mb.addBox(5.45, -1.65, 0.55, 1.45, 1.05, 1.15, steel);
    return mb.upload();
  })();

  // --- AUTONOMOUS JETWAY UNDERPASS TRAFFIC GENERATOR (1000248838.jpg!) ---
  const AMBIENT_TRAFFIC_ON = false; // kendiliğinden hareket eden otobüs/bagaj/van kapalı (FPS)
  const ambientServiceUnits = [];
  (function initAmbientServiceVehicles() {
    if (!AIRPORT.SERVICE_ROADS || !AMBIENT_TRAFFIC_ON) return;
    AIRPORT.SERVICE_ROADS.forEach((road, rIdx) => {
      const segs = [];
      let totalLen = 0;
      for (let i = 0; i < road.points.length - 1; i++) {
        const [x1, z1] = road.points[i];
        const [x2, z2] = road.points[i + 1];
        const len = Math.max(0.1, Math.hypot(x2 - x1, z2 - z1));
        segs.push({ x1, z1, x2, z2, len, s0: totalLen, s1: totalLen + len, ang: Math.atan2(z2 - z1, x2 - x1) });
        totalLen += len;
      }
      const count = rIdx === 0 ? 7 : 5;
      const kinds = ['BUS', 'BAG', 'BUS', 'VAN', 'BAG', 'BUS', 'VAN'];
      for (let k = 0; k < count; k++) {
        ambientServiceUnits.push({
          segs,
          totalLen,
          kind: kinds[k % kinds.length],
          s: (k / count) * totalLen,
          dir: k % 2 === 0 ? 1 : -1,
          speedMps: 5.5 + ((k * 2.3 + rIdx * 1.7) % 5.8)
        });
      }
    });
  })();

  function evalServiceRoadPos(unit) {
    const clampedS = Math.max(0, Math.min(unit.totalLen, unit.s));
    for (let i = 0; i < unit.segs.length; i++) {
      const sg = unit.segs[i];
      if (clampedS <= sg.s1 || i === unit.segs.length - 1) {
        const t = (clampedS - sg.s0) / sg.len;
        const heading = unit.dir > 0 ? sg.ang : sg.ang + Math.PI;
        // Right-hand lane offset (+/- 2.0m) so oncoming buses pass smoothly without colliding!
        const laneOff = 1.95;
        const rx = -Math.sin(heading) * laneOff;
        const rz = Math.cos(heading) * laneOff;
        return {
          x: sg.x1 + (sg.x2 - sg.x1) * t + rx,
          z: sg.z1 + (sg.z2 - sg.z1) * t + rz,
          heading
        };
      }
    }
    return { x: 0, z: 0, heading: 0 };
  }

  const meshPerson = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 0.48, -0.22, 0.32, 0.95, 0.32, [0.14, 0.20, 0.30, 1]);
    mb.addBox(0, 0.48, 0.22, 0.32, 0.95, 0.32, [0.14, 0.20, 0.30, 1]);
    mb.addBox(0, 1.28, 0, 0.42, 0.72, 0.68, [0.72, 0.96, 0.12, 1]);
    mb.addBox(0, 1.28, 0, 0.44, 0.14, 0.70, [0.92, 0.95, 0.98, 1]);
    mb.addBox(0, 1.84, 0, 0.36, 0.38, 0.36, [0.94, 0.76, 0.62, 1]);
    mb.addBox(0, 2.02, 0, 0.40, 0.16, 0.40, [0.98, 0.82, 0.10, 1]);
    return mb.upload();
  })();

  const meshTruck = (function () {
    const mb = new MeshBuilder();
    const cabCol = [0.14, 0.42, 0.76, 1];
    const trailerCol = [0.92, 0.94, 0.97, 1];
    const dark = [0.14, 0.16, 0.18, 1];
    mb.addBox(5.6, 1.75, 0, 3.2, 2.7, 2.55, cabCol);
    mb.addBox(6.8, 2.15, 0, 0.9, 1.0, 2.4, [0.12, 0.20, 0.30, 1]);
    mb.addBox(-2.2, 2.25, 0, 11.8, 3.1, 2.6, trailerCol);
    mb.addBox(0.5, 0.75, 0, 14.5, 0.4, 2.2, dark);
    [-6.5, -4.8, 2.8, 5.8].forEach((wx) => [-1.25, 1.25].forEach((wz) => mb.addBox(wx, 0.55, wz, 1.05, 1.1, 0.4, dark)));
    return mb.upload();
  })();

  const meshBeaconAmber = (function () {
    const mb = new MeshBuilder();
    mb.addBox(0, 2.8, 0, 0.9, 0.55, 1.4, [1.0, 0.76, 0.08, 1]);
    return mb.upload();
  })();
  const meshBeaconRedBlue = (function () {
    const mb = new MeshBuilder();
    mb.addBox(3.8, 3.3, -0.7, 0.9, 0.55, 0.9, [1.0, 0.12, 0.12, 1]);
    mb.addBox(3.8, 3.3, 0.7, 0.9, 0.55, 0.9, [0.15, 0.55, 1.0, 1]);
    return mb.upload();
  })();

  // Overhead sun planar shadow projection matrix onto y = 0.165m (cleanly above runway 0.12, arcs 0.138, puddles 0.145)
  const PLANAR_SHADOW_MAT = mat4PlanarShadow(0.165, 0.22, 0.94, 0.24);

  function drawExactPlanarShadow(mesh, modelMat, alpha, extraMesh, extraMat) {
    if (!mesh || alpha <= 0.01) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0xFF);
    gl.stencilFunc(gl.EQUAL, 0, 0xFF);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);

    const shMat = mat4Multiply(PLANAR_SHADOW_MAT, modelMat);
    bindAndDrawMesh(mesh, shMat, { shadowAlpha: alpha });
    if (extraMesh && extraMat) {
      const exShMat = mat4Multiply(PLANAR_SHADOW_MAT, extraMat);
      bindAndDrawMesh(extraMesh, exShMat, { shadowAlpha: alpha });
    }

    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  // ============================================================================
  // 3D CRASH SMOKE & FIRE PARTICLE SYSTEM
  // ============================================================================
  const fxParticles = [];
  let fxSpawnAccum = 0;

  function updateAndDrawCrashFx(dt) {
    fxSpawnAccum += dt;
    const blowVec = AIRPORT.magHeadingToVector((atis.windDir + 180) % 360);
    const windMps = (atis.windSpeed || 8) * 0.45;

    if (fxSpawnAccum >= 0.045) {
      fxSpawnAccum = 0;
      for (const ac of acRenderMap.values()) {
        if (!ac.smokeOn && !ac.fireOn) continue;
        const crashBoost = ac.crashed ? 1.45 : 1.0;
        const baseScale = (ac.unitType === 'PERSON' ? 0.35 : SIM.isGroundVehicleUnit(ac.unitType) ? 0.65 : 1.0) * crashBoost;

        if (ac.fireOn && fxParticles.length < 440) {
          const fireBurst = ac.crashed ? 3 : 2;
          for (let k = 0; k < fireBurst; k++) {
            fxParticles.push({
              kind: Math.random() < 0.45 ? 'FIRE_Y' : 'FIRE_O',
              x: ac.rx + (Math.random() - 0.5) * 6 * baseScale,
              y: ac.rz + 1.5 + Math.random() * 2.5,
              z: ac.ry + (Math.random() - 0.5) * 6 * baseScale,
              vx: blowVec.dx * windMps * 0.35 + (Math.random() - 0.5) * 3,
              vy: 7 + Math.random() * 7,
              vz: blowVec.dy * windMps * 0.35 + (Math.random() - 0.5) * 3,
              size: (2.2 + Math.random() * 2.8) * baseScale,
              age: 0,
              maxAge: 0.55 + Math.random() * 0.45
            });
          }
        }

        if ((ac.smokeOn || ac.fireOn) && fxParticles.length < 380) {
          fxParticles.push({
            kind: 'SMOKE',
            x: ac.rx + (Math.random() - 0.5) * 5 * baseScale,
            y: ac.rz + (ac.fireOn ? 4.5 : 2.0),
            z: ac.ry + (Math.random() - 0.5) * 5 * baseScale,
            vx: blowVec.dx * windMps + (Math.random() - 0.5) * 2.2,
            vy: 8.5 + Math.random() * 5.5,
            vz: blowVec.dy * windMps + (Math.random() - 0.5) * 2.2,
            size: (3.2 + Math.random() * 3.0) * baseScale,
            age: 0,
            maxAge: 3.4 + Math.random() * 1.8
          });
        }
      }
    }

    for (let i = fxParticles.length - 1; i >= 0; i--) {
      const p = fxParticles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        fxParticles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'SMOKE') {
        p.size += dt * 3.4;
        const m = mat4TranslateScale(p.x, p.y, p.z, p.size, p.size * 0.88, p.size);
        bindAndDrawMesh(meshSmokeCube, m);
      } else {
        const shrink = Math.max(0.25, 1 - p.age / p.maxAge);
        const s = p.size * shrink;
        const m = mat4TranslateScale(p.x, p.y, p.z, s, s * 1.35, s);
        bindAndDrawMesh(p.kind === 'FIRE_Y' ? meshFireYellow : meshFireOrange, m, { unlit: true });
      }
    }
  }

  function projectWorldToScreen(wx, wy, wz, viewProj) {
    const cx = viewProj[0] * wx + viewProj[4] * wy + viewProj[8] * wz + viewProj[12];
    const cy = viewProj[1] * wx + viewProj[5] * wy + viewProj[9] * wz + viewProj[13];
    const cw = viewProj[3] * wx + viewProj[7] * wy + viewProj[11] * wz + viewProj[15];
    if (cw <= 0.1) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    if (ndcX < -1.15 || ndcX > 1.15 || ndcY < -1.15 || ndcY > 1.15) return null;
    return {
      sx: (ndcX * 0.5 + 0.5) * window.innerWidth,
      sy: (-ndcY * 0.5 + 0.5) * window.innerHeight
    };
  }

  // Netlik: dokunmatik cihazda DPR tavanı 2; kare süresi çok uzarsa çözünürlük en fazla %15 düşer
  let resScale = 1;
  const MAX_RENDER_PIXELS = 1800000; // yaklaşık 1080p
  function resizeAllCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * resScale * (qualityPct / 100);
    let w = Math.floor(window.innerWidth * dpr);
    let h = Math.floor(window.innerHeight * dpr);
    // Tam ekranda piksel sayısı çok artıp takılma yapmasın diye toplam piksel üst sınırı
    if (w * h > MAX_RENDER_PIXELS) {
      const k = Math.sqrt(MAX_RENDER_PIXELS / (w * h));
      w = Math.floor(w * k);
      h = Math.floor(h * k);
    }
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (wxCanvas.width !== window.innerWidth || wxCanvas.height !== window.innerHeight) {
      wxCanvas.width = window.innerWidth;
      wxCanvas.height = window.innerHeight;
    }
  }
  window.addEventListener('resize', resizeAllCanvases);
  resizeAllCanvases();

  let dwXCache = null;
  let lastWindTxt = '';
  let lastFrameTime = performance.now();
  let slowAccumMs = 0, fastAccumMs = 0;

  function renderFrame(now) {
    if (window.__radarOverlayOn) { lastFrameTime = now; requestAnimationFrame(renderFrame); return; }
    const rawMs = Math.min(100, now - lastFrameTime);
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    if (rawMs > 34) { slowAccumMs += rawMs; fastAccumMs = 0; }
    else if (rawMs < 20) { fastAccumMs += rawMs; slowAccumMs = 0; }
    if (slowAccumMs > 1500 && resScale > 0.6) {
      resScale = Math.max(0.6, resScale - 0.05); slowAccumMs = 0; resizeAllCanvases();
    } else if (fastAccumMs > 8000 && resScale < 1) {
      resScale = Math.min(1, resScale + 0.1); fastAccumMs = 0; resizeAllCanvases();
    }

    const rotSpd = 4.6 * dt * Math.min(1.25, cam.fovDeg / cam.baseFov);
    let movedCam = false;
    if (cam.mode === 'birdseye') {
      const panSpd = Math.max(450, cam.birdsEyeElevM * 0.95) * dt;
      const cosY = Math.cos(cam.yaw);
      const sinY = Math.sin(cam.yaw);
      if (keysDown.has('ArrowLeft') || keysDown.has('KeyA')) { cam.birdsEyeX -= cosY * panSpd; cam.birdsEyeZ += sinY * panSpd; movedCam = true; }
      if (keysDown.has('ArrowRight') || keysDown.has('KeyD')) { cam.birdsEyeX += cosY * panSpd; cam.birdsEyeZ -= sinY * panSpd; movedCam = true; }
      if (keysDown.has('ArrowUp') || keysDown.has('KeyW')) { cam.birdsEyeX -= sinY * panSpd; cam.birdsEyeZ -= cosY * panSpd; movedCam = true; }
      if (keysDown.has('ArrowDown') || keysDown.has('KeyS')) { cam.birdsEyeX += sinY * panSpd; cam.birdsEyeZ += cosY * panSpd; movedCam = true; }
      cam.birdsEyeX = Math.max(-5500, Math.min(5500, cam.birdsEyeX));
      cam.birdsEyeZ = Math.max(-4500, Math.min(4500, cam.birdsEyeZ));
      cam.targetX = cam.birdsEyeX;
      cam.targetY = cam.birdsEyeElevM;
      cam.targetZ = cam.birdsEyeZ;
    } else {
      if (keysDown.has('ArrowLeft') || keysDown.has('KeyA')) { cam.yaw += rotSpd; movedCam = true; }
      if (keysDown.has('ArrowRight') || keysDown.has('KeyD')) { cam.yaw -= rotSpd; movedCam = true; }
      if (keysDown.has('ArrowUp') || keysDown.has('KeyW')) { cam.pitch = Math.min(0.95, cam.pitch + rotSpd * 0.7); movedCam = true; }
      if (keysDown.has('ArrowDown') || keysDown.has('KeyS')) { cam.pitch = Math.max(-1.15, cam.pitch - rotSpd * 0.7); movedCam = true; }
      cam.targetX = AIRPORT.TOWER.x;
      cam.targetY = cam.towerElevM + cam.liftM;
      cam.targetZ = AIRPORT.TOWER.y;
    }

    // Smooth camera position transition between Tower POV, Elevation slider changes, and Bird's-Eye Vision
    const camLerp = Math.min(1, dt * 7.5);
    cam.x += (cam.targetX - cam.x) * camLerp;
    cam.y += (cam.targetY - cam.y) * camLerp;
    cam.z += (cam.targetZ - cam.z) * camLerp;
    if (movedCam || dragging || Math.abs(cam.targetY - cam.y) > 0.5) updateTopHud();

    // Smooth 60 FPS animated AWOS Wind Needle (±15° / VRB / Gusting)
    const targetWDir = atis.liveWindDir ?? atis.windDir ?? 30;
    const targetWSpd = atis.liveWindSpeed ?? atis.windSpeed ?? 12;
    const dWDir = ((targetWDir - displayWindDir + 540) % 360) - 180;
    displayWindDir = ((displayWindDir + dWDir * Math.min(1, dt * 4.2)) % 360 + 360) % 360;
    if (displayWindDir < 0.5) displayWindDir = 360;
    displayWindKt = targetWSpd; // hız kademesiz, anında değişir
    const liveDirInt = Math.round(displayWindDir) || 360;
    const gustTxt = atis.windGustOn ? ` G${atis.windGustSpeed || (atis.windSpeed + 10)}` : '';
    const windTxt = atis.windVariable
      ? `VRB ${String(liveDirInt).padStart(3, '0')}°${gustTxt}`
      : `${String(liveDirInt).padStart(3, '0')}°${gustTxt}`;
    if (windTxt !== lastWindTxt) { lastWindTxt = windTxt; document.getElementById('atisWindDegText').textContent = windTxt; }
    drawTowerWindCircle(displayWindDir, displayWindKt);

    const isOvercast = weather && weather.precip !== 'NONE' ? 1.0 : 0.0;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(isOvercast ? 0.52 : 0.58, isOvercast ? 0.60 : 0.72, isOvercast ? 0.68 : 0.86, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    const aspect = canvas.width / Math.max(1, canvas.height);
    const proj = mat4Perspective((cam.fovDeg * Math.PI) / 180, aspect, 5.0, 42000.0);
    const view = mat4LookDirection(cam.x, cam.y, cam.z, cam.yaw, cam.pitch);
    const viewProj = mat4Multiply(proj, view);
    placeAtisMonitor();

    gl.useProgram(prog);
    gl.uniformMatrix4fv(loc.uViewProj, false, viewProj);
    gl.uniform3f(loc.uCamPos, cam.x, cam.y, cam.z);
    gl.uniform1f(loc.uVisMeters, Math.max(150, atis.visibility));
    gl.uniform1f(loc.uOvercast, isOvercast);
    gl.uniform1f(loc.uSnow, snowOn ? 1.0 : 0.0);
    gl.uniform1i(loc.uCloudTex, 1);
    gl.uniform1i(loc.uApronMap, 2);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, apronMap);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(loc.uCloudOn, cloudTex ? 1.0 : 0.0);
    if (cloudTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, cloudTex);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.uniform1f(loc.uGrassFade, grassLook.fade / 100);
    gl.uniform1f(loc.uGrassBright, grassLook.bright / 100);
    gl.uniform1f(loc.uGrassContrast, grassLook.contrast / 100);

    const isWet = !!(weather && weather.wetGround);
    const useReflections = isWet && (weather && typeof weather.reflectionsOn === 'boolean' ? weather.reflectionsOn : true);
    gl.uniform1f(loc.uWetGround, isWet ? 1.0 : 0.0);

    // Advance ambient jetway underpass buses & GSE vehicles smoothly
    for (let i = 0; i < ambientServiceUnits.length; i++) {
      const u = ambientServiceUnits[i];
      u.s += u.dir * u.speedMps * dt;
      if (u.s >= u.totalLen - 4) { u.s = u.totalLen - 4; u.dir = -1; }
      else if (u.s <= 4) { u.s = 4; u.dir = 1; }
    }

    // Smoothly interpolate all active aircraft/vehicles once per frame before reflection + real passes
    const acSnapshots = [];
    for (const ac of acRenderMap.values()) {
      ac.rx += (ac.x - ac.rx) * 0.28;
      ac.ry += (ac.y - ac.ry) * 0.28;
      ac.rz += (ac.z - ac.rz) * 0.28;

      let dH = ac.headingRad - ac.rHeading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      ac.rHeading += dH * 0.42;
      ac.rPitch += ((ac.pitchDeg || 0) - ac.rPitch) * 0.26;
      ac.rBank += ((ac.bankDeg || 0) - ac.rBank) * 0.28;

      const distToTower = Math.hypot(ac.rx - cam.x, ac.rz - cam.y, ac.ry - cam.z);
      const isVeh = SIM.isGroundVehicleUnit(ac.unitType);
      let visualScale = 1.28;
      if (ac.unitType === 'PERSON') {
        visualScale = distToTower > 250 ? Math.min(2.6, 1.15 + (distToTower - 250) / 700) : 1.15;
      } else if (isVeh) {
        visualScale = distToTower > 600 ? Math.min(1.85, 1.08 + (distToTower - 600) / 1600) : 1.08;
      } else if (distToTower > 900) {
        visualScale = Math.min(2.9, 1.28 + (distToTower - 900) / 4200);
      }

      // Check if aircraft is parked at or approaching a stand (for Marshaller + TGS Boarding Stairs & Ground Handling!)
      let nearStand = null;
      let nearStandDist = 9999;
      if (!isVeh && !ac.isHeli && ac.rz < 4.0) {
        for (let w = 0; w < AIRPORT.WAYPOINTS.length; w++) {
          const wp = AIRPORT.WAYPOINTS[w];
          if (wp.category !== 'stand') continue;
          const d = Math.hypot(ac.rx - wp.x, ac.ry - wp.y);
          if (d < nearStandDist) {
            nearStandDist = d;
            nearStand = wp;
          }
        }
      }
      acSnapshots.push({ ac, isVeh, visualScale, nearStand, nearStandDist });
    }

    const strobeOn = Math.floor(now / 140) % 6 === 0;
    const emgFlash = Math.floor(now / 160) % 2 === 0;
    const identity = mat4Identity();
    const MIRROR_MAT = mat4MirrorY(0.12);

    // Helper: Draws ALL 3D objects (Buildings, Jetbridges, Lights, Aircraft with Airline Skins, Vehicles,
    //         Jetway Buses, Marshallers, TGS Boarding Stairs & Passengers, Construction Zones)
    //         Supports BOTH normal real pass AND exact upside-down mirror reflection pass!
    function renderAll3DEntities(isReflect) {
      const wrapM = (m) => (isReflect ? mat4Multiply(MIRROR_MAT, m) : m);
      const baseOpts = isReflect ? { reflectPass: true } : {};

      // 1. Static Buildings, Jetbridges, Floodlight Masts, Runway Lights & Windsock
      bindAndDrawMesh(meshBuildingsLit, wrapM(identity), baseOpts);
      bindAndDrawMesh(meshWorldLights, wrapM(identity), { unlit: true, reflectPass: isReflect });
      thresholdLights.forEach((t) => bindAndDrawMesh(isRunwayBusy(t.rwy) ? t.busy : t.free, wrapM(identity), { unlit: true, reflectPass: isReflect }));
      {
        const blowToVec = AIRPORT.magHeadingToVector((displayWindDir + 180) % 360);
        const sockAngle = Math.atan2(blowToVec.dy, blowToVec.dx);
        const droopDeg = -Math.max(2, 35 - displayWindKt * 1.5);
        const sockMat = mat4AircraftTransform(WINDSOCK_POS.x, 8.8, WINDSOCK_POS.z, sockAngle, droopDeg, 0, 1.0);
        bindAndDrawMesh(meshWindsock, wrapM(sockMat), baseOpts);
      }

      // 2. Ambient Jetway Underpass Passenger Buses & Ground Service Vehicles (1000248838.jpg!)
      for (let i = 0; i < ambientServiceUnits.length; i++) {
        const u = ambientServiceUnits[i];
        const pos = evalServiceRoadPos(u);
        const uMat = mat4AircraftTransform(pos.x, 0.07, pos.z, pos.heading, 0, 0, 1.0);
        const mesh = u.kind === 'BUS' ? meshApronBus : u.kind === 'BAG' ? meshBaggageTrain : meshFollowMe;
        if (!isReflect) drawExactPlanarShadow(mesh, uMat, 0.34);
        bindAndDrawMesh(mesh, wrapM(uMat), baseOpts);
      }

      // 3. Construction Zones (Closed Maneuvering Areas with Jersey Barriers, ICAO "X", Dump Truck, Bulldozer & Excavator!)
      for (let ci = 0; ci < constructionZones.length; ci++) {
        const cz = constructionZones[ci];
        const czMat = mat4AircraftTransform(cz.x, 0, cz.y, cz.angleRad || 0, 0, 0, 1.0);
        const halfL = (cz.length || 95) * 0.5;
        const halfW = (cz.width || 44) * 0.5;

        // Yellow ICAO "X" closed surface marker (real pass only)
        if (!isReflect) {
          const xSz = Math.min(cz.length * 0.55, cz.width * 0.78);
          const xMat = mat4Multiply(czMat, mat4TranslateScale(0, 0, 0, xSz, 1, xSz));
          bindAndDrawMesh(meshClosedXUnit, xMat, { unlit: true });
        }

        // Red-and-white perimeter jersey barriers & flashing amber corner beacons
        const stepX = 8.5;
        let bIdx = 0;
        for (let bx = -halfL + 2; bx <= halfL - 2; bx += stepX) {
          const bMesh = (bIdx++ % 2 === 0) ? meshBarrierRed : meshBarrierWhite;
          bindAndDrawMesh(bMesh, wrapM(mat4Multiply(czMat, mat4TranslateScale(bx, 0.08, -halfW, 1, 1, 1))), baseOpts);
          bindAndDrawMesh(bMesh, wrapM(mat4Multiply(czMat, mat4TranslateScale(bx, 0.08, halfW, 1, 1, 1))), baseOpts);
        }
        for (let bz = -halfW + 3; bz <= halfW - 3; bz += 7.5) {
          const bMesh = (bIdx++ % 2 === 0) ? meshBarrierRed : meshBarrierWhite;
          const mL = mat4Multiply(czMat, mat4AircraftTransform(-halfL, 0.08, bz, Math.PI * 0.5, 0, 0, 1));
          const mR = mat4Multiply(czMat, mat4AircraftTransform(halfL, 0.08, bz, Math.PI * 0.5, 0, 0, 1));
          bindAndDrawMesh(bMesh, wrapM(mL), baseOpts);
          bindAndDrawMesh(bMesh, wrapM(mR), baseOpts);
        }
        if (emgFlash) {
          [[-halfL, -halfW], [halfL, -halfW], [halfL, halfW], [-halfL, halfW]].forEach(([cx, czOff]) => {
            bindAndDrawMesh(meshBeaconAmber, wrapM(mat4Multiply(czMat, mat4TranslateScale(cx, -1.2, czOff, 1.1, 1.1, 1.1))), { unlit: true, reflectPass: isReflect });
          });
        }

        // Active Construction Machinery moving strictly inside the fenced closed area!
        const t = now * 0.00055 + ci * 2.1;
        // 3a. Dump Truck driving back and forth
        const dtSpan = Math.max(8, halfL - 12);
        const dtPos = Math.sin(t * 1.15) * dtSpan;
        const dtDir = Math.cos(t * 1.15) >= 0 ? 0 : Math.PI;
        const dtMat = mat4Multiply(czMat, mat4AircraftTransform(dtPos, 0.08, -halfW * 0.42, dtDir, 0, 0, 1.05));
        if (!isReflect) drawExactPlanarShadow(meshDumpTruck, dtMat, 0.36);
        bindAndDrawMesh(meshDumpTruck, wrapM(dtMat), baseOpts);

        // 3b. Bulldozer pushing earth/asphalt back and forth
        const bdSpan = Math.max(6, halfL * 0.58);
        const bdPos = Math.cos(t * 0.85) * bdSpan;
        const bdDir = -Math.sin(t * 0.85) >= 0 ? 0 : Math.PI;
        const bdMat = mat4Multiply(czMat, mat4AircraftTransform(bdPos, 0.08, halfW * 0.40, bdDir, 0, 0, 1.05));
        if (!isReflect) drawExactPlanarShadow(meshBulldozer, bdMat, 0.36);
        bindAndDrawMesh(meshBulldozer, wrapM(bdMat), baseOpts);

        // 3c. Articulated Rotating Excavator (Kepçe) digging continuously!
        const exBase = mat4Multiply(czMat, mat4AircraftTransform(0, 0.08, 0, 0.3, 0, 0, 1.08));
        const swingAng = Math.sin(t * 1.45) * 1.1;
        const exCabMat = mat4Multiply(exBase, mat4AircraftTransform(0, 0, 0, swingAng, 0, 0, 1.0));
        const digPitch = 14 + Math.sin(t * 2.9) * 18;
        const exBoomMat = mat4Multiply(exCabMat, mat4AircraftTransform(1.2, 2.2, 0, 0, digPitch, 0, 1.0));
        if (!isReflect) {
          drawExactPlanarShadow(meshExcavatorTracks, exBase, 0.36);
          drawExactPlanarShadow(meshExcavatorCab, exCabMat, 0.36, meshExcavatorBoom, exBoomMat);
        }
        bindAndDrawMesh(meshExcavatorTracks, wrapM(exBase), baseOpts);
        bindAndDrawMesh(meshExcavatorCab, wrapM(exCabMat), baseOpts);
        bindAndDrawMesh(meshExcavatorBoom, wrapM(exBoomMat), baseOpts);

        // 3d. 2 Construction Workers walking safely inside fenced zone (real pass)
        if (!isReflect) {
          for (let wk = 0; wk < 2; wk++) {
            const wAngle = t * 1.2 + wk * Math.PI;
            const lx = Math.cos(wAngle) * (halfL * 0.28);
            const lz = Math.sin(wAngle) * (halfW * 0.25) + (wk === 0 ? -halfW * 0.15 : halfW * 0.15);
            const ca = Math.cos(cz.angleRad || 0);
            const sa = Math.sin(cz.angleRad || 0);
            const wx = cz.x + lx * ca - lz * sa;
            const wz = cz.y + lx * sa + lz * ca;
            drawArticulatedPerson(wx, 0.08, wz, (cz.angleRad || 0) + wAngle + Math.PI * 0.5, {
              vestMesh: meshUnitBoxOrange,
              isMoving: true,
              walkPhase: now * 0.003 + wk * 2,
              scale: 1.2
            });
          }
        }
      }

      // 4. All Simulation Aircraft (with Airline Skins!), Ground Vehicles, Pushback Technician,
      //    Open-Stand Marshaller & Parked Ground Handling Activities!
      for (let i = 0; i < acSnapshots.length; i++) {
        const { ac, visualScale, nearStand, nearStandDist } = acSnapshots[i];
        const modelMat = mat4AircraftTransform(ac.rx, ac.rz, ac.ry, ac.rHeading, ac.rPitch, ac.rBank, visualScale);

        if (ac.unitType === 'FOLLOW_ME') {
          if (!isReflect) drawExactPlanarShadow(meshFollowMe, modelMat, 0.36);
          bindAndDrawMesh(meshFollowMe, wrapM(modelMat), baseOpts);
          if (emgFlash) bindAndDrawMesh(meshBeaconAmber, wrapM(modelMat), { unlit: true, reflectPass: isReflect });
        } else if (ac.unitType === 'FIRE_TRUCK') {
          if (!isReflect) drawExactPlanarShadow(meshFireTruck, modelMat, 0.38);
          bindAndDrawMesh(meshFireTruck, wrapM(modelMat), baseOpts);
          if (emgFlash) bindAndDrawMesh(meshBeaconRedBlue, wrapM(modelMat), { unlit: true, reflectPass: isReflect });
        } else if (ac.unitType === 'AMBULANCE') {
          if (!isReflect) drawExactPlanarShadow(meshAmbulance, modelMat, 0.36);
          bindAndDrawMesh(meshAmbulance, wrapM(modelMat), baseOpts);
          if (emgFlash) bindAndDrawMesh(meshBeaconRedBlue, wrapM(modelMat), { unlit: true, reflectPass: isReflect });
        } else if (ac.unitType === 'PUSHBACK') {
          if (!isReflect) drawExactPlanarShadow(meshPushback, modelMat, 0.36);
          bindAndDrawMesh(meshPushback, wrapM(modelMat), baseOpts);
          if (emgFlash) bindAndDrawMesh(meshBeaconAmber, wrapM(modelMat), { unlit: true, reflectPass: isReflect });
        } else if (ac.unitType === 'PERSON') {
          if (!isReflect) drawExactPlanarShadow(meshPerson, modelMat, 0.34);
          bindAndDrawMesh(meshPerson, wrapM(modelMat), baseOpts);
        } else if (ac.unitType === 'TRUCK') {
          if (!isReflect) drawExactPlanarShadow(meshTruck, modelMat, 0.38);
          bindAndDrawMesh(meshTruck, wrapM(modelMat), baseOpts);
        } else {
          const entry = selectAircraftModelEntry(ac);
          let rotMat = null;
          if (entry.isHeli && entry.rotor) {
            const rotorSpin = (now * (ac.rz > 0.5 ? 0.022 : 0.008)) % (Math.PI * 2);
            rotMat = mat4AircraftTransform(
              ac.rx,
              ac.rz + entry.rotorY * visualScale,
              ac.ry,
              ac.rHeading + rotorSpin,
              ac.rPitch,
              ac.rBank,
              visualScale
            );
          }

          // Exact 3D silhouette planar shadow (real pass only)
          if (!isReflect && ac.rz < 180) {
            const altFade = Math.max(0, 1 - ac.rz / 180);
            const shAlpha = 0.42 * altFade * altFade + 0.06 * altFade;
            // uçak gölgesi 1,6 kat büyük çizilir (konum değişmez)
            const big = (m) => m && m.map((v, i) => (i < 12 && i % 4 < 3 ? v * 1.6 : v));
            drawExactPlanarShadow(entry.mesh, big(modelMat), shAlpha, entry.isHeli ? entry.rotor : entry.tailMesh, big(entry.isHeli ? rotMat : modelMat));
          }

          bindAndDrawMesh(entry.mesh, wrapM(modelMat), baseOpts);

          // Airline Skin Tail Fin + Fuselage Billboard (THY, Pegasus, AJet, Emirates, Lufthansa, Default!)
          if (entry.isLiveryAirliner) {
            const liv = getLiveryPackForAc(ac);
            bindAndDrawMesh(entry.tailMesh, wrapM(modelMat), { tex: liv.tailTex, reflectPass: isReflect });
            if (entry.sideMesh) {
              gl.enable(gl.BLEND);
              gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
              bindAndDrawMesh(entry.sideMesh, wrapM(modelMat), { tex: liv.sideTex, reflectPass: isReflect });
              if (entry.sideMeshR) bindAndDrawMesh(entry.sideMeshR, wrapM(modelMat), { tex: liv.sideTexR || liv.sideTex, reflectPass: isReflect });
              gl.disable(gl.BLEND);
            }
          }

          const gearDown = entry.fixedGear || ac.rz < 32 || (ac.rz < 130 && (ac.verticalRateFpm || 0) < -80);
          if (gearDown && entry.gear) {
            bindAndDrawMesh(entry.gear, wrapM(modelMat), baseOpts);
          }
          if (entry.isHeli && entry.rotor && rotMat) {
            bindAndDrawMesh(entry.rotor, wrapM(rotMat), baseOpts);
          }
          if (strobeOn || ac.rz > 1 || ac.speedKt > 5) {
            bindAndDrawMesh(entry.lights, wrapM(modelMat), { unlit: true, reflectPass: isReflect });
          }

          // Pushback Towcar + Walking Headset Technician guiding EVERY pushback (1000248840.jpg!)
          if (ac.pushbackActive && ac.tugPos) {
            const tugMat = mat4AircraftTransform(ac.tugPos.x, 0.06, ac.tugPos.y, ac.tugPos.headingRad, 0, 0, 1.12);
            if (!isReflect) drawExactPlanarShadow(meshPushback, tugMat, 0.36);
            bindAndDrawMesh(meshPushback, wrapM(tugMat), baseOpts);
            if (emgFlash) bindAndDrawMesh(meshBeaconAmber, wrapM(tugMat), { unlit: true, reflectPass: isReflect });

            if (!isReflect && ac.walkerPos) {
              drawArticulatedPerson(ac.walkerPos.x, 0.07, ac.walkerPos.y, ac.walkerPos.headingRad, {
                vestMesh: meshUnitBoxVest,
                headset: true,
                isMoving: ac.speedKt > 0.3,
                walkPhase: ac.walkerPos.walkPhase || 0,
                scale: 1.25
              });
            }
          }

          // Open Park Stand Animated Marshaller with Glowing Wands when aircraft taxis into / parks on remote stand!
          if (false && !isReflect && nearStand && !nearStand.hasJetbridge && nearStandDist < 95 && !ac.pushbackActive && !ac.crashed) { // marshaller kapalı (FPS)
            const nAng = typeof nearStand.standNoseAngleRad === 'number' ? nearStand.standNoseAngleRad : Math.PI * 0.5;
            const mx = nearStand.x + Math.cos(nAng) * 23.5;
            const mz = nearStand.y + Math.sin(nAng) * 23.5;
            const faceAcAng = Math.atan2(ac.ry - mz, ac.rx - mx);
            const isTaxiingIn = ac.activeCommand === 'TAXI' && ac.speedKt > 0.3;
            const isCloseStop = nearStandDist < 7.5 || ac.speedKt < 0.8;

            if (isTaxiingIn || nearStandDist < 12) {
              let lRoll, rRoll, armPitch;
              if (isCloseStop) {
                // Crossed wands overhead in crisp "X" -> STOP!
                lRoll = -36;
                rRoll = 36;
                armPitch = 14;
              } else if (nearStandDist < 18) {
                // Slow-down gentle downward signal
                const slowOsc = Math.sin(now * 0.008) * 18;
                lRoll = 128 + slowOsc;
                rRoll = -128 - slowOsc;
                armPitch = 28;
              } else {
                // Energetic "COME AHEAD" inward/overhead beckoning wave!
                const wave = Math.sin(now * 0.011) * 34;
                lRoll = 18 + wave;
                rRoll = -18 - wave;
                armPitch = 22 + Math.cos(now * 0.011) * 16;
              }
              drawArticulatedPerson(mx, 0.07, mz, faceAcAng, {
                vestMesh: meshUnitBoxVest,
                headset: true,
                marshallerMode: true,
                leftArmRollDeg: lRoll,
                rightArmRollDeg: rRoll,
                armPitchDeg: armPitch,
                scale: 1.32
              });
            }
          }

          // Parked Aircraft Ground Handling: TGS Boarding Stairs + Walking Passengers + Baggage Loader + Ground Crew (1000248842.jpg!)
          // Strictly ONLY when aircraft is parked IDLE on stand (never during pushback, taxi, or flight!)
          const isParkedAtStand = !ac.crashed && !ac.pushbackActive && ac.activeCommand === 'IDLE' && ac.speedKt < 0.5 && ac.rz < 0.5 && nearStand && nearStandDist < 22;
          if (isParkedAtStand) {
            const typeMeta = AIRPORT.AIRCRAFT_TYPE_MAP[ac.aircraftType] || { lengthM: 38 };
            const isLarge = typeMeta.lengthM >= 22;
            const fx = Math.cos(ac.rHeading);
            const fz = Math.sin(ac.rHeading);
            const rx = -fz; // Starboard (+right)
            const rz = fx;
            const acLocalPt = (f, r) => [ac.rx + fx * f + rx * r, ac.ry + fz * f + rz * r];

            // 1. Starboard Baggage Belt Loader + Baggage Cart + Ground Crew (inside ERA!)
            if (isLarge) {
              const [bx, bz] = acLocalPt(-4.5, 6.8);
              const beltMat = mat4AircraftTransform(bx, 0.06, bz, ac.rHeading - Math.PI * 0.5, 0, 0, 1.0);
              if (!isReflect) drawExactPlanarShadow(meshBeltLoader, beltMat, 0.34);
              bindAndDrawMesh(meshBeltLoader, wrapM(beltMat), baseOpts);

              if (!isReflect) {
                const crewPhase = now * 0.0022 + i * 1.7;
                const cOff = Math.sin(crewPhase) * 3.2;
                const [cx, cz] = acLocalPt(-4.5 + cOff, 11.4);
                drawArticulatedPerson(cx, 0.07, cz, ac.rHeading + (Math.cos(crewPhase) >= 0 ? 0 : Math.PI), {
                  vestMesh: meshUnitBoxVest,
                  isMoving: true,
                  walkPhase: crewPhase * 2.2,
                  scale: 1.18
                });
              }
            }

            // 2. Open Remote Stands (!hasJetbridge): TGS Passenger Boarding Stair Truck + Waiting Apron Bus + Boarding/Deboarding Passengers!
            if (!nearStand.hasJetbridge && isLarge) {
              const doorFwd = typeMeta.lengthM * 0.28;
              // Dock stair truck top platform neatly at forward port (-left) door!
              const [sx, sz] = acLocalPt(doorFwd, -7.2);
              const stairHdg = ac.rHeading + Math.PI * 0.5; // +X of stair truck points toward aircraft door
              const stairMat = mat4AircraftTransform(sx, 0.06, sz, stairHdg, 0, 0, 1.02);
              if (!isReflect) drawExactPlanarShadow(meshStairTruck, stairMat, 0.36);
              bindAndDrawMesh(meshStairTruck, wrapM(stairMat), baseOpts);

              // Waiting Passenger Apron Bus safely inside stand staging side
              const [busX, busZ] = acLocalPt(doorFwd - 4.0, -15.4);
              const busMat = mat4AircraftTransform(busX, 0.06, busZ, ac.rHeading, 0, 0, 0.96);
              if (!isReflect) drawExactPlanarShadow(meshApronBus, busMat, 0.34);
              bindAndDrawMesh(meshApronBus, wrapM(busMat), baseOpts);

              // Animated Passengers climbing up the TGS boarding stairs & walking from the apron bus (real pass)
              if (false) { // otonom yolcu animasyonu kapalı (FPS)
                const paxOutfits = [meshUnitBoxWhite, meshUnitBoxDark, meshUnitBoxOrange, meshUnitBoxWhite];
                for (let pk = 0; pk < 4; pk++) {
                  const u = ((now * 0.00018 + pk * 0.25 + i * 0.13) % 1.0);
                  let px, py, pz, pHdg;
                  if (u < 0.38) {
                    // Walking from apron bus door to bottom of stairs
                    const wu = u / 0.38;
                    const [x0, z0] = acLocalPt(doorFwd - 2.0, -13.4);
                    const [x1, z1] = acLocalPt(doorFwd, -11.6);
                    px = x0 + (x1 - x0) * wu;
                    pz = z0 + (z1 - z0) * wu;
                    py = 0.07;
                    pHdg = Math.atan2(z1 - z0, x1 - x0);
                  } else {
                    // Climbing smoothly up the TGS stair ramp right into the forward door!
                    const su = (u - 0.38) / 0.62;
                    const rDist = -11.6 + su * 7.8;
                    [px, pz] = acLocalPt(doorFwd, rDist);
                    py = 0.35 + su * 3.22;
                    pHdg = stairHdg;
                  }
                  drawArticulatedPerson(px, py, pz, pHdg, {
                    vestMesh: paxOutfits[pk % paxOutfits.length],
                    isMoving: true,
                    walkPhase: now * 0.004 + pk * 1.9,
                    scale: 1.05
                  });
                }
              }
            }
          }
        }
      }
    }

    // =========================================================================
    // PASS 1: SKY DOME + OUTER GRASS/MOUNTAINS (NON-REFLECTIVE)
    // =========================================================================
    gl.depthMask(false);
    const skyModel = mat4Identity();
    skyModel[12] = cam.x;
    skyModel[13] = 0;
    skyModel[14] = cam.z;
    bindAndDrawMesh(meshSkyDome, skyModel, { unlit: true });
    gl.depthMask(true);

    bindAndDrawMesh(meshTerrainOuter, identity);
    if (portraitTex) bindAndDrawMesh(meshPortrait, identity, { tex: portraitTex });

    // =========================================================================
    // PASS 2: PHYSICALLY-BASED WET GROUND PLANAR REFLECTIONS (STENCIL MASKED, ZERO DOUBLE-BLEND!)
    // =========================================================================
    if (useReflections) {
      // 2a. Mark reflective wet pavement (aprons, taxiways, fillets, runways, puddles) into Stencil = 1
      gl.colorMask(false, false, false, false);
      gl.depthMask(false);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilMask(0xFF);
      gl.stencilFunc(gl.ALWAYS, 1, 0xFF);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);

      bindAndDrawMesh(meshWetPavement, identity);
      bindAndDrawMesh(meshRwy03L, identity);
      bindAndDrawMesh(meshRwy03R, identity);
      for (let i = 0; i < puddles.length; i++) {
        const pdl = puddles[i];
        bindAndDrawMesh(meshPuddleUnit, mat4TranslateScale(pdl.x, 0, pdl.y, pdl.radius, 1, pdl.radius));
      }

      // 2b. Render OPAQUE upside-down mirrored sky & 3D world strictly where Stencil == 1!
      gl.colorMask(true, true, true, true);
      gl.stencilFunc(gl.EQUAL, 1, 0xFF);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);

      // Mirrored sky reflection
      gl.depthMask(false);
      bindAndDrawMesh(meshSkyDome, mat4Multiply(MIRROR_MAT, skyModel), { unlit: true, reflectPass: true });

      // Mirrored buildings, jetbridges, lights, aircraft, liveries, buses & construction machinery (opaque with depth!)
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      renderAll3DEntities(true);

      // Clear depth & stencil, re-stamp outer terrain depth, then blend Fresnel wet pavement cleanly on top!
      gl.disable(gl.STENCIL_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.colorMask(false, false, false, false);
      bindAndDrawMesh(meshTerrainOuter, identity);
      gl.colorMask(true, true, true, true);

      // 2c. Blend wet pavement with Schlick Fresnel grazing-angle reflectivity!
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      bindAndDrawMesh(meshWetPavement, identity, { fresnelR0: 0.18 });
      bindAndDrawMesh(meshRwy03L, identity, { tex: texRwy03L, fresnelR0: 0.22 });
      bindAndDrawMesh(meshRwy03R, identity, { tex: texRwy03R, fresnelR0: 0.22 });
      bindAndDrawMesh(meshSurfaceMarkings, identity, { fresnelR0: 0.10 });
      for (let i = 0; i < puddles.length; i++) {
        const pdl = puddles[i];
        bindAndDrawMesh(meshPuddleUnit, mat4TranslateScale(pdl.x, 0, pdl.y, pdl.radius, 1, pdl.radius), { fresnelR0: 0.42 });
      }
      gl.disable(gl.BLEND);
    } else {
      // Dry ground OR Wet ground with reflections toggled OFF
      bindAndDrawMesh(meshWetPavement, identity);
      bindAndDrawMesh(meshRwy03L, identity, { tex: texRwy03L });
      bindAndDrawMesh(meshRwy03R, identity, { tex: texRwy03R });
      bindAndDrawMesh(meshSurfaceMarkings, identity);
      for (let i = 0; i < puddles.length; i++) {
        const pdl = puddles[i];
        bindAndDrawMesh(meshPuddleUnit, mat4TranslateScale(pdl.x, 0, pdl.y, pdl.radius, 1, pdl.radius));
      }
    }

    // =========================================================================
    // PASS 3: REAL 3D SCENE (EXACT PLANAR SHADOWS + ALL 3D OBJECTS & ACTIVITIES!)
    // =========================================================================
    renderAll3DEntities(false);

    // Update optional 3D Callsign Labels
    // [gövde arkasına uzaklık, kuyruk yüksekliği]
    const TAIL = { GLF4: [13.5, 7.4], GLF5: [13.5, 8.1], BE20: [7.2, 5.7], BE40: [7.8, 5.5], DH8D: [15.5, 8.7], C172: [7, 4.1] };
    if (dwXCache === null) dwXCache = Math.max(...AIRPORT.WAYPOINTS.filter((w) => /^[NS]DW_/.test(w.id)).map((w) => Math.abs(w.x))) + 400;
    const dwX = dwXCache;
    for (let i = 0; i < acSnapshots.length; i++) {
      const { ac, isVeh, visualScale } = acSnapshots[i];
      if (!isVeh) {
        // Havadaki ışık downwind'e gelince başlar (düz finalden gelenlerde finalde)
        if (ac.rz <= 4) { ac._wasGround = true; ac._dw = false; }
        else if (!ac._dw) {
          const onDownwind = Math.abs(Math.abs(ac.ry) - (AIRPORT.PAT_Y || 1460)) < 350 && Math.abs(ac.rx) < dwX;
          const straightFinal = !ac._wasGround && Math.abs(ac.ry) < 500 && Math.abs(ac.rx) < 5 * 1852;
          ac._dw = onDownwind || straightFinal;
        }
        if (!ac._beacon) {
          ac._beacon = document.createElement('div');
          ac._beacon.className = 'ac-beacon';
          labelsLayer.appendChild(ac._beacon);
        }
        const [len, top] = TAIL[ac.aircraftType] || [14, 8];
        const p = projectWorldToScreen(ac.rx - Math.cos(ac.rHeading) * len * visualScale, ac.rz + top * visualScale, ac.ry - Math.sin(ac.rHeading) * len * visualScale, viewProj);
        const bAir = ac.rz > 4;
        if (ac._bAir !== bAir) { ac._bAir = bAir; ac._beacon.classList.toggle('air', bAir); }
        // Havadaki sarı ışık: 5 NM'de çok zor seçilir, yaklaştıkça belirginleşir (en fazla eski boyutu)
        const nm = Math.hypot(ac.rx, ac.ry) / 1852;
        const near = bAir ? Math.max(0, Math.min(1, (5 - nm) / 4)) : 1; // 1 NM'de tam
        const look = bAir ? Math.round(near * 50) / 50 : 1;
        if (ac._look !== look) {
          ac._look = look;
          ac._beacon.style.transform = `scale(${0.35 + 0.65 * look})`;
          ac._beacon.style.filter = `opacity(${0.15 + 0.85 * look * look})`;
        }
        const bDisp = p && (ac.rz <= 4 || (ac._dw && nm <= 5)) ? 'block' : 'none';
        if (ac._bDisp !== bDisp) { ac._bDisp = bDisp; ac._beacon.style.display = bDisp; }
        if (p) {
          const bx = Math.round(p.sx), by = Math.round(p.sy);
          if (ac._bx !== bx) { ac._bx = bx; ac._beacon.style.left = `${bx}px`; }
          if (ac._by !== by) { ac._by = by; ac._beacon.style.top = `${by}px`; }
        }
      }
      if (showCallsignTags) {
        if (!ac._domEl) {
          const el = document.createElement('div');
          el.className = `ac-3d-tag${isVeh ? ' gnd' : ac.rules === 'VFR' ? ' vfr' : ''}`;
          labelsLayer.appendChild(el);
          ac._domEl = el;
        }
        const tagH = isVeh ? 4.5 : 10;
        const scr = projectWorldToScreen(ac.rx, ac.rz + tagH * visualScale, ac.ry, viewProj);
        if (scr) {
          ac._domEl.style.display = 'block';
          ac._domEl.style.left = `${scr.sx}px`;
          ac._domEl.style.top = `${scr.sy}px`;
          ac._domEl.textContent = isVeh
            ? `${ac.callsign} • ${ac.speedKt}KT`
            : ac.isHeli
            ? `${ac.callsign} [${ac.aircraftType}] • ${Math.round(ac.rz)}m (${ac.altFt}FT) • ${ac.speedKt}KT`
            : `${ac.callsign} [${ac.aircraftType}] • ${ac.altFt}FT • ${ac.speedKt}KT`;
        } else {
          ac._domEl.style.display = 'none';
        }
      } else if (ac._domEl) {
        ac._domEl.remove();
        ac._domEl = null;
      }
    }

    updateAndDrawCrashFx(dt);
    renderWeatherOverlay(dt, now);

    requestAnimationFrame(renderFrame);
  }

  requestAnimationFrame(renderFrame);
})();;
  (function () {
    const btn = document.getElementById('btnGoRadar');
    const room = new URLSearchParams(location.search).get('room');
    let frame = null;
    function show(on) {
      if (!frame) {
        frame = document.createElement('iframe');
        // Kuleye misafir olarak girilen oda: radar da yalnızca izleyici açılır
        const guest = !!room && new URLSearchParams(location.search).get('host') !== '1';
        frame.src = './radar.html?embed=1' + (room ? '&room=' + encodeURIComponent(room) : '') + (guest ? '&view=1' : '');
        frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:1000;background:#07131f';
        document.body.appendChild(frame);
      }
      window.__radarOverlayOn = !!on;
      frame.style.visibility = on ? 'visible' : 'hidden';
      if (on) frame.focus(); else window.focus();
    }
    const isEmbed = new URLSearchParams(location.search).has('embed');
    btn.addEventListener('click', () => {
      btn.blur();
      if (isEmbed) parent.postMessage('atc-radar', location.origin); else show(true);
    });
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data === 'atc-kule') show(false); });
  })();
  ;
  (function () {
    const tick = () => { document.getElementById('awosZ').textContent = new Date().toISOString().slice(11, 19); };
    tick();
    setInterval(tick, 500);
  })();
  
