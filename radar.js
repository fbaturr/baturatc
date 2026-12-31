/* radar.html sayfasının betiği. engine.js'den SONRA yüklenir. */
/**
 * ATC Instructor / Admin Ground & Area Radar Client (v4)
 * Supports:
 *  - Left Orbit (ORBIT_L) & Right Orbit (ORBIT_R) with directional arrow rendering
 *  - Aircraft Type Selector (GLF4, GLF5, BE20, BE40, C172, DH8D, B738, A320, A333) in both Spawn & Selected Panel
 *  - Auto Geographic Turkish ICAO Origin/Destination + Gate + Unique Callsigns + 1xxx VFR Squawks
 *  - Speed Slider, Crash Smoke/Fire, Rain/Snow & Puddles, 6 Ground Vehicle/Person types, Laser-straight 5/10 NM fixes
 */
(function () {
  const AIRPORT = window.AIRPORT_DATA;

  // İzleyici (?view=1) ayarları ayrı saklanır: aynı tarayıcıda bile kurucunun ayarlarına dokunmaz
  const localStorage = (function () {
    const real = window.localStorage;
    if (new URLSearchParams(location.search).get('view') !== '1') return real;
    const P = 'izleyici:';
    // İzleyicinin varsayılan ayarları
    const DEF = {
      baturatc_focus: '0', baturatc_stabil: '0', baturatc_tagSnap: '1', baturatc_autoStop: '1',
      baturatc_twyNames: '1', baturatc_hide03L21R: '1', baturatc_gridBg: '0', baturatc_ils: '1',
      baturatc_cmdColor: '0', baturatc_onlyMyStand: '1',
      baturatc_rings: '1', baturatc_gndTagSnap: '0', baturatc_selBox: '0', baturatc_selColor: '#b57bff'
    };
    const own = () => Object.keys(real).filter((k) => k.indexOf(P) === 0).map((k) => k.slice(P.length));
    return {
      getItem: (k) => {
        const v = real.getItem(P + k);
        return v !== null ? v : DEF[k] ?? null;
      },
      setItem: (k, v) => real.setItem(P + k, v),
      removeItem: (k) => real.removeItem(P + k),
      key: (i) => own()[i],
      get length() { return own().length; }
    };
  })();

  // Herkesin kayıtlı ayarları bir kez sıfırlanır (yeni varsayılanlar geçerli olur)
  try {
    if (!localStorage.getItem('baturatc_reset2')) {
      ['focus', 'stabil', 'tagSnap', 'gndTagSnap', 'autoStop', 'twyNames', 'hide03L21R', 'onlyMyStand', 'gridBg',
        'ils', 'rings', 'selBox', 'selColor', 'cmdColor', 'ui', 'panelAlpha', 'keys', 'phoneDef']
        .forEach((k) => localStorage.removeItem('baturatc_' + k));
      localStorage.setItem('baturatc_reset2', '1');
    }
  } catch (_) { /* yoksay */ }

  // Telefon varsayılan tikleri (bir kez yazılır, sonraki değişiklikler kalır)
  try {
    if (window.matchMedia('(pointer: coarse) and (max-width: 740px), (pointer: coarse) and (max-height: 520px)').matches && !localStorage.getItem('baturatc_phoneDef')) {
      ['selBox', 'gridBg', 'stabil', 'focus', 'gndTagSnap', 'cmdColor'].forEach((k) => localStorage.setItem('baturatc_' + k, '0'));
      ['tagSnap', 'autoStop', 'twyNames', 'hide03L21R', 'ils', 'rings'].forEach((k) => localStorage.setItem('baturatc_' + k, '1'));
      localStorage.setItem('baturatc_phoneDef', '1');
    }
  } catch (_) { /* yoksay */ }

  // Meydan kodu yanına küçük harfli şehir/meydan adı (LTAC hariç): "LTCD erzincan"
  const ICAO_CITY_NAMES = {
    LTAB: 'ankara güvercinlik', LTAD: 'ankara etimesgut', LTAE: 'ankara akıncı', LTAF: 'adana',
    LTAG: 'incirlik', LTAH: 'afyon', LTAI: 'antalya', LTAJ: 'gaziantep', LTAL: 'kastamonu',
    LTAN: 'konya', LTAP: 'merzifon', LTAR: 'sivas', LTAS: 'zonguldak', LTAT: 'malatya',
    LTAU: 'kayseri', LTAV: 'çorum', LTAW: 'tokat', LTAY: 'denizli', LTAZ: 'nevşehir',
    LTBF: 'balıkesir', LTBG: 'bandırma', LTBH: 'çanakkale', LTBI: 'eskişehir', LTBJ: 'izmir',
    LTBL: 'izmir çiğli', LTBO: 'uşak', LTBQ: 'kocaeli', LTBR: 'bursa', LTBS: 'dalaman',
    LTBU: 'tekirdağ', LTBV: 'bodrum', LTBX: 'istanbul hezarfen', LTBY: 'eskişehir polatkan',
    LTBZ: 'kütahya', LTCA: 'elazığ', LTCB: 'ordu-giresun', LTCC: 'diyarbakır', LTCD: 'erzincan',
    LTCE: 'erzurum', LTCF: 'kars', LTCG: 'trabzon', LTCH: 'ığdır', LTCI: 'van', LTCJ: 'batman',
    LTCK: 'muş', LTCL: 'siirt', LTCM: 'sinop', LTCN: 'kahramanmaraş', LTCO: 'ağrı', LTCP: 'adıyaman',
    LTCR: 'mardin', LTCS: 'şanlıurfa', LTCU: 'bingöl', LTCV: 'şırnak', LTCW: 'hakkari',
    LTDA: 'hatay', LTDB: 'çukurova', LTFC: 'isparta', LTFD: 'edremit', LTFE: 'milas-bodrum',
    LTFG: 'gazipaşa-alanya', LTFH: 'samsun', LTFJ: 'sabiha gökçen', LTFK: 'gökçeada',
    LTFM: 'istanbul', LTFO: 'rize-artvin'
  };
  function icaoTxt(code) {
    const c = String(code || 'LTAC').trim().toUpperCase();
    const name = ICAO_CITY_NAMES[c];
    return name && c !== 'LTAC' ? `${c} ${name}` : c;
  }
  const SIM = window.SIM_ENGINE;
  const canvas = document.getElementById('radarCanvas');
  const ctx = canvas.getContext('2d');

  const camera = {
    x: 0,
    y: 40,
    scale: 0.19,
    minScale: 0.013,
    maxScale: 1.85
  };

  let serverState = {
    zTime: { hhmm: '--:--', hhmmss: '--:--:--', compact: '----Z' },
    simSpeed: 1,
    simPaused: false,
    atis: { infoCode: 'A', windDir: 30, windSpeed: 12, temp: 19, dewPoint: 8, qnh: 1016, visibility: 9999 },
    weather: { precip: 'NONE', wetGround: false, reflectionsOn: true },
    puddles: [],
    constructionZones: [],
    aircraft: [],
    towerPermissions: { allowPovHeight: false, allowBirdsEye: false },
    connectedClients: { total: 1, tower: 0, radar: 1 }
  };

  const renderAcMap = new Map();

  let selectedAircraftId = null;
  let draftRoute = [];
  const seenAirborne = new Set(); // havada görülmüş uçaklar = inen trafik
  const seenGround = new Set(), seenDeparted = new Set(); // yerden kalkanlar
  let autoRouteMode = false; // OTO ROTA: sıradaki hedef tıklaması en kısa taksi rotasını çizer
  let hoveredWaypoint = null;
  let hoveredAircraftId = null;
  let pickingSpawnPoint = false;
  let spawnAfterPick = false;
  let placingPuddleMode = false;
  let placingConstrMode = false;
  let stripFolded = window.innerWidth < 680;

  const layers = {
    labels: false,
    groundNodes: true,
    airNodes: true
  };

  let overlapPrevention = true;
  const labelOffsets = new Map(); // acId -> { dx, dy, pinned }
  const orbitLabelAnchor = new Map(); // acId -> { wx, wy } etiketin dünya konumu (uçak hareket etse de sabit)
  const labelAnchorReset = new Set(); // çift tıkla varsayılan konuma dönecek etiketler
  const followMeReleaseAt = new Map(); // Follow Me etiketi bırakılma zamanı (5 sn sonra geri döner)
  const followMeFree = new Set(); // elle sürüklenen Follow Me etiketleri (diğerleri hep marker'ın tam üstünde)
  const resolvedTagPos = new Map(); // acId -> { x, y }
  const tagSpawn = new Map(); // acId -> doğduğu yer; uçak kıpırdayınca etiket her yerden geçebilir
  const tagZoneState = new Map(); // acId -> 'pattern' | 'inside' | null (çağrı adı bölge kuralı)
  const tagModeState = new Map(); // acId -> 'pattern' | 'orbit' | 'escort' | null (etiketin uçağı takip biçimi)
  const tagHold = new Map(); // acId -> { releaseAt, sig } elle çekilen etiket: bırakıldıktan 10 sn sonra uçağın yanına döner
  const TAG_HOLD_MS = 4000; // orbit
  var gndTagSnap = false; // ayar: yerdeki etiket geri yapışsın
  const freeTagHold = new Map(); // elle çekilen kalkış / yer etiketleri
  var tagSnap = true; // ayar: sürüklenen etiket uçağa geri yapışsın
  var selColor = '#b57bff'; // ayar: seçili uçak rengi
  var selBox = false; // ayar: seçili uçağın çağrı adı kutusu
  try { selBox = localStorage.getItem('baturatc_selBox') === '1'; } catch (_) { /* yoksay */ }
  // ekran ayar modu: boyut (%) ve konum (px)
  const UI_DEFAULTS = {
    al: {}, // uyarı türü -> { size, x, y, box, color }
    airTag: 100, gndTag: 92, tagZoom: true,
    airTagZoom: true, gndTagZoom: true, // çağrı adı: zoom ile küçülsün (havadaki / yerdeki ayrı)
    airIcon: 100, gndIcon: 100, airIconZoom: true, gndIconZoom: true, // uçak simgesi boyutu (%) ve zoom ile ölçeklenme
    ringOn: true, ringR: 20, ringW: 3 // uyarı halkası: göster, yarıçap (px), kalınlık
  };
  var ui = Object.assign({}, UI_DEFAULTS);
  var uiPreview = null; // ayar modunda örneği gösterilen uyarı türü
  try { Object.assign(ui, JSON.parse(localStorage.getItem('baturatc_ui') || '{}')); } catch (_) { /* yoksay */ }
  // Eski kayıtta tek 'tagZoom' vardı: yeni ayrı ayarlar onu devralır
  try {
    const savedUi = JSON.parse(localStorage.getItem('baturatc_ui') || '{}');
    if (savedUi.airTagZoom === undefined) ui.airTagZoom = ui.tagZoom !== false;
    if (savedUi.gndTagZoom === undefined) ui.gndTagZoom = ui.tagZoom !== false;
  } catch (_) { /* yoksay */ }
  Object.assign(ui, { ringOn: true, ringR: 12, ringW: 2 }); // uyarı halkası herkeste sabit
  Object.assign(ui, { airIcon: 67, gndIcon: 100, airIconZoom: true, gndIconZoom: true }); // uçak boyutu sabit
  var cmdColorOn = false; // ayar: komutla değişen etiket rengi
  try {
    cmdColorOn = localStorage.getItem('baturatc_cmdColor') === '1';
    // eski özel uyarı renkleri bir kez silinir, komut renkleri görünsün
    if (!localStorage.getItem('baturatcAlMig')) {
      ['tag_start', 'ground', 'pas', 'orbit'].forEach((k) => {
        const c = ui.al && ui.al[k];
        if (c) { delete c.color; delete c.boxColor; delete c.box; }
      });
      localStorage.setItem('baturatc_ui', JSON.stringify(ui));
      localStorage.setItem('baturatcAlMig', '1');
    }
  } catch (_) { /* yoksay */ }
  try {
    tagSnap = localStorage.getItem('baturatc_tagSnap') !== '0';
    gndTagSnap = localStorage.getItem('baturatc_gndTagSnap') === '1';
    selColor = localStorage.getItem('baturatc_selColor') || selColor;
  } catch (_) { /* yoksay */ }
  const TAG_HOLD_PATTERN_MS = 4000; // downwind/base
  const TAG_HOLD_INBOUND_MS = 5000; // 10 NM -> 5 NM -> downwind/final
  let draggingTag = null;
  const tagWasOnGround = new Set(); // yerde görülen uçaklar
  const airfieldStick = new Set(); // havada meydana giren uçaklar: inene kadar etiket yapışık
  const tagAirFollow = new Set();   // kalkan uçaklar: etiket uçakla gider
  const gndTagSig = new Map();      // yeni komutta 5 sn sayacı baştan başlar
  let scrubbingReplay = false;

  const UNIT_LABELS = {
    AIRCRAFT: 'UÇAK',
    FOLLOW_ME: 'FOLLOW ME',
    FIRE_TRUCK: 'İTFAİYE',
    AMBULANCE: 'AMBULANS',
    PUSHBACK: 'PUSHBACK',
    PERSON: 'İNSAN',
    TRUCK: 'TIR'
  };

  // DOM References
  const wsStatusDot = document.getElementById('wsStatusDot');
  const netModeBadge = document.getElementById('netModeBadge');
  const btnCopyRoomInvite = document.getElementById('btnCopyRoomInvite');
  const roomCodeText = document.getElementById('roomCodeText');
  const connClientsBadge = document.getElementById('connClientsBadge');
  const hoverNodeBadge = document.getElementById('hoverNodeBadge');
  const spawnPickBanner = document.getElementById('spawnPickBanner');
  const pickBannerText = document.getElementById('pickBannerText');
  const aircraftPanel = document.getElementById('aircraftPanel');
  const acFieldsGrid = document.getElementById('acFieldsGrid');

  const acHeaderCallsign = document.getElementById('acHeaderCallsign');
  const inpSpeedSlider = document.getElementById('inpSpeedSlider');
  const lblSpeedReadout = document.getElementById('lblSpeedReadout');
  const btnAutoSpeed = document.getElementById('btnAutoSpeed');
  const btnToggleSmoke = document.getElementById('btnToggleSmoke');
  const btnToggleFire = document.getElementById('btnToggleFire');

  const inpCallsign = document.getElementById('inpCallsign');
  const selAcType = document.getElementById('selAcType');
  const selRules = document.getElementById('selRules');
  const inpGate = document.getElementById('inpGate');
  const inpOrigin = document.getElementById('inpOrigin');
  const inpDest = document.getElementById('inpDest');
  const inpAirway = document.getElementById('inpAirway');
  const inpSquawk = document.getElementById('inpSquawk');
  const inpLevel = document.getElementById('inpLevel');
  const inpStar = document.getElementById('inpStar');
  const inpEta = document.getElementById('inpEta');
  const cityOrigin = document.getElementById('cityOrigin');
  const cityDest = document.getElementById('cityDest');
  // Meydan kodunun altındaki küçük şehir yazısı (LTCD ➔ erzincan); LTAC için yazılmaz
  function updateCityLabels() {
    const nameOf = (code) => {
      const c = String(code || '').trim().toUpperCase();
      return c && c !== 'LTAC' ? (ICAO_CITY_NAMES[c] || '') : '';
    };
    if (cityOrigin) cityOrigin.textContent = nameOf(inpOrigin.value);
    if (cityDest) cityDest.textContent = nameOf(inpDest.value);
  }
  const lblEta = document.getElementById('lblEta');
  const etaFieldWrap = document.getElementById('etaFieldWrap');
  // Follow Me: verilen taksi bitince 3 sn sonra otomatik olarak yerine (FM_BASE) döner
  const lastCmd = new Map(); // id -> son verilen komut (düğme yanıp söner)
  const fmReturn = new Map(); // id -> { moved, idleSince }
  const fmTrail = new Map(); // id -> yerinden çıktığından beri gittiği noktalar
  function trackFollowMe(msg) {
    if (!msg || msg.type !== 'ASSIGN_COMMAND' || msg.command === 'HOLD') return;
    const u = renderAcMap.get(msg.id);
    if (!u || u.unitType !== 'FOLLOW_ME') return;
    const r = msg.route || [];
    if (msg.command === 'TAXI' && r.length && r[r.length - 1] !== 'FM_BASE') {
      const trail = fmTrail.get(msg.id) || [];
      r.forEach((p) => {
        const k = trail.indexOf(p);
        if (k >= 0) trail.length = k; // aynı noktadan tekrar geçtiyse döngüyü at
        trail.push(p);
      });
      fmTrail.set(msg.id, trail);
      fmReturn.set(msg.id, { moved: false, idleSince: 0 });
    } else {
      fmReturn.delete(msg.id);
      fmTrail.delete(msg.id);
    }
  }
  function stepFollowMeReturn(list) {
    fmReturn.forEach((st, id) => {
      const u = list.find((a) => a.id === id);
      if (!u || u.crashed) { fmReturn.delete(id); return; }
      if (u.speedKt > 1) st.moved = true;
      const idle = st.moved && !u.paused && u.speedKt < 0.5 && !(u.activeRoute && u.routeIndex < u.activeRoute.length);
      if (!idle) { st.idleSince = 0; return; }
      if (!st.idleSince) st.idleSince = Date.now();
      if (Date.now() - st.idleSince < 3000) return;
      fmReturn.delete(id);
      // Geldiği yoldan geri döner (FM_BASE taksi ağına bağlı değil)
      const route = (fmTrail.get(id) || []).slice(0, -1).reverse().concat('FM_BASE');
      fmTrail.delete(id);
      sendNet({ type: 'ASSIGN_COMMAND', id, command: 'TAXI', route });
    });
  }
  // Alan başlıkları kesilmesin: sığmayan yazı küçültülür, panel büyümez
  function fitFieldLabels() {
    document.querySelectorAll('#acFieldsGrid .field-item label').forEach((el) => {
      el.style.fontSize = el.style.letterSpacing = '';
      if (!el.clientWidth || el.scrollWidth <= el.clientWidth) return;
      el.style.letterSpacing = '-0.2px';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth && size > 5.5) el.style.fontSize = (size -= 0.25) + 'px';
    });
  }
  const fieldsGrid = document.getElementById('acFieldsGrid');
  if (fieldsGrid && window.ResizeObserver) new ResizeObserver(fitFieldLabels).observe(fieldsGrid);
  const acHeaderType = document.getElementById('acHeaderType');
  // Tahmini Varış / Geliş Tahmini: sunucu eta alanını taşımazsa yerelde saklanır
  const etaLocal = new Map();
  // Eski oturumlardan kalan saatler aynı uçak kimliğine yeniden yapışıyordu; başlangıçta temizle
  try { localStorage.removeItem('baturatc_eta'); } catch (_) { /* yoksay */ }
  function saveEtaLocal() {
    try { localStorage.setItem('baturatc_eta', JSON.stringify(Object.fromEntries(etaLocal))); } catch (_) { /* yoksay */ }
  }
  const selDepRwy = document.getElementById('selDepRwy');
  const depRwyFieldWrap = document.getElementById('depRwyFieldWrap');
  const selLivery = document.getElementById('selLivery');
  const liveryFieldWrap = document.getElementById('liveryFieldWrap');
  const spLivery = document.getElementById('spLivery');
  const btnLineupCmd = document.querySelector('.cmd-btn[data-cmd="LINEUP"]');
  const btnFastTaxiCmd = document.querySelector('.cmd-btn[data-cmd="FASTTAXI"]');
  const taxiSplitBox = document.getElementById('taxiSplit');
  const btnPushbackCmd = document.querySelector('.cmd-btn[data-cmd="PUSHBACK"]');
  const heliControlsBox = document.getElementById('heliControlsBox');
  const lblHeliAltMeters = document.getElementById('lblHeliAltMeters');

  const routeStatusBox = document.getElementById('routeStatusBox');
  const routeModeLabel = document.getElementById('routeModeLabel');
  const draftMiniActions = document.getElementById('draftMiniActions');
  const routeWaypointsChain = document.getElementById('routeWaypointsChain');

  const spAcType = document.getElementById('spAcType');
  const spSelect = document.getElementById('spWaypointSelect');
  const spDepRwy = document.getElementById('spDepRwy');
  let seenCrashEventId = 0;

  // Populate Aircraft Type selectors in BOTH Selected Panel and Spawn Drawer!
  (function populateAircraftTypeDropdowns() {
    const html = AIRPORT.AIRCRAFT_TYPES
      .map((t) => `<option value="${t.code}">${t.code} — ${t.name}</option>`)
      .join('');
    selAcType.innerHTML = AIRPORT.AIRCRAFT_TYPES
      .map((t) => `<option value="${t.code}" title="${t.name}">${t.code}</option>`)
      .join('');
    spAcType.innerHTML = html;
    spAcType.value = 'B738';

    const livHtml = (AIRPORT.AIRLINE_LIVERIES || [])
      .map((l) => `<option value="${l.code}">${l.name}</option>`)
      .join('');
    if (selLivery) { selLivery.innerHTML = livHtml; selLivery.value = 'AUTO'; }
    if (spLivery) { spLivery.innerHTML = livHtml; spLivery.value = 'AUTO'; }
  })();

  const urlParams = new URLSearchParams(location.search);
  const currentRoom = urlParams.get('room');
  if (currentRoom) {
    document.getElementById('linkOpenTower').href = `./tower.html?room=${encodeURIComponent(currentRoom)}`;
    const stripLink = document.getElementById('linkOpenStrips');
    if (stripLink) stripLink.href = `./strips.html?room=${encodeURIComponent(currentRoom)}`;
    btnCopyRoomInvite.classList.remove('hidden');
    roomCodeText.textContent = currentRoom.toUpperCase();
    btnCopyRoomInvite.addEventListener('click', () => {
      const baseUrl = new URL('./index.html', location.href);
      baseUrl.searchParams.set('join', currentRoom.toUpperCase());
      navigator.clipboard.writeText(baseUrl.toString()).then(() => {
        showToast(`Davet linki kopyalandı! (Oda: ${currentRoom.toUpperCase()})`);
      }).catch(() => {
        prompt('Arkadaşına bu davet linkini gönder:', baseUrl.toString());
      });
    });
  }

  // Olay saatleri (uçak başına, yalnızca okunur)
  const acEventTimes = new Map(); // id -> { air, ground, ooc, pas }
  const rwyEntry = new Map(); // id -> pist üstüne girdiği an (null: pist üstünde değil)
  const acEvents = document.getElementById('acEvents');
  function nowHm() {
    const z = serverState && serverState.zTime;
    return z && z.hhmm ? String(z.hhmm).replace(':', '.') : '';
  }
  function setEventTime(id, key, time) {
    const t = acEventTimes.get(id) || {};
    t[key] = time;
    acEventTimes.set(id, t);
  }
  // PASS: PAS talimatlı uçağın pist eşiğine ilk vardığı saat
  function trackPass(a) {
    const over = a.z > 2.5 && Math.abs(a.x) <= 1875 && (Math.abs(a.y) <= 30 || Math.abs(a.y + 210) <= 30)
      && Math.abs(Math.sin(a.headingRad)) < 0.35;
    if (!over) { rwyEntry.delete(a.id); return; }
    if (!rwyEntry.has(a.id)) rwyEntry.set(a.id, nowHm());
    if (a.cmdTag === 'GOAROUND') setEventTime(a.id, 'pas', rwyEntry.get(a.id));
  }

  // APP / FIC aç-kapa düğmeleri (uçak başına)
  const atcToggles = new Map(); // id -> Set('APP', 'FIC')
  const atcToggleCol = document.getElementById('atcToggleCol');
  atcToggleCol.querySelectorAll('.atc-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selectedAircraftId) return;
      const set = atcToggles.get(selectedAircraftId) || new Set();
      if (!set.delete(btn.dataset.atc)) set.add(btn.dataset.atc);
      atcToggles.set(selectedAircraftId, set);
      syncSelectedAircraftPanel(true);
    });
  });

  // ============================================================================
  // UNIFIED NETWORK CONNECTION
  // ============================================================================
  const net = window.ATC_NET.createATCNetwork('radar', {
    onStatus(st) {
      wsStatusDot.classList.toggle('connected', !!st.connected);
      netModeBadge.textContent = st.label || 'AKTİF';
    },
    onMessage(msg) {
      if (msg.type === 'STATE_UPDATE') {
        peerSelections = msg.selections || {};
        onStateUpdate(msg);
      } else if (msg.type === 'DEMOTE') {
        if (VIEW_ONLY) return;
        try { sessionStorage.removeItem('baturatc_auth'); } catch (_) { /* yoksay */ }
        const q = new URLSearchParams(location.search);
        q.set('view', '1');
        q.delete('host');
        location.replace(`${location.pathname}?${q}`);
      } else if (msg.type === 'COMMAND_ERROR') {
        showToast(msg.message, true);
      } else if (msg.type === 'COMMAND_APPLIED') {
        draftRoute = [];
        syncSelectedAircraftPanel(true);
        if (msg.command === 'UNDO') {
          const csU = msg.callsign || '';
          showHudInfo(msg.undoKind === 'KILL'
            ? `${csU} geri getirildi`
            : `${csU}: ${msg.undoneCommand || 'son'} komutu geri alındı`);
        }
      } else if (msg.type === 'REPLAY_NOTICE') {
        showToast(msg.message);
      } else if (msg.type === 'AIRCRAFT_SPAWNED') {
        selectedAircraftId = msg.aircraftId;
        draftRoute = [];
        refreshSpawnAutoFields(); // Roll fresh unique callsign & 1xxx squawk for next spawn!
        setTimeout(() => syncSelectedAircraftPanel(false), 60);
        showToast('Yeni unsur sahaya eklendi ve seçildi.');
      }
    }
  });

  var autoStopWanted = true;
  try { autoStopWanted = localStorage.getItem('baturatc_autoStop') !== '0'; } catch (_) { /* yoksay */ }
  var autoStopSynced = false;
  var chkAutoTaxiStop = document.getElementById('chkAutoTaxiStop');

  // İzleme modu (?view=1): odaya hiçbir komut gönderilmez
  const VIEW_ONLY = new URLSearchParams(location.search).get('view') === '1';
  // İzleyici kuleye de izleyici olarak geçer (kurucu bu bağlantıdan gelen komutları reddeder)
  if (VIEW_ONLY) {
    const lk = document.getElementById('linkOpenTower');
    if (lk) {
      const u = new URL(lk.href, location.href);
      u.searchParams.set('view', '1');
      lk.href = u.toString();
    }
  }
  function sendNet(obj) {
    if (VIEW_ONLY) { showHudInfo('İzleme modu: müdahale kapalı'); return; }
    trackFollowMe(obj);
    if (obj && obj.type === 'ASSIGN_COMMAND' && obj.command !== 'HOLD' && obj.command !== 'TELEPORT') lastCmd.set(obj.id, obj.command);
    net.send(obj);
  }

  // Ortak imleci: seçtiğim uçağı odadakilere bildir (izleyici yalnızca görür)
  const MY_CID = Math.random().toString(36).slice(2, 10);
  const MY_LABEL = new URLSearchParams(location.search).get('host') === '1' ? 'KURUCU' : 'ORTAK';
  let peerSelections = {}; // cid -> { id, label }
  let sentSel = null;
  let sentSelAt = 0;
  if (!VIEW_ONLY) {
    setInterval(() => {
      const now = Date.now();
      if (selectedAircraftId === sentSel && now - sentSelAt < 1000) return;
      sentSel = selectedAircraftId;
      sentSelAt = now;
      net.send({ type: 'SET_SELECTION', cid: MY_CID, id: sentSel, label: MY_LABEL });
    }, 200);
  }

  function drawPeerSelections(ac, p) {
    let n = 0;
    for (const cid in peerSelections) {
      const s = peerSelections[cid];
      if (cid === MY_CID || s.id !== ac.id) continue;
      const color = s.label === 'KURUCU' ? '#c084fc' : '#f59e0b';
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 15 + n * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(s.label, p.sx, p.sy + 27 + n * 14);
      ctx.restore();
      n++;
    }
  }

  // Bağlı kişi listesi: VARSAYILAN'ın yanındaki KİŞİLER düğmesi; yönetim yalnızca kurucuda
  let peopleSig = '';
  let waitingCount = 0;
  const btnPeople = document.createElement('button');
  btnPeople.id = 'btnPeople';
  btnPeople.type = 'button';
  btnPeople.className = 'drawer-toggle-btn';
  btnPeople.textContent = 'KİŞİLER';
  document.getElementById('btnQuickDefault').after(btnPeople);
  const btnReload = document.createElement('button');
  btnReload.id = 'btnReload';
  btnReload.type = 'button';
  btnReload.className = 'drawer-toggle-btn';
  btnReload.textContent = '⟳';
  btnReload.title = 'Sayfayı yenile';
  btnReload.addEventListener('click', () => location.reload());
  btnPeople.after(btnReload);
  const peoplePanel = document.createElement('div');
  peoplePanel.className = 'hud-chip hidden';
  peoplePanel.style.cssText = 'position:fixed;z-index:1200;min-width:220px;max-height:50vh;overflow:auto';
  document.body.appendChild(peoplePanel);
  btnPeople.addEventListener('click', () => {
    const r = btnPeople.getBoundingClientRect();
    peoplePanel.style.top = `${r.bottom + 6}px`;
    peoplePanel.style.left = `${Math.max(6, Math.min(r.left, window.innerWidth - 260))}px`;
    peoplePanel.classList.toggle('hidden');
    // Çubuk alttaysa liste düğmenin üstüne açılır
    if (r.top > window.innerHeight / 2) peoplePanel.style.top = `${Math.max(6, r.top - peoplePanel.offsetHeight - 6)}px`;
  });

  function renderPeople(msg) {
    const list = msg.connectedClients.list || [];
    const canManage = !!msg.iAmHost && !VIEW_ONLY;
    const sig = JSON.stringify([list, canManage, list.map((p) => window.baturNick && window.baturNick(p.name))]);
    if (sig === peopleSig) return;
    peopleSig = sig;
    const waiting = list.filter((p) => p.kind === 'bekliyor').length;
    btnPeople.textContent = waiting && canManage ? `KİŞİLER (${waiting} bekliyor)` : 'KİŞİLER';
    if (canManage && waiting > waitingCount) showToast('Ortak olma isteği var: KİŞİLER');
    waitingCount = waiting;
    peoplePanel.textContent = '';
    list.forEach((p) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin:3px 0';
      const label = document.createElement('span');
      label.textContent = `${p.name} (${p.banned ? 'yasaklı' : p.kind})`;
      const nick = window.baturNick && window.baturNick(p.name);
      if (nick) {
        const n = document.createElement('b');
        n.style.color = '#ff3b30';
        n.textContent = ` (${nick})`;
        label.appendChild(n);
      }
      row.appendChild(label);
      const actions = p.kind === 'bekliyor' ? [['Kabul et', 'ACCEPT'], ['Reddet', 'REJECT']]
        : p.kind === 'ortak' ? [['İzleyiciye düşür', 'KICK']]
        : p.banned ? [['Banı kaldır', 'UNBAN']] : [];
      if (canManage) {
        actions.forEach(([text, type]) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = text;
          b.addEventListener('click', () => net.send({ type, tab: p.tab }));
          row.appendChild(b);
        });
      }
      peoplePanel.appendChild(row);
    });
    if (!list.length) peoplePanel.textContent = 'Kimse bağlı değil';
  }

  // İzleyici: yalnızca uçak seçilip bilgisi görülür
  if (VIEW_ONLY) document.body.classList.add('view-only');


  let errorLineTimer = null;
  // Sol üstte kutusuz/markersız bilgi yazısı (en fazla 4 sn)
  let infoLineTimer = null;
  function showHudInfo(text) {
    const line = document.getElementById('hudInfoLine');
    if (!line) return;
    line.textContent = text;
    line.classList.remove('hidden');
    clearTimeout(infoLineTimer);
    infoLineTimer = setTimeout(() => line.classList.add('hidden'), 4000);
  }

  function showToast(text, isError = false, isCrash = false) {
    if (isError && !isCrash) {
      // Hata: kutu yok, sol üstte "Bağlı" satırının altında kırmızı yazı
      const line = document.getElementById('hudErrorLine');
      if (line) {
        line.textContent = text;
        line.classList.remove('hidden');
        clearTimeout(errorLineTimer);
        errorLineTimer = setTimeout(() => line.classList.add('hidden'), 4000);
        return;
      }
    }
    if (isCrash) {
      // Kaza: kutusuz, sol üstte yanıp sönen kırmızı yazı
      const box = document.getElementById('hudCrashLines');
      if (box) {
        const line = document.createElement('div');
        line.className = 'hud-crash-line';
        line.textContent = text;
        setTimeout(applyAlertUi, 0);
        box.appendChild(line);
        setTimeout(() => line.remove(), 6500);
        return;
      }
    }
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast-msg${isCrash ? ' crash' : isError ? ' error' : ''}`;
    el.textContent = text;
    container.appendChild(el);
    setTimeout(() => el.remove(), isCrash ? 6500 : 3200);
  }

  // ============================================================================
  // STATE SYNC & UI UPDATES
  // ============================================================================
  const atisLast = {};
  let draggingSpeedSlider = false;
  let initialSpawnFilled = false;

  // ============================================================================
  // OTOMATİK PLAN: kalkış irtifası (6500-9500 FT) + tahmini varış / geliş tahmini
  // Saat: sağ alttaki "Correct time" kutusu (serverState.zTime)
  // ============================================================================
  const levelPlanned = new Set();
  const DEP_LEVELS_FT = [6500, 7000, 7500, 8000, 8500, 9000, 9500];
  const etaPlanned = new Set();

  function clockToMin(hhmmss) {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmmss || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function minToClock(min) {
    const t = ((Math.round(min) % 1440) + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  }
  function levelToFt(txt) {
    const t = String(txt || '').toUpperCase();
    let m = /FL\s*(\d{2,3})/.exec(t);
    if (m) return Number(m[1]) * 100;
    m = /(\d{3,5})/.exec(t);
    return m ? Number(m[1]) : null;
  }
  function usedEtaSet() {
    const used = new Set();
    renderAcMap.forEach((a) => {
      const v = (a.eta !== undefined && a.eta !== null && a.eta !== '') ? a.eta : etaLocal.get(a.id);
      if (v) used.add(String(v));
    });
    return used;
  }
  // Kalkış (gidiş): correct time'dan en erken +60, en geç +90 dk sonra (ikisi dahil), saatin 5'er dakikalık değerleri (01:30, 01:35 ... 02:00)
  function pickDepEta(nowMin, used) {
    const lo = nowMin + 60;
    const hi = nowMin + 90;
    const slots = [];
    for (let t = Math.ceil(lo / 5) * 5; t <= hi; t += 5) slots.push(t);
    const free = slots.filter((t) => !used.has(minToClock(t)));
    // Aralık dışına asla çıkma; hepsi doluysa aralıktan bir değeri tekrar kullan
    const pool = free.length ? free : slots;
    return minToClock(pool[Math.floor(Math.random() * pool.length)]);
  }
  // İniş (geliş): correct time'dan en erken +10, en geç +35 dk sonra (ikisi dahil), dakika dakika
  function pickArrEta(nowMin, used) {
    const lo = nowMin + 10;
    const hi = nowMin + 35;
    const slots = [];
    for (let t = lo; t <= hi; t++) slots.push(t);
    const free = slots.filter((t) => !used.has(minToClock(t)));
    const pool = free.length ? free : slots;
    return minToClock(pool[Math.floor(Math.random() * pool.length)]);
  }
  // Tahmin saatine göre sıralama anahtarı (correct time'a göre en yakın önce; saati olmayanlar sonda)
  function etaSortKey(ac) {
    const v = (ac.eta !== undefined && ac.eta !== null && ac.eta !== '') ? ac.eta : etaLocal.get(ac.id);
    const m = clockToMin(v);
    if (m === null) return Infinity;
    const now = clockToMin(serverState && serverState.zTime && serverState.zTime.hhmmss);
    if (now === null) return m;
    return ((m - now + 720) % 1440 + 1440) % 1440 - 720;
  }
  function cmpEta(a, b) {
    const ka = etaSortKey(a);
    const kb = etaSortKey(b);
    if (ka === kb) return 0;
    return ka < kb ? -1 : 1;
  }
  function sendAutoPlan(ac, patch) {
    sendNet({
      type: 'UPDATE_AIRCRAFT_INFO',
      id: ac.id,
      info: {
        callsign: ac.callsign,
        aircraftType: ac.aircraftType,
        rules: ac.rules,
        departureRunway: ac.departureRunway || '03R',
        livery: ac.livery || 'AUTO',
        gate: ac.gate || '',
        origin: ac.origin || 'LTAC',
        dest: ac.dest || 'LTAC',
        airway: ac.airway || '',
        squawk: ac.squawk || '',
        assignedLevel: ac.assignedLevel || '',
        star: ac.star || '',
        eta: (ac.eta !== undefined && ac.eta !== null) ? ac.eta : (etaLocal.get(ac.id) || ''),
        ...patch
      }
    });
  }
  function autoPlanNewAircraft() {
    const nowMin = clockToMin(serverState && serverState.zTime && serverState.zTime.hhmmss);
    let used = null;
    let etaChanged = false;
    renderAcMap.forEach((ac) => {
      if (SIM.isGroundVehicleUnit(ac.unitType) || ac.crashed) return;
      const dir = acFlightDir(ac);
      if (!dir) return;
      const patch = {};

      if (!levelPlanned.has(ac.id)) {
        levelPlanned.add(ac.id);
        if (dir === 'DEP') {
          // Yalnızca 6500-9500 FT (500'er artışlı 7 seviye); aynı anda yerdeki uçaklara farklı dağıt
          const usedLv = new Set();
          renderAcMap.forEach((o) => {
            if (o.id !== ac.id && levelPlanned.has(o.id) && acFlightDir(o) === 'DEP') usedLv.add(levelToFt(o.assignedLevel));
          });
          const base = ac.rules === 'VFR' ? [6500, 7500, 8500, 9500] : DEP_LEVELS_FT;
          const freeLv = base.filter((v) => !usedLv.has(v));
          const pool = freeLv.length ? freeLv : base;
          const n = pool[Math.floor(Math.random() * pool.length)];
          patch.assignedLevel = `${n} FT`;
          ac.assignedLevel = patch.assignedLevel;
        }
      }

      if (!etaPlanned.has(ac.id) && nowMin !== null) {
        etaPlanned.add(ac.id);
        const has = (ac.eta !== undefined && ac.eta !== null && ac.eta !== '') || etaLocal.get(ac.id);
        if (!has) {
          if (!used) used = usedEtaSet();
          const eta = dir === 'ARR' ? pickArrEta(nowMin, used) : pickDepEta(nowMin, used);
          used.add(eta);
          etaLocal.set(ac.id, eta);
          etaChanged = true;
          patch.eta = eta;
        }
      }

      if (Object.keys(patch).length) sendAutoPlan(ac, patch);
    });
    if (etaChanged) saveEtaLocal();
  }

  function onStateUpdate(msg) {
    serverState = msg;
    // Taksi rotası dolu ara yoldan çıkmasın diye yerdeki trafiği bildir
    stepFollowMeReturn(msg.aircraft);
    if (window.TAXI_ROUTE) window.TAXI_ROUTE.setTraffic(msg.aircraft.filter((a) => a.z < 3).map((a) => [a.x, a.y]));

    const activeIds = new Set();
    for (const ac of msg.aircraft) {
      activeIds.add(ac.id);
      trackPass(ac);
      const existing = renderAcMap.get(ac.id);
      if (!existing) {
        renderAcMap.set(ac.id, { ...ac, rx: ac.x, ry: ac.y, rHeading: ac.headingRad });
      } else {
        const jumpDist = Math.hypot(ac.x - existing.rx, ac.y - existing.ry);
        Object.assign(existing, ac);
        if (jumpDist > 160) {
          existing.rx = ac.x;
          existing.ry = ac.y;
          existing.rHeading = ac.headingRad;
        }
      }
    }
    for (const oldId of renderAcMap.keys()) {
      if (!activeIds.has(oldId)) {
        renderAcMap.delete(oldId);
        levelPlanned.delete(oldId);
        acEventTimes.delete(oldId);
        rwyEntry.delete(oldId);
        etaPlanned.delete(oldId);
        if (etaLocal.delete(oldId)) saveEtaLocal();
      }
    }
    autoPlanNewAircraft();

    if (!initialSpawnFilled && renderAcMap.size > 0) {
      initialSpawnFilled = true;
      refreshSpawnAutoFields();
    }

    if (selectedAircraftId && !activeIds.has(selectedAircraftId)) {
      deselectAircraft();
    }

    const a = msg.atis;
    const wx = (msg.weather && msg.weather.precip) || 'NONE';
    const wdLive = Math.round(a.liveWindDir || a.windDir || 360);
    const wdStr = a.windVariable ? `VRB(${String(wdLive).padStart(3, '0')}°)` : `${String(wdLive).padStart(3, '0')}°`;
    const gustTxt = a.windGustOn ? `G${String(a.windGustSpeed || (a.windSpeed + 10)).padStart(2, '0')}` : '';
    document.getElementById('miniWind').textContent = `${wdStr}/${String(Math.round(a.liveWindSpeed ?? a.windSpeed)).padStart(2, '0')}${gustTxt}KT`;
    document.getElementById('miniWx').textContent = wx === 'RAIN' ? '🌧YAĞMUR' : wx === 'SNOW' ? '❄KAR' : '☀AÇIK';
    document.getElementById('miniVis').textContent = `${a.visibility}m`;
    document.getElementById('miniQnh').textContent = `${a.qnh}mb`;
    document.getElementById('miniZulu').textContent = `${msg.zTime.hhmm}Z`;
    document.getElementById('atisZuluLocked').value = `${msg.zTime.hhmmss} Z (${msg.zTime.compact})`;

    document.querySelectorAll('.wx-btn[data-wx]').forEach((b) => {
      b.classList.toggle('active', b.dataset.wx === wx);
    });
    const isWet = !!(msg.weather && msg.weather.wetGround);
    const reflOn = msg.weather && typeof msg.weather.reflectionsOn === 'boolean' ? msg.weather.reflectionsOn : true;
    const btnWet = document.getElementById('btnToggleWetGround');
    const btnRefl = document.getElementById('btnToggleReflections');
    if (btnWet) {
      btnWet.classList.toggle('active', isWet);
      btnWet.textContent = isWet ? '💧 Yer Islak: AÇIK' : '☀ Yer Islak: Kapalı';
    }
    if (btnRefl) {
      btnRefl.classList.toggle('active', reflOn);
      btnRefl.textContent = reflOn ? '✨ Yansıma: AÇIK' : '🚫 Yansıma: Kapalı';
    }

    renderPeople(msg);
    const cc = msg.connectedClients;
    connClientsBadge.textContent = `Bağlı — Ortak: ${cc.partner || 0} | İzleyici: ${cc.viewer || 0} | Kule: ${cc.tower}`;

    const pauseBtn = document.getElementById('btnPause');
    // İkon yalnızca durum değişince yazılır; her karede yazmak fare tıklamasını yutuyordu
    if (pauseBtn.dataset.paused !== String(!!msg.simPaused)) {
      pauseBtn.dataset.paused = String(!!msg.simPaused);
      pauseBtn.innerHTML = msg.simPaused ? '<svg class="ico" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M3 1.8v8.4L10 6z"/></svg>' : '<svg class="ico" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><rect x="2" y="1.5" width="2.8" height="9" rx=".6"/><rect x="7.2" y="1.5" width="2.8" height="9" rx=".6"/></svg>';
    }
    pauseBtn.classList.toggle('active', msg.simPaused);
    document.querySelectorAll('.spd-btn[data-speed]').forEach((b) => {
      b.classList.toggle('active', !msg.simPaused && Number(b.dataset.speed) === msg.simSpeed);
    });
    const spdInp = document.getElementById('inpSimSpeed');
    if (!spdInp.matches(':active')) spdInp.value = String(Math.max(2, msg.simSpeed));
    document.getElementById('lblSimSpeed').textContent = `${msg.simSpeed}x`;
    if (typeof msg.autoTaxiYield === 'boolean') {
      if (!autoStopSynced) {
        autoStopSynced = true;
        if (msg.autoTaxiYield !== autoStopWanted) sendNet({ type: 'SIM_CONTROL', autoTaxiYield: autoStopWanted });
      } else if (chkAutoTaxiStop) {
        chkAutoTaxiStop.checked = msg.autoTaxiYield;
      }
    }

    // Kutu yalnızca simülasyondaki değer değiştiğinde ve o an kullanılmıyorken güncellenir
    Object.entries({
      atisWindDir: a.windDir,
      atisWindSpeed: a.windSpeed,
      atisInfoCode: a.infoCode || 'A',
      atisWindVariable: !!a.windVariable,
      atisWindVarSpan: a.windVarSpan || 15,
      atisWindGustOn: !!a.windGustOn,
      atisWindGustSpeed: a.windGustSpeed || (a.windSpeed + 10),
      atisTemp: a.temp,
      atisDew: a.dewPoint,
      atisQnh: a.qnh,
      atisVis: a.visibility
    }).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el === document.activeElement || atisLast[id] === val) return;
      atisLast[id] = val;
      if (el.type === 'checkbox') el.checked = val;
      else el.value = val;
    });

    if (msg.lastCrashEvent && msg.lastCrashEvent.id > seenCrashEventId) {
      seenCrashEventId = msg.lastCrashEvent.id;
      const cs = msg.lastCrashEvent.callsigns || [];
      const why = msg.lastCrashEvent.reason ? ` (${msg.lastCrashEvent.reason})` : '';
      showToast(`💥 KAZA-KIRIM${why}! ${cs[0] || '?'} ↔ ${cs[1] || '?'} çarpıştı ve yanıyor!`, false, true);
    }

    if (Array.isArray(msg.alerts)) {
      if (seenAlertId === null) {
        // İlk durum paketi: eski uyarıları gösterme
        seenAlertId = msg.alerts.length ? msg.alerts[msg.alerts.length - 1].id : 0;
      }
      msg.alerts.forEach((al) => {
        if (al.id > seenAlertId) {
          seenAlertId = al.id;
          showRadarAlert(al.text, al.kind, al.callsign);
          if (al.kind === 'air' || al.kind === 'ground' || al.kind === 'ooc') {
            const hit = msg.aircraft.find((a) => a.callsign === al.callsign);
            if (hit) setEventTime(hit.id, al.kind, nowHm());
          }
        }
      });
    }

    syncReplayUi(msg.replay);
    syncTowerPermissionButtons(msg.towerPermissions);

    if (selectedAircraftId) {
      syncSelectedAircraftPanel(true);
    }
    renderStripBay();
  }

  const btnPermPovHeight = document.getElementById('btnPermPovHeight');
  const btnPermBirdsEye = document.getElementById('btnPermBirdsEye');

  // Sol üst uyarı yığını: KONTROL DIŞI (kırmızı), ORBIT, AIRBORNE, ON THE GROUND, PAS, TOUCH AND GO
  let seenAlertId = null;
  const tagAlertEls = new Map();
  const alertRings = new Map(); // çağrı adı -> { kind, until } (uyarı halkası)
  const ALERT_STYLES = {
    ooc: { bg: 'rgba(127,29,29,.92)', fg: '#fecaca', bd: '#ef4444', blink: true, ms: 8000 },
    orbit: { bg: 'transparent', fg: '#f5ecd2', bd: 'transparent', ms: 8000 },
    air: { bg: 'rgba(7,89,133,.92)', fg: '#bae6fd', bd: '#38bdf8', ms: 6000 },
    ground: { bg: '#16a34a', fg: '#ffffff', bd: '#4ade80', ms: 6000 },
    nm5: { bg: 'transparent', fg: '#38bdf8', bd: 'transparent', ms: 8000 },
    pas: { bg: '#b91c1c', fg: '#ffffff', bd: '#f87171', ms: 6000 },
    tag_start: { bg: '#1d4ed8', fg: '#ffffff', bd: '#60a5fa', ms: 6000 }
  };
  const TICKS_SVG = '<svg width="26" height="14" viewBox="0 0 26 14" style="margin-left:6px;vertical-align:-2px" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 7.5l4 4 7-9"/><path d="M12.5 7.5l4 4 7-9"/></svg>';
  // Kısayol düğmesinin (PAS = GOAROUND, TAG = TOUCHGO) gerçek renklerini okur; bulunamazsa yedek renk kullanılır
  function shortcutColors(cmd, fb) {
    try {
      const btn = document.querySelector('.cmd-btn[data-cmd="' + cmd + '"]');
      if (!btn) return fb;
      const cs = getComputedStyle(btn);
      const solid = (c) => c && c !== 'transparent' && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)/.test(c);
      return {
        bg: solid(cs.backgroundColor) ? cs.backgroundColor : fb.bg,
        fg: solid(cs.color) ? cs.color : fb.fg,
        bd: solid(cs.borderTopColor) ? cs.borderTopColor : fb.bd
      };
    } catch (_) { return fb; }
  }
  // Uyarı yığını: pist ihlali bandıyla aynı yerde (radar üst orta); ihlal bandı varsa onun altına iner
  function positionAlertStack(extraTop) {
    const box = document.getElementById('radarAlertStack');
    if (!box) return;
    const cr = canvas.getBoundingClientRect();
    box.style.top = Math.round(cr.top + 10 + (extraTop || 0)) + 'px';
    box.style.left = Math.round(cr.left + cr.width / 2) + 'px';
  }
  // Her uyarı türünün kendi ayarı: boyut, konum, kutucuk, yazı rengi
  // Uyarının ekranda (ve uçak halkasının) kalma süresi: ayarlardaki 'Süre' yoksa varsayılan
  function alertMs(kind) {
    const key = kind === 'tag_done' ? 'tag_start' : kind;
    const sec = Number(alCfg(key).sec);
    return sec > 0 ? sec * 1000 : (ALERT_STYLES[key] || ALERT_STYLES.orbit).ms;
  }
  function alCfg(kind) {
    return Object.assign({ size: 100, x: 0, y: 0, box: !['orbit', 'nm5', 'crash'].includes(kind), color: '' }, (ui.al || {})[kind]);
  }
  // Yazıyı radar ekranının sınırları içinde tutar
  function clampToScreen(el) {
    const a = el.getBoundingClientRect();
    if (!a.width) return;
    const w = canvas.getBoundingClientRect();
    const dx = a.left < w.left ? w.left - a.left : a.right > w.right ? Math.max(w.right - a.right, w.left - a.left) : 0;
    const dy = a.top < w.top ? w.top - a.top : a.bottom > w.bottom ? Math.max(w.bottom - a.bottom, w.top - a.top) : 0;
    if (!dx && !dy) return;
    const [x, y] = (el.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
    el.style.translate = `${x + dx}px ${(y || 0) + dy}px`;
  }
  function styleAlert(el, kind) {
    const c = alCfg(kind);
    el.style.fontSize = (16 * c.size / 100) + 'px';
    el.style.translate = `${c.x}px ${c.y}px`;
    if (c.color) el.style.color = c.color;
    if (c.blink !== undefined) el.style.animation = c.blink ? 'radarAlertFade 1.6s ease-in-out infinite' : 'none';
    if (!c.box) {
      el.style.background = 'transparent';
      el.style.borderColor = 'transparent';
    } else if (c.boxColor) {
      el.style.background = c.boxColor;
      el.style.borderColor = c.boxColor;
    } else if ((ALERT_STYLES[kind] || {}).bg === 'transparent') {
      el.style.background = 'rgba(15,23,42,.94)';
      el.style.borderColor = '#38bdf8';
    }
  }
  // Kaza / hata yazıları (sonradan eklenen satırları da kapsar)
  function applyAlertUi() {
    const c = alCfg('crash');
    ['hudCrashLines', 'hudErrorLine'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.style.transformOrigin = '0 0';
      el.style.scale = String(c.size / 100);
      el.style.translate = `${c.x}px ${c.y}px`;
    });
    let st = document.getElementById('uiCrashStyle');
    if (!st) {
      st = document.createElement('style');
      st.id = 'uiCrashStyle';
      document.head.appendChild(st);
    }
    const anim = c.blink === undefined ? '' : c.blink ? 'animation:uiFade 1.6s ease-in-out infinite!important;' : 'animation:none!important;';
    const css = anim + (c.color ? `color:${c.color}!important;` : '') + (c.box ? `background:${c.boxColor || 'rgba(15,23,42,.94)'}!important;border:1px solid ${c.boxColor || 'currentColor'}!important;padding:2px 6px!important;` : '');
    st.textContent = css ? `@keyframes uiFade{50%{opacity:.2}} #hudCrashLines>*,#hudErrorLine{${css}}` : '';
    ['hudCrashLines', 'hudErrorLine'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) clampToScreen(el);
    });
  }
  function ensureAlertStack() {
    let box = document.getElementById('radarAlertStack');
    if (!box) {
      box = document.createElement('div');
      box.id = 'radarAlertStack';
      box.style.cssText = 'position:fixed;top:68px;left:50%;transform:translateX(-50%);z-index:9000;display:flex;flex-direction:column;gap:4px;align-items:center;pointer-events:none;';
      const st = document.createElement('style');
      st.textContent = '@keyframes radarAlertBlink{50%{opacity:.45}} @keyframes radarAlertFade{0%,100%{opacity:1}50%{opacity:.2}}';
      document.head.appendChild(st);
      document.body.appendChild(box);
      positionAlertStack(0);
      applyAlertUi();
    }
    return box;
  }
  function showRadarAlert(text, kind, callsign) {
    const box = ensureAlertStack();
    if (callsign) {
      alertRings.set(callsign, { kind, until: performance.now() + alertMs(kind) });
    }
    if (kind === 'tag_done') {
      const prev = tagAlertEls.get(callsign);
      tagAlertEls.delete(callsign);
      if (prev && prev.isConnected) {
        const gc = shortcutColors('TOUCHGO', { bg: 'rgba(5,46,22,.94)', fg: '#4ade80', bd: '#22c55e' });
        prev.style.color = gc.fg;
        prev.style.borderColor = gc.bd;
        prev.style.background = gc.bg;
        prev.style.animation = 'none';
        prev.insertAdjacentHTML('beforeend', TICKS_SVG);
        styleAlert(prev, 'tag_start');
        setTimeout(() => prev.remove(), alertMs('tag_done'));
        return;
      }
    }
    const sty = Object.assign({}, ALERT_STYLES[kind === 'tag_done' ? 'tag_start' : kind] || ALERT_STYLES.orbit);
    if (kind === 'pas') Object.assign(sty, shortcutColors('GOAROUND', sty));
    const el = document.createElement('div');
    const icon = kind === 'ooc' ? '⚠ ' : kind === 'orbit' ? '↻ ' : '';
    el.textContent = icon + text;
    el.style.cssText = `font:bold 16px Consolas,monospace;padding:4px 10px;border-radius:3px;line-height:1.2;letter-spacing:.5px;background:${sty.bg};color:${sty.fg};border:1px solid ${sty.bd};animation:${kind === 'nm5' ? 'none' : kind === 'orbit' ? 'radarAlertFade 1.6s ease-in-out infinite' : 'radarAlertBlink .9s infinite'};`;
    if (kind === 'tag_done') {
      const gc = shortcutColors('TOUCHGO', { bg: 'rgba(5,46,22,.94)', fg: '#4ade80', bd: '#22c55e' });
      el.style.color = gc.fg;
      el.style.borderColor = gc.bd;
      el.style.background = gc.bg;
      el.insertAdjacentHTML('beforeend', TICKS_SVG);
    }
    styleAlert(el, kind === 'tag_done' ? 'tag_start' : kind);
    box.insertBefore(el, box.firstChild);
    clampToScreen(el);
    if (kind === 'tag_start') {
      const old = tagAlertEls.get(callsign);
      if (old) old.remove();
      tagAlertEls.set(callsign, el);
    }
    setTimeout(() => el.remove(), alertMs(kind));
    while (box.children.length > 8) box.lastChild.remove();
  }

  function syncTowerPermissionButtons(perms) {
    const p = perms || { allowPovHeight: false, allowBirdsEye: false };
    if (btnPermPovHeight) {
      btnPermPovHeight.classList.toggle('allowed', !!p.allowPovHeight);
      btnPermPovHeight.textContent = 'POV Yük.';
    }
    if (btnPermBirdsEye) {
      btnPermBirdsEye.classList.toggle('allowed', !!p.allowBirdsEye);
      btnPermBirdsEye.textContent = 'Kuşbakışı';
    }
  }

  if (btnPermPovHeight) {
    btnPermPovHeight.addEventListener('click', () => {
      const cur = !!(serverState.towerPermissions && serverState.towerPermissions.allowPovHeight);
      const next = !cur;
      sendNet({ type: 'SET_TOWER_PERMISSIONS', allowPovHeight: next });
      showToast(next
        ? '🔓 Kule POV & Kuşbakışı yükseklik ayar çubuğu AKTİF edildi.'
        : '🔒 Kule POV & Kuşbakışı yükseklik ayar çubuğu KİLİTLENDİ.');
    });
  }

  if (btnPermBirdsEye) {
    btnPermBirdsEye.addEventListener('click', () => {
      const cur = !!(serverState.towerPermissions && serverState.towerPermissions.allowBirdsEye);
      const next = !cur;
      sendNet({ type: 'SET_TOWER_PERMISSIONS', allowBirdsEye: next });
      showToast(next
        ? '🔓 Kule ekranında Kuşbakışı görüşü AKTİF edildi.'
        : '🔒 Kule ekranında Kuşbakışı görüşü KİLİTLENDİ.');
    });
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  const replayBar = document.getElementById('replayBar');
  const btnToggleReplay = document.getElementById('btnToggleReplay');
  const inpReplayScrub = document.getElementById('inpReplayScrub');
  const lblReplayTime = document.getElementById('lblReplayTime');
  const btnReplayPlayPause = document.getElementById('btnReplayPlayPause');
  const btnReplayResumeHere = document.getElementById('btnReplayResumeHere');
  const btnReplayExit = document.getElementById('btnReplayExit');

  function syncReplayUi(rpl) {
    if (!rpl || !replayBar) return;
    const dur = Math.max(0.5, rpl.totalDurationSec || 0);
    const cur = Math.max(0, Math.min(dur, rpl.currentTimeSec || 0));

    replayBar.classList.toggle('replay-active', !!rpl.active);
    if (btnToggleReplay) {
      btnToggleReplay.classList.toggle('active', !replayBar.classList.contains('hidden') || !!rpl.active);
    }
    if (!scrubbingReplay && inpReplayScrub) {
      inpReplayScrub.max = String(dur.toFixed(1));
      inpReplayScrub.value = String(cur.toFixed(1));
    }
    if (lblReplayTime) {
      lblReplayTime.textContent = `${formatMMSS(cur)} / ${formatMMSS(rpl.totalDurationSec || 0)}`;
    }
    if (btnReplayPlayPause) {
      btnReplayPlayPause.textContent = rpl.active && rpl.playing ? '⏸' : '▶';
    }
    if (btnReplayResumeHere) btnReplayResumeHere.classList.toggle('hidden', !rpl.active);
    if (btnReplayExit) btnReplayExit.classList.toggle('hidden', !rpl.active);
    document.querySelectorAll('.rpl-btn[data-rspd]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.rspd) === Number(rpl.replaySpeed || 1));
    });
  }

  if (btnToggleReplay) {
    btnToggleReplay.addEventListener('click', () => {
      const hidden = replayBar.classList.toggle('hidden');
      btnToggleReplay.classList.toggle('active', !hidden);
    });
  }
  document.getElementById('btnHideReplayBar').addEventListener('click', () => {
    replayBar.classList.add('hidden');
    if (btnToggleReplay) btnToggleReplay.classList.remove('active');
  });
  document.getElementById('btnRewind10').addEventListener('click', () => {
    sendNet({ type: 'REWIND_BY', seconds: 10 });
  });
  document.getElementById('btnRewind30').addEventListener('click', () => {
    sendNet({ type: 'REWIND_BY', seconds: 30 });
  });
  document.getElementById('btnReplayStart').addEventListener('click', () => {
    sendNet({ type: 'REPLAY_CONTROL', action: 'START_REPLAY' });
  });
  btnReplayPlayPause.addEventListener('click', () => {
    sendNet({ type: 'REPLAY_CONTROL', action: 'TOGGLE_PLAY' });
  });
  btnReplayResumeHere.addEventListener('click', () => {
    sendNet({ type: 'REPLAY_CONTROL', action: 'RESUME_LIVE_HERE' });
  });
  btnReplayExit.addEventListener('click', () => {
    sendNet({ type: 'REPLAY_CONTROL', action: 'EXIT_REPLAY' });
  });
  document.querySelectorAll('.rpl-btn[data-rspd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendNet({ type: 'REPLAY_CONTROL', action: 'SET_SPEED', speed: Number(btn.dataset.rspd) });
    });
  });
  inpReplayScrub.addEventListener('pointerdown', () => (scrubbingReplay = true));
  window.addEventListener('pointerup', () => (scrubbingReplay = false));
  inpReplayScrub.addEventListener('input', () => {
    const t = Number(inpReplayScrub.value);
    lblReplayTime.textContent = `${formatMMSS(t)} / ${formatMMSS(Number(inpReplayScrub.max) || 0)}`;
    sendNet({ type: 'REPLAY_CONTROL', action: 'SEEK', timeSec: t });
  });

  // ============================================================================
  // ATC FLIGHT PROGRESS STRIP BAY (DEPARTURE / ARRIVAL / GND / LOCAL)
  // ============================================================================
  const stripBayPanel = document.getElementById('stripBayPanel');
  const stripBayBody = document.getElementById('stripBayBody');
  const stripListContainer = document.getElementById('stripListContainer');
  const stripTotalCountEl = document.getElementById('stripTotalCount');
  const btnToggleStrips = document.getElementById('btnToggleStrips');
  let activeStripFilter = 'ALL';
  let stripBayManuallyClosed = false;

  const STRIP_CAT_META = {
    DEP: { short: 'DEP', title: 'DEPARTURE' },
    ARR: { short: 'ARR', title: 'ARRIVAL' },
    GND: { short: 'GND', title: 'GND' },
    LOCAL: { short: 'LOC', title: 'LOCAL' }
  };

  if (btnToggleStrips) {
    btnToggleStrips.addEventListener('click', () => {
      const willHide = !stripBayPanel.classList.contains('hidden');
      stripBayPanel.classList.toggle('hidden', willHide);
      btnToggleStrips.classList.toggle('active', !willHide);
      stripBayManuallyClosed = willHide;
      renderStripBay();
    });
  }

  const btnCloseStripBay = document.getElementById('btnCloseStripBay');
  if (btnCloseStripBay) {
    btnCloseStripBay.addEventListener('click', () => {
      stripBayPanel.classList.add('hidden');
      if (btnToggleStrips) btnToggleStrips.classList.remove('active');
      stripBayManuallyClosed = true;
    });
  }

  const btnFoldStripBay = document.getElementById('btnFoldStripBay');
  if (btnFoldStripBay) {
    btnFoldStripBay.addEventListener('click', () => {
      const folded = stripBayBody.classList.toggle('hidden');
      document.getElementById('stripFilterTabs').classList.toggle('hidden', folded);
      btnFoldStripBay.textContent = folded ? '▸' : '▾';
    });
  }

  document.querySelectorAll('.strip-tab[data-sfilter]').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeStripFilter = tab.dataset.sfilter;
      document.querySelectorAll('.strip-tab[data-sfilter]').forEach((t) => {
        t.classList.toggle('active', t === tab);
      });
      renderStripBay();
    });
  });

  document.querySelectorAll('.strip-cat-btn[data-strip-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selectedAircraftId) return;
      const ac = renderAcMap.get(selectedAircraftId);
      if (!ac) return;
      const cat = btn.dataset.stripCat;
      const nextCat = ac.stripCategory === cat ? null : cat;
      ac.stripCategory = nextCat;
      sendNet({ type: 'SET_STRIP_CATEGORY', id: ac.id, category: nextCat });

      if (nextCat) {
        stripBayManuallyClosed = false;
        stripBayPanel.classList.remove('hidden');
        stripBayBody.classList.remove('hidden');
        document.getElementById('stripFilterTabs').classList.remove('hidden');
        if (btnToggleStrips) btnToggleStrips.classList.add('active');
        if (activeStripFilter !== 'ALL' && activeStripFilter !== nextCat) {
          activeStripFilter = 'ALL';
          document.querySelectorAll('.strip-tab[data-sfilter]').forEach((t) => {
            t.classList.toggle('active', t.dataset.sfilter === 'ALL');
          });
        }
        showToast(`📋 ${ac.callsign} ➔ ${STRIP_CAT_META[nextCat].title} strip listesine eklendi.`);
      } else {
        showToast(`${ac.callsign} strip listesinden çıkarıldı.`);
      }
      syncSelectedAircraftPanel(true);
      renderStripBay();
    });
  });

  // Delegated click handler on Strip List (in-place DOM updates preserve 100% click reliability!)
  if (stripListContainer) {
    stripListContainer.addEventListener('click', (e) => {
      const rmBtn = e.target.closest('.fstrip-rm');
      if (rmBtn) {
        e.stopPropagation();
        const id = rmBtn.dataset.rmid;
        const ac = renderAcMap.get(id);
        if (ac) ac.stripCategory = null;
        sendNet({ type: 'SET_STRIP_CATEGORY', id, category: null });
        if (selectedAircraftId === id) syncSelectedAircraftPanel(true);
        renderStripBay();
        return;
      }
      const card = e.target.closest('.flight-strip-card');
      if (card && card.dataset.acid) {
        selectAircraft(card.dataset.acid);
      }
    });
  }

  function renderStripBay() {
    if (!stripListContainer) return;
    const catOrder = { DEP: 1, ARR: 2, GND: 3, LOCAL: 4 };
    const allStripped = [];
    const counts = { ALL: 0, DEP: 0, ARR: 0, GND: 0, LOCAL: 0 };

    for (const ac of renderAcMap.values()) {
      if (ac.stripCategory && STRIP_CAT_META[ac.stripCategory]) {
        allStripped.push(ac);
        counts.ALL++;
        counts[ac.stripCategory] = (counts[ac.stripCategory] || 0) + 1;
      }
    }

    if (stripTotalCountEl) stripTotalCountEl.textContent = String(counts.ALL);

    // Update tab counts
    document.querySelectorAll('.strip-tab[data-sfilter]').forEach((t) => {
      const f = t.dataset.sfilter;
      const base = f === 'ALL' ? 'TÜMÜ' : f;
      t.textContent = counts[f] > 0 ? `${base}(${counts[f]})` : base;
    });

    // Auto-reveal Strip Bay when strips exist (unless user explicitly closed it)
    if (counts.ALL > 0 && !stripBayManuallyClosed && stripBayPanel.classList.contains('hidden')) {
      stripBayPanel.classList.remove('hidden');
      if (btnToggleStrips) btnToggleStrips.classList.add('active');
    }

    const filtered = allStripped
      .filter((ac) => activeStripFilter === 'ALL' || ac.stripCategory === activeStripFilter)
      .sort((a, b) => (catOrder[a.stripCategory] - catOrder[b.stripCategory]) || cmpEta(a, b) || a.callsign.localeCompare(b.callsign));

    if (filtered.length === 0) {
      if (!stripListContainer.querySelector('.strip-empty-hint')) {
        stripListContainer.innerHTML =
          '<div class="strip-empty-hint">Henüz bu sekmede strip yok.<br/>Haritadan bir trafiğe tıklayıp <b>DEPARTURE</b>, <b>ARRIVAL</b>, <b>GND</b> veya <b>LOCAL</b> butonuna basın.</div>';
      }
      return;
    }

    const hint = stripListContainer.querySelector('.strip-empty-hint');
    if (hint) hint.remove();

    // Remove stale strip cards
    const wantedIds = new Set(filtered.map((a) => a.id));
    Array.from(stripListContainer.querySelectorAll('.flight-strip-card')).forEach((el) => {
      if (!wantedIds.has(el.dataset.acid)) el.remove();
    });

    // Insert or update each Flight Progress Strip in-place without destroying DOM click targets!
    filtered.forEach((ac, idx) => {
      let card = stripListContainer.querySelector(`.flight-strip-card[data-acid="${ac.id}"]`);
      if (!card) {
        card = document.createElement('div');
        card.className = 'flight-strip-card';
        card.dataset.acid = ac.id;
        card.innerHTML = `
          <div class="fstrip-spine"></div>
          <div class="fstrip-main">
            <div class="fstrip-row1">
              <span class="fstrip-cs"></span>
              <span class="fstrip-badges"></span>
              <button type="button" class="fstrip-rm" title="Stripten Çıkar">✕</button>
            </div>
            <div class="fstrip-row2">
              <span class="fstrip-route"></span>
              <span class="fstrip-lvl"></span>
            </div>
            <div class="fstrip-row3">
              <span class="fstrip-proc"></span>
              <span class="fstrip-live"></span>
            </div>
          </div>
        `;
        stripListContainer.appendChild(card);
      }

      // Ensure exact sort order
      if (stripListContainer.children[idx] !== card) {
        stripListContainer.insertBefore(card, stripListContainer.children[idx] || null);
      }

      const isVeh = SIM.isGroundVehicleUnit(ac.unitType);
      const cat = ac.stripCategory || 'GND';
      const meta = STRIP_CAT_META[cat] || STRIP_CAT_META.GND;
      card.classList.toggle('selected', ac.id === selectedAircraftId);

      const spine = card.querySelector('.fstrip-spine');
      spine.className = `fstrip-spine s-${cat}`;
      spine.textContent = meta.short;

      card.querySelector('.fstrip-cs').textContent = ac.callsign;
      card.querySelector('.fstrip-badges').textContent = isVeh
        ? `[${UNIT_LABELS[ac.unitType] || 'ARAÇ'}]`
        : `[${ac.aircraftType}] ${ac.rules} • ${ac.squawk}`;
      card.querySelector('.fstrip-rm').dataset.rmid = ac.id;

      card.querySelector('.fstrip-route').textContent = isVeh
        ? `MEYDAN İÇİ YER UNSURU`
        : `${icaoTxt(ac.origin)} ➔ ${icaoTxt(ac.dest)} • G:${ac.gate || '-'} • RWY:${ac.departureRunway || '03R'}`;
      card.querySelector('.fstrip-lvl').textContent = ac.assignedLevel || 'GND';

      card.querySelector('.fstrip-proc').textContent = isVeh
        ? `${ac.star || ac.unitType}`
        : `${ac.airway || '-'} • ${ac.star || '-'}`;
      const altTxt = !isVeh && ac.z > 2.5 ? `${ac.altFt}FT` : 'GND';
      card.querySelector('.fstrip-live').textContent = `${altTxt} • ${ac.speedKt}KT • ${ac.activeCommand}`;
    });
  }

  // ============================================================================
  // SELECTION & COMPLETE FLIGHT STRIP PANEL
  // ============================================================================
  // ---------- OTO ROTA (taxi-route.js) ----------
  // BATURATC-GIZLI: radar.html'de #btnAutoRoute düğmesi yok ve setAutoRouteMode(true) hiçbir yerden çağrılmıyor,
  // bu yüzden OTO ROTA şu an kullanılamıyor (kod, taxi-route.js ve .auto-route-btn CSS'i hazır bekliyor).
  // Geri açmak için radar.html'e id="btnAutoRoute" class="auto-route-btn" bir düğme ekleyip tıklayınca setAutoRouteMode(true) çağır.
  function setAutoRouteMode(on) {
    autoRouteMode = !!on;
    const b = document.getElementById('btnAutoRoute');
    if (b) {
      b.classList.toggle('active', autoRouteMode);
      b.textContent = autoRouteMode ? '🧭 HEDEFE TIKLA…' : '🧭 OTO ROTA';
    }
  }

  function applyAutoRoute(destId) {
    setAutoRouteMode(false);
    const ac = renderAcMap.get(selectedAircraftId);
    if (!ac || !window.TAXI_ROUTE) return;
    const res = window.TAXI_ROUTE.findRoute(ac.x, ac.y, ac.headingRad, destId);
    if (res.error) { showToast(res.error, true); return; }
    draftRoute = res.ids.slice();
    syncSelectedAircraftPanel(true);
    showToast(`🧭 Rota hazır: ${res.ids.length} nokta, yaklaşık ${res.lengthM} m. Şimdi TAXI verin.`);
  }

  const btnGateTp = document.getElementById('btnGateTp');
  let gateTpId = null;
  if (btnGateTp) {
    document.getElementById('inpGate').addEventListener('input', (e) => {
      const id = `S${e.target.value.trim().toUpperCase()}`;
      gateTpId = AIRPORT.WAYPOINT_MAP[id] ? id : null;
      btnGateTp.hidden = !gateTpId;
    });
    btnGateTp.addEventListener('click', () => {
      if (!gateTpId || !selectedAircraftId) return;
      sendNet({ type: 'ASSIGN_COMMAND', id: selectedAircraftId, command: 'TELEPORT', route: [gateTpId] });
      btnGateTp.hidden = true;
    });
  }

  function selectAircraft(acId) {
    const isNewSelection = selectedAircraftId !== acId;
    if (isNewSelection && btnGateTp) btnGateTp.hidden = true;
    selectedAircraftId = acId;
    if (isNewSelection) {
      draftRoute = [];
      setAutoRouteMode(false);
    }
    aircraftPanel.classList.remove('hidden');
    syncSelectedAircraftPanel(!isNewSelection);
    renderStripBay();
  }

  function deselectAircraft() {
    selectedAircraftId = null;
    draftRoute = [];
    setAutoRouteMode(false);
    aircraftPanel.classList.add('hidden');
    renderStripBay();
  }

  function formatRouteItemLabel(item) {
    if (typeof item === 'string') {
      return AIRPORT.WAYPOINT_MAP[item] ? AIRPORT.WAYPOINT_MAP[item].label : item;
    }
    return item.label || 'SERBEST NOKTA';
  }

  function resolveRouteItem(item) {
    if (typeof item === 'string') return AIRPORT.WAYPOINT_MAP[item] || null;
    return item;
  }

  function syncSelectedAircraftPanel(liveTelemetryOnly) {
    if (!selectedAircraftId) {
      aircraftPanel.classList.add('hidden');
      return;
    }
    const ac = renderAcMap.get(selectedAircraftId);
    const holdBtn = document.querySelector('.cmd-btn[data-cmd="HOLD"]');
    if (holdBtn && ac) holdBtn.firstChild.textContent = ac.paused ? 'CONTINUE' : 'HOLD';
    if (!ac) {
      deselectAircraft();
      return;
    }

    const isVeh = SIM.isGroundVehicleUnit(ac.unitType);
    const env = SIM.getEnvelope(ac);

    acHeaderCallsign.textContent = ac.callsign;
    if (acHeaderType) acHeaderType.textContent = isVeh ? '' : (ac.aircraftType || '');

    inpSpeedSlider.min = String(env.sliderMinKt);
    inpSpeedSlider.max = String(env.sliderMaxKt);
    if (!draggingSpeedSlider) {
      inpSpeedSlider.value = String(ac.customSpeedKt !== null && ac.customSpeedKt !== undefined ? ac.customSpeedKt : ac.speedKt);
    }
    lblSpeedReadout.style.color = ac.customSpeedKt !== null && ac.customSpeedKt !== undefined ? '#fff' : ''; // elle hız: beyaz
    if (ac.customSpeedKt !== null && ac.customSpeedKt !== undefined) {
      lblSpeedReadout.textContent = `${ac.speedKt} KT`;
      btnAutoSpeed.classList.remove('active');
    } else {
      lblSpeedReadout.textContent = `${ac.speedKt} KT`;
      btnAutoSpeed.classList.add('active');
    }

    btnToggleSmoke.classList.toggle('smoke-on', !!ac.smokeOn);
    btnToggleSmoke.textContent = '💨';
    btnToggleSmoke.title = `Duman: ${ac.smokeOn ? 'AÇIK' : 'Kapalı'}`;
    btnToggleFire.classList.toggle('fire-on', !!ac.fireOn);
    btnToggleFire.textContent = '🔥';
    btnToggleFire.title = `Yangın: ${ac.fireOn ? 'AÇIK' : 'Kapalı'}`;

    selRules.disabled = isVeh;
    selAcType.disabled = isVeh;
    if (selDepRwy) selDepRwy.disabled = isVeh;
    if (inpEta) inpEta.disabled = isVeh;
    if (etaFieldWrap) etaFieldWrap.classList.toggle('hidden', isVeh);
    if (lblEta) lblEta.textContent = acFlightDir(ac) === 'ARR' ? 'Geliş Tahmini' : 'Gidiş Tahmini';
    requestAnimationFrame(fitFieldLabels);
    // Gelen uçakta "Gidiş Meydanı", kalkan uçakta "Geldiği Meydan" kalkar; kalan meydan boşluğu ortalar
    const dirNow = isVeh ? '' : acFlightDir(ac);
    acFieldsGrid.classList.toggle('dir-arr', dirNow === 'ARR');
    acFieldsGrid.classList.toggle('dir-dep', dirNow === 'DEP');
    acFieldsGrid.classList.toggle('is-local', !!ac.isLocal && dirNow === 'DEP');
    const btnLocal = document.getElementById('btnLocal');
    if (btnLocal) btnLocal.textContent = ac.isLocal ? 'VFR' : 'LOCAL';
    updateCityLabels();
    if (depRwyFieldWrap) depRwyFieldWrap.classList.toggle('hidden', isVeh);
    if (selLivery) selLivery.disabled = isVeh;
    if (liveryFieldWrap) liveryFieldWrap.classList.toggle('hidden', isVeh);

    const activeEl = document.activeElement;
    const stripInputs = [inpCallsign, selAcType, selRules, selDepRwy, selLivery, inpGate, inpOrigin, inpDest, inpAirway, inpSquawk, inpLevel, inpStar, inpEta];
    const editingStrip = stripInputs.includes(activeEl);

    if (!liveTelemetryOnly || !editingStrip) {
      if (activeEl !== inpCallsign) inpCallsign.value = ac.callsign || '';
      if (!isVeh && activeEl !== selAcType && ac.aircraftType) selAcType.value = ac.aircraftType;
      if (!isVeh && activeEl !== selRules) selRules.value = ac.rules;
      if (!isVeh && selDepRwy && activeEl !== selDepRwy && ac.departureRunway) selDepRwy.value = ac.departureRunway;
      if (!isVeh && selLivery && activeEl !== selLivery) selLivery.value = ac.livery || 'AUTO';
      if (activeEl !== inpGate) inpGate.value = ac.gate || '';
      if (activeEl !== inpOrigin) inpOrigin.value = ac.origin || 'LTAC';
      if (activeEl !== inpDest) inpDest.value = ac.dest || 'LTAC';
      updateCityLabels();
      if (activeEl !== inpAirway) inpAirway.value = ac.airway || '';
      if (activeEl !== inpSquawk) inpSquawk.value = ac.squawk || '';
      if (activeEl !== inpLevel) inpLevel.value = ac.assignedLevel || '';
      if (activeEl !== inpStar) inpStar.value = ac.star || '';
      if (inpEta && activeEl !== inpEta) {
        inpEta.value = (ac.eta !== undefined && ac.eta !== null) ? ac.eta : (etaLocal.get(ac.id) || '');
      }
    }

    // Update Helicopter VTOL / Hover-Taxi bar & Pushback button state
    const isHeli = !!ac.isHeli;
    if (heliControlsBox) {
      heliControlsBox.classList.toggle('hidden', !isHeli);
      if (isHeli && lblHeliAltMeters) {
        lblHeliAltMeters.textContent = `${Math.round(ac.z || 0)}m / Hedef: ${Math.round(ac.targetAirZ || 0)}m (${ac.altFt} FT)`;
      }
    }
    if (btnPushbackCmd) {
      const canPb = !isVeh && !isHeli && !ac.crashed && ac.z <= 2.5;
      btnPushbackCmd.disabled = !canPb;
      btnPushbackCmd.classList.toggle('active-cmd', ac.activeCommand === 'PUSHBACK');
    }

    // Update One-Click LINE UP button state dynamically
    if (btnLineupCmd) {
      const depRwy = ac.lineupRunway || ac.departureRunway || '03R';
      const canUseLineup = !isVeh && !ac.crashed && ac.z <= 2.5;
      btnLineupCmd.disabled = !canUseLineup;
      btnLineupCmd.classList.toggle('lineup-ready', canUseLineup && !!ac.lineupReady && !ac.linedUpRunway);
      btnLineupCmd.classList.toggle('lined-up', canUseLineup && !!ac.linedUpRunway);
      const luRev = canUseLineup && !!ac.lineupReverse;
      const luRwy = ac.linedUpRunway || depRwy;
      if (ac.linedUpRunway) {
        btnLineupCmd.title = `${ac.linedUpRunway} pistinde kalkışa hazır! FLY butonuna basarak kalkış verebilirsiniz.`;
      } else if (canUseLineup && ac.lineupReady) {
        btnLineupCmd.title = `Hazır: Tek tıkla ${depRwy} pistine gir ve hizalan!`;
      } else {
        btnLineupCmd.title = `${depRwy} pist başı bekleme noktasına gelince tek tıkla hizalanır.`;
      }
      if (luRev) btnLineupCmd.title += ' (TERS PİST KALKIŞI)';
      // Ok, hizalanılacak yönü gösterir (03 → sağa, 21 → sola); ters pistte kırmızı
      const luKey = (luRev ? 'R|' : 'N|') + luRwy;
      if (btnLineupCmd.dataset.luKey !== luKey) {
        btnLineupCmd.dataset.luKey = luKey;
        btnLineupCmd.classList.toggle('lu-is-rev', luRev);
        const flip = String(luRwy).startsWith('21') ? ' transform="matrix(-1 0 0 1 24 0)"' : '';
        btnLineupCmd.innerHTML = `<span>LUP</span><svg class="lu-arrow" viewBox="0 0 24 10" aria-hidden="true"><path${flip} d="M3 3.5h11V0l8 5-8 5V6.5H3z"/></svg>`;
      }
    }

    // HIZLI TAKSİ yalnızca yerdeki uçaklarda görünür
    if (btnFastTaxiCmd) {
      const showFast = !isVeh && !ac.crashed && ac.z <= 0.2;
      btnFastTaxiCmd.style.display = showFast ? '' : 'none';
      if (taxiSplitBox) taxiSplitBox.classList.toggle('fast-off', !showFast);
    }

    // Havada yer komutları, yerde hava komutları gizli
    const inAir = !isVeh && ac.z > 2.5;
    acEvents.querySelectorAll('b[data-ev]').forEach((el) => {
      el.textContent = (acEventTimes.get(ac.id) || {})[el.dataset.ev] || '';
    });
    // APP / FIC: yalnızca kalkmış veya inmiş uçakta
    atcToggleCol.classList.toggle('off', isVeh || !(inAir || seenAirborne.has(ac.id)));
    atcToggleCol.querySelectorAll('.atc-toggle').forEach((btn) => {
      const on = !!(atcToggles.get(ac.id) && atcToggles.get(ac.id).has(btn.dataset.atc));
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.querySelector('.cmd-main-grid').classList.toggle('in-air', inAir);
    document.querySelectorAll('.cmd-btn[data-cmd]').forEach((btn) => {
      const c = btn.dataset.cmd;
      const hide = inAir ? ['TAXI', 'FASTTAXI', 'PUSHBACK', 'LINEUP'].includes(c)
        : ['GOAROUND', 'TOUCHGO', 'EXTEND', 'OTG', 'ORBIT_R', 'ORBIT_L'].includes(c);
      btn.style.visibility = hide ? 'hidden' : '';
    });

    document.querySelectorAll('.strip-cat-btn[data-strip-cat]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.stripCat === (ac.stripCategory || ''));
    });

    document.querySelectorAll('.cmd-btn[data-cmd]').forEach((btn) => {
      btn.classList.toggle('active-cmd', draftRoute.length === 0 && btn.dataset.cmd === ac.activeCommand);
      // Verilen komut yalnızca uygulanırken yanıp söner (reddedilen veya biten komut yanmaz)
      const last = lastCmd.get(ac.id), act = ac.activeCommand;
      const routeLeft = !!(ac.activeRoute && ac.routeIndex < ac.activeRoute.length);
      let on = null;
      if (ac.paused) on = 'HOLD';
      else if (last === act) on = act === 'FLY' && !routeLeft ? null : last;
      else if (act === 'FLY' && routeLeft && ['GOAROUND', 'TOUCHGO', 'OTG'].includes(last)) on = last;
      btn.classList.toggle('cmd-on', btn.dataset.cmd === on);
    });

    if (draftRoute.length > 0) {
      routeStatusBox.classList.add('draft-active');
      positionRouteBox();
      draftMiniActions.classList.remove('hidden');
      const lastLbl = formatRouteItemLabel(draftRoute[draftRoute.length - 1]);
      routeModeLabel.classList.remove('hidden');
      routeWaypointsChain.classList.remove('hidden');
      routeModeLabel.textContent = `SEÇİLİ (${draftRoute.length} NOKTA) — KOMUT SEÇİN (${lastLbl})`;
      routeWaypointsChain.textContent = draftRoute.map(formatRouteItemLabel).join(' ➔ ');
    } else {
      routeStatusBox.classList.remove('draft-active');
      draftMiniActions.classList.add('hidden');
      routeModeLabel.classList.add('hidden');
      routeWaypointsChain.classList.add('hidden');
      routeModeLabel.textContent = '';
      routeWaypointsChain.textContent = '';
    }
  }

  document.getElementById('btnLocal').addEventListener('click', () => {
    const ac = renderAcMap.get(selectedAircraftId);
    if (ac) sendNet({ type: 'UPDATE_AIRCRAFT_INFO', id: ac.id, info: { isLocal: !ac.isLocal } });
  });

  // HIZ yazısına basınca elle hız girişi
  let spdPop = null;
  function closeSpdPop() { const el = spdPop; spdPop = null; if (el) el.remove(); }
  function openSpdPop() {
    const id = selectedAircraftId;
    if (!id) return;
    closeSpdPop();
    const r = lblSpeedReadout.getBoundingClientRect();
    const inp = document.createElement('input');
    spdPop = inp;
    inp.type = 'number';
    inp.inputMode = 'numeric';
    inp.min = 0;
    inp.max = Number(inpSpeedSlider.max) || 260;
    inp.value = parseInt(lblSpeedReadout.textContent, 10) || Number(inpSpeedSlider.value) || 0;
    inp.style.cssText = 'position:fixed;z-index:1000;width:64px;height:30px;box-sizing:border-box;padding:2px 6px;'
      + 'font:700 14px Consolas,monospace;background:#fff;color:#0f172a;border:2px solid #22c55e;border-radius:4px;';
    inp.style.left = `${Math.max(4, r.left)}px`;
    inp.style.top = `${Math.max(4, r.top - 34)}px`;
    document.body.appendChild(inp);
    // Enter veya ok tuşları/okçuklar: hızı hemen uygula
    inp.addEventListener('change', () => {
      const v = Number(inp.value);
      if (inp.value === '' || !(v >= 0)) return;
      btnAutoSpeed.classList.remove('active');
      sendNet({ type: 'SET_UNIT_SPEED', id, speedKt: Math.min(Number(inp.max), Math.round(v)) });
    });
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { inp.blur(); closeSpdPop(); }
      else if (e.key === 'Escape') closeSpdPop();
    });
    inp.focus();
    inp.select();
  }
  // Kutu dışına tıklanınca kapat (blur, yazılan değeri uygular)
  document.addEventListener('pointerdown', (e) => {
    if (!spdPop || e.target === spdPop) return;
    spdPop.blur();
    closeSpdPop();
  }, true);
  lblSpeedReadout.addEventListener('click', openSpdPop);
  document.querySelector('.ac-speed-lbl').addEventListener('click', openSpdPop);
  document.getElementById('btnDeselectAc').addEventListener('click', closeSpdPop);

  inpSpeedSlider.addEventListener('pointerdown', () => (draggingSpeedSlider = true));
  window.addEventListener('pointerup', () => (draggingSpeedSlider = false));

  inpSpeedSlider.addEventListener('input', () => {
    if (!selectedAircraftId) return;
    const val = Number(inpSpeedSlider.value);
    lblSpeedReadout.textContent = `${val} KT`;
    lblSpeedReadout.style.color = '#fff';
    btnAutoSpeed.classList.remove('active');
    sendNet({ type: 'SET_UNIT_SPEED', id: selectedAircraftId, speedKt: val });
  });

  btnAutoSpeed.addEventListener('click', () => {
    if (!selectedAircraftId) return;
    sendNet({ type: 'SET_UNIT_SPEED', id: selectedAircraftId, speedKt: null });
    showToast('Otomatik faz hızı aktif edildi.');
  });

  btnToggleSmoke.addEventListener('click', () => {
    if (!selectedAircraftId) return;
    const ac = renderAcMap.get(selectedAircraftId);
    if (!ac) return;
    sendNet({ type: 'TOGGLE_UNIT_EFFECT', id: selectedAircraftId, smokeOn: !ac.smokeOn });
  });

  btnToggleFire.addEventListener('click', () => {
    if (!selectedAircraftId) return;
    const ac = renderAcMap.get(selectedAircraftId);
    if (!ac) return;
    const nextFire = !ac.fireOn;
    sendNet({
      type: 'TOGGLE_UNIT_EFFECT',
      id: selectedAircraftId,
      fireOn: nextFire,
      smokeOn: nextFire ? true : ac.smokeOn
    });
  });

  function pushStripChanges() {
    if (!selectedAircraftId) return;
    sendNet({
      type: 'UPDATE_AIRCRAFT_INFO',
      id: selectedAircraftId,
      info: {
        callsign: inpCallsign.value,
        aircraftType: selAcType.value,
        rules: selRules.value,
        departureRunway: selDepRwy ? selDepRwy.value : '03R',
        livery: selLivery ? selLivery.value : 'AUTO',
        gate: inpGate.value,
        origin: inpOrigin.value,
        dest: inpDest.value,
        airway: inpAirway.value,
        squawk: inpSquawk.value,
        assignedLevel: inpLevel.value,
        star: inpStar.value,
        eta: inpEta ? inpEta.value : ''
      }
    });
    if (inpEta) {
      if (inpEta.value) etaLocal.set(selectedAircraftId, inpEta.value);
      else etaLocal.delete(selectedAircraftId);
      saveEtaLocal();
    }
  }

  [inpCallsign, selAcType, selRules, selDepRwy, selLivery, inpGate, inpOrigin, inpDest, inpAirway, inpSquawk, inpLevel, inpStar, inpEta].filter(Boolean).forEach((el) => {
    el.addEventListener('change', pushStripChanges);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        el.blur();
        pushStripChanges();
      }
    });
  });

  document.getElementById('btnDeselectAc').addEventListener('click', deselectAircraft);
  [inpOrigin, inpDest].forEach((el) => el.addEventListener('input', updateCityLabels));

  document.getElementById('btnUndoDraft').addEventListener('click', () => {
    if (draftRoute.length > 0) {
      draftRoute.pop();
      syncSelectedAircraftPanel(true);
    }
  });

  document.getElementById('btnClearDraft').addEventListener('click', () => {
    draftRoute = [];
    syncSelectedAircraftPanel(true);
  });

  document.querySelectorAll('.heli-btn[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selectedAircraftId) return;
      sendNet({
        type: 'ASSIGN_COMMAND',
        id: selectedAircraftId,
        command: btn.dataset.cmd,
        route: []
      });
    });
  });

  document.getElementById('btnHeliAltUp').addEventListener('click', () => {
    if (!selectedAircraftId) return;
    sendNet({ type: 'HELI_ALT_DELTA', id: selectedAircraftId, deltaM: 10 });
  });

  document.getElementById('btnHeliAltDown').addEventListener('click', () => {
    if (!selectedAircraftId) return;
    sendNet({ type: 'HELI_ALT_DELTA', id: selectedAircraftId, deltaM: -10 });
  });

  document.querySelectorAll('.cmd-btn[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selectedAircraftId) return;
      const cmd = btn.dataset.cmd;
      const ac = renderAcMap.get(selectedAircraftId);

      if (cmd === 'TELEPORT') {
        if (draftRoute.length === 0) {
          showToast('Işınlamak için önce harita üzerinden hedef noktaya tıklayın!', true);
          return;
        }
        sendNet({
          type: 'ASSIGN_COMMAND',
          id: selectedAircraftId,
          command: 'TELEPORT',
          route: draftRoute.slice()
        });
        return;
      }

      if (cmd === 'FASTTAXI') {
        if (!ac || !window.TAXI_ROUTE) return;
        if (ac.z > 0.2) { showToast('Uçak henüz yere inmedi!', true); return; }
        if (isManualRouteUnit(ac) && draftRoute.length) {
          sendNet({ type: 'ASSIGN_COMMAND', id: selectedAircraftId, command: 'TAXI', route: draftRoute.slice() });
          return;
        }
        const find = (id) => window.TAXI_ROUTE.findRoute(ac.x, ac.y, ac.headingRad, id, true);
        let fastDest = draftRoute[draftRoute.length - 1];
        if (typeof fastDest !== 'string') {
          // Nokta seçilmediyse: inen uçak standına, kalkacak uçak aktif pist başı bekleme noktasına
          const st = AIRPORT.WAYPOINT_MAP[`S${String(ac.gate || '').toUpperCase()}`];
          const onRwy = Math.abs(ac.y) <= 30 || Math.abs(ac.y + 210) <= 30;
          const atStand = st && Math.hypot(st.x - ac.x, st.y - ac.y) <= 30;
          const arriving = !atStand && (onRwy || seenAirborne.has(ac.id) || ac.dest === 'LTAC');
          if (arriving && !st) { showToast('Önce geçerli bir Stand Number yazın!', true); return; }
          if (arriving) {
            fastDest = st.id;
          } else {
            const wd = (((Number((serverState.atis || {}).windDir) || 360) % 360) + 360) % 360;
            const holds = (wd >= 300 || wd <= 120) ? ['TWY_A2_S__R03R_THR_1'] : ['TWY_A1_S2', 'R21L_THR__TWY_A1_N_2'];
            const len = (id) => { const r = find(id); return r.error ? Infinity : r.lengthM; };
            fastDest = holds.slice().sort((p, q) => len(p) - len(q))[0];
          }
        }
        const fr = find(fastDest);
        if (fr.error) { showToast(fr.error, true); return; }
        sendNet({
          type: 'ASSIGN_COMMAND',
          id: selectedAircraftId,
          command: 'TAXI',
          route: fr.ids.slice()
        });
        return;
      }

      if (cmd === 'LINEUP' || cmd === 'GOAROUND' || cmd === 'TOUCHGO' || cmd === 'EXTEND' || cmd === 'OTG') {
        sendNet({
          type: 'ASSIGN_COMMAND',
          id: selectedAircraftId,
          command: cmd,
          route: []
        });
        return;
      }

      if (cmd === 'PUSHBACK') {
        sendNet({
          type: 'ASSIGN_COMMAND',
          id: selectedAircraftId,
          command: 'PUSHBACK',
          route: draftRoute.slice()
        });
        return;
      }

      // HOLD + seçili nokta: o noktaya git ve orada dur (yerde taksi zaten rota sonunda durur)
      if (cmd === 'HOLD' && draftRoute.length && ac) {
        const onGround = ac.z <= 2.5;
        let route = draftRoute.slice();
        if (onGround) {
          const ex = expandTaxiRoute(ac);
          if (ex.error) { showToast(ex.error, true); return; }
          route = ex.route;
        } else {
          route = expandAirRoute(ac);
        }
        sendNet({ type: 'ASSIGN_COMMAND', id: selectedAircraftId, command: onGround ? 'TAXI' : 'FLY', route, holdAtEnd: !onGround });
        return;
      }

      // Noktasız HOLD: dur/devam
      let routeToSend = cmd === 'HOLD' ? [] : draftRoute.slice();
      if (routeToSend.length === 0 && ac && (cmd === 'TAXI' || cmd === 'FLY') && ac.activeRoute && ac.routeIndex < ac.activeRoute.length) {
        routeToSend = ac.activeRoute.slice(ac.routeIndex);
      }
      // Elle seçilen taksi noktaları: aralar taksi yolu / apron / pist ağından doldurulur
      if (cmd === 'TAXI' && draftRoute.length && ac && ac.z <= 2.5) {
        const ex = expandTaxiRoute(ac);
        if (ex.error) { showToast(ex.error, true); return; }
        routeToSend = ex.route;
      }
      if (cmd === 'FLY' && draftRoute.length && ac) routeToSend = expandAirRoute(ac);
      sendNet({
        type: 'ASSIGN_COMMAND',
        id: selectedAircraftId,
        command: cmd,
        route: routeToSend
      });
    });
  });

  document.getElementById('btnKillAc').addEventListener('click', () => {
    if (!selectedAircraftId) return;
    sendNet({ type: 'KILL_AIRCRAFT', id: selectedAircraftId });
    deselectAircraft();
  });

  // ============================================================================
  // COORDINATE TRANSFORMS & CAMERA PRESETS
  // ============================================================================
  function worldToScreen(wx, wy) {
    return {
      sx: cssW * 0.5 + (wx - camera.x) * camera.scale,
      sy: cssH * 0.5 + (wy - camera.y) * camera.scale
    };
  }


  function screenToWorld(sx, sy) {
    return {
      wx: camera.x + (sx - cssW * 0.5) / camera.scale,
      wy: camera.y + (sy - cssH * 0.5) / camera.scale
    };
  }

  function applyCameraPreset(preset) {
    zoomAnim = null;
    const w = cssW || window.innerWidth;
    const h = cssH || window.innerHeight - 46;
    if (preset === 'area10') {
      camera.x = 0;
      camera.y = -105;
      camera.scale = Math.max(camera.minScale, Math.min(w / 43500, h / 43500));
    } else if (preset === 'area5') {
      camera.x = 0;
      camera.y = -105;
      camera.scale = Math.max(camera.minScale, Math.min(w / 22000, h / 20000));
    } else if (preset === 'pattern') {
      camera.x = 0;
      camera.y = 20;
      camera.scale = Math.max(camera.minScale, Math.min(w / 8900, h / 3300));
    } else if (preset === 'ground') {
      camera.x = -50;
      camera.y = 145;
      camera.scale = Math.min(w / 4250, h / 1450);
    } else if (preset === 'thr03') {
      camera.x = -1350;
      camera.y = 120;
      camera.scale = Math.min(w / 2200, h / 1150);
    } else if (preset === 'thr21') {
      camera.x = 1250;
      camera.y = -50;
      camera.scale = Math.min(w / 2200, h / 1150);
    }
    document.querySelectorAll('.cam-preset-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === preset);
    });
  }

  let canvasDpr = 1;
  let cssW = 0;
  let cssH = 0;
  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const firstInit = canvas.width === 0;
    canvasDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    cssW = Math.max(280, Math.floor(rect.width));
    cssH = Math.max(220, Math.floor(rect.height));
    canvas.width = Math.round(cssW * canvasDpr);
    canvas.height = Math.round(cssH * canvasDpr);
    if (firstInit) {
      applyCameraPreset('pattern');
    }
  }
  window.addEventListener('resize', resizeCanvas);

  document.querySelectorAll('.cam-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyCameraPreset(btn.dataset.preset));
  });


  // ============================================================================
  // MOUSE + MOBILE TOUCH INTERACTION
  // ============================================================================
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let camStartX = 0;
  let camStartY = 0;
  let leftDownPos = null;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    // Yakınlaştırma ve uzaklaştırma ekranın tam ortasına göre
    const mx = rect.width / 2;
    const my = rect.height / 2;
    const w0 = screenToWorld(mx, my);
    const dY = Math.max(-100, Math.min(100, e.deltaY));
    const factor = Math.exp(-dY * 0.0016);
    const base = zoomAnim ? zoomAnim.target : camera.scale;
    const target = Math.max(camera.minScale, Math.min(camera.maxScale, base * factor));
    zoomAnim = { target, sx: mx, sy: my, wx: w0.wx, wy: w0.wy };
  }, { passive: false });

  // Akıcı zoom: hedef zoom'a kare kare yaklaşılır, sabit nokta ekranda yerinde kalır
  let zoomAnim = null;
  function stepZoomAnim() {
    if (!zoomAnim) return;
    const z = zoomAnim;
    let ns = camera.scale + (z.target - camera.scale) * 0.25;
    if (Math.abs(z.target - ns) / z.target < 0.003) { ns = z.target; zoomAnim = null; }
    camera.scale = ns;
    const after = screenToWorld(z.sx, z.sy);
    camera.x += z.wx - after.wx;
    camera.y += z.wy - after.wy;
  }

  // ============================================================================
  // SAĞ ALT RÜZGAR GÖSTERGESİ: hız yazısına tıkla -> yaz, oka basılı tut -> yön değiştir
  // ============================================================================
  let windDragDeg = null;
  let windDragging = false;
  let windDragLastSend = 0;
  let windSpeedInput = null;

  function windWidgetCenter() { return { cx: cssW - 83, cy: cssH - 83 }; }

  // Sağ alt köşe: yağmur kısayolu (rüzgar gülünün sağ üstü), QNH ve saat kutuları (sol alt)
  function cornerLayout() {
    const { cx, cy } = windWidgetCenter();
    return {
      rain: { x: cx + 75 - 30, y: cy - 75 - 36, w: 30, h: 30 },
      qnh: { x: cx - 75 - 8 - 92, y: cy + 75 - 54, w: 92, h: 24 },
      time: { x: cx - 75 - 8 - 92, y: cy + 75 - 24, w: 92, h: 24 }
    };
  }
  function inRect(r, mx, my) { return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h; }

  function toggleRainShortcut() {
    const raining = !!(serverState.weather && serverState.weather.precip === 'RAIN');
    const next = raining ? 'NONE' : 'RAIN';
    sendNet({ type: 'SET_WEATHER', precip: next });
    showToast(next === 'RAIN' ? '🌧 Yağmur başlatıldı.' : '☀ Yağış durduruldu.');
  }

  function windWidgetHit(mx, my) {
    const { cx, cy } = windWidgetCenter();
    const dx = mx - cx, dy = my - cy;
    if (Math.abs(dx) <= 25 && Math.abs(dy) <= 9) return 'speed';
    if (Math.hypot(dx, dy) <= 68) return 'dial';
    return null;
  }

  function windDegFromMouse(mx, my) {
    const { cx, cy } = windWidgetCenter();
    let deg = ((Math.atan2(my - cy, mx - cx) * 180) / Math.PI + 90 + 360) % 360;
    deg = Math.round(deg / 5) * 5;
    if (deg <= 0) deg = 360;
    if (deg > 360) deg = 5;
    return deg;
  }

  function closeWindSpeedInput() {
    if (windSpeedInput) { windSpeedInput.remove(); windSpeedInput = null; }
  }

  function openWindSpeedInput() {
    closeWindSpeedInput();
    const rect = canvas.getBoundingClientRect();
    const { cx, cy } = windWidgetCenter();
    const a = serverState.atis || {};
    const cur = Math.round(a.windSpeed ?? 12);
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.min = '0';
    inp.max = '99';
    inp.step = '1';
    inp.value = String(cur);
    inp.style.cssText = 'position:fixed;z-index:99999;width:50px;height:20px;box-sizing:border-box;text-align:center;font:bold 11px Arial;color:#111827;background:#fff;border:2px solid #16a34a;border-radius:3px;padding:0;outline:none;';
    inp.style.left = (rect.left + cx - 25) + 'px';
    inp.style.top = (rect.top + cy - 10) + 'px';
    let done = false;
    const finish = (apply) => {
      if (done) return;
      done = true;
      const v = Number(inp.value);
      closeWindSpeedInput();
      if (apply && inp.value !== '' && Number.isFinite(v)) {
        const spd = Math.max(0, Math.min(99, Math.round(v)));
        document.getElementById('atisWindSpeed').value = spd;
        publishAtisFromInputs();
        showToast('Rüzgar şiddeti ' + spd + ' KT olarak güncellendi.');
      }
    };
    inp.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') finish(true);
      else if (ev.key === 'Escape') finish(false);
    });
    inp.addEventListener('blur', () => finish(true));
    document.body.appendChild(inp);
    windSpeedInput = inp;
    inp.focus();
    inp.select();
  }

  function sendWindDir(deg) {
    document.getElementById('atisWindDir').value = deg;
    publishAtisFromInputs();
  }

  window.addEventListener('mousemove', (e) => {
    if (!windDragging) return;
    const rect = canvas.getBoundingClientRect();
    windDragDeg = windDragFromEvent(e, rect);
    const now = performance.now();
    if (now - windDragLastSend > 120) {
      windDragLastSend = now;
      sendWindDir(windDragDeg);
    }
  });

  function windDragFromEvent(e, rect) {
    return windDegFromMouse(e.clientX - rect.left, e.clientY - rect.top);
  }

  window.addEventListener('mouseup', () => {
    if (!windDragging) return;
    windDragging = false;
    if (windDragDeg !== null) {
      sendWindDir(windDragDeg);
      showToast('Rüzgar yönü ' + String(windDragDeg).padStart(3, '0') + '° olarak güncellendi.');
    }
    setTimeout(() => { windDragDeg = null; }, 600);
    canvas.style.cursor = 'crosshair';
  });

  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (!VIEW_ONLY && e.button === 0 && !e.altKey && !placingPuddleMode && !placingConstrMode && !pickingSpawnPoint) {
      const lay = cornerLayout();
      if (inRect(lay.rain, mx, my)) {
        e.preventDefault();
        e.stopPropagation();
        toggleRainShortcut();
        return;
      }
      if (inRect(lay.qnh, mx, my) || inRect(lay.time, mx, my)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const hit = windWidgetHit(mx, my);
      if (hit === 'speed') {
        e.preventDefault();
        e.stopPropagation();
        setTimeout(openWindSpeedInput, 0);
        return;
      }
      if (hit === 'dial') {
        e.preventDefault();
        e.stopPropagation();
        windDragging = true;
        windDragDeg = windDegFromMouse(mx, my);
        windDragLastSend = performance.now();
        sendWindDir(windDragDeg);
        canvas.style.cursor = 'grabbing';
        return;
      }
    }

    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      isPanning = true;
      panStartX = mx;
      panStartY = my;
      camStartX = camera.x;
      camStartY = camera.y;
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.button === 0) {
      const hitTagId = findHitTagBox(mx, my);
      if (hitTagId && !placingPuddleMode && !placingConstrMode && !pickingSpawnPoint) {
        const ac = renderAcMap.get(hitTagId);
        const p = ac ? worldToScreen(ac.rx, ac.ry) : { sx: mx, sy: my };
        const curPos = resolvedTagPos.get(hitTagId) || (ac && ac._tagBox ? { x: ac._tagBox.x, y: ac._tagBox.y } : { x: p.sx + 13, y: p.sy - 30 });
        draggingTag = {
          id: hitTagId,
          startMx: mx,
          startMy: my,
          origDx: curPos.x - p.sx,
          origDy: curPos.y - p.sy,
          moved: false
        };
        canvas.style.cursor = 'grabbing';
        return;
      }
      leftDownPos = { mx, my, camX: camera.x, camY: camera.y, dragged: false, shiftKey: e.shiftKey };
    }
  });

  canvas.addEventListener('dblclick', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hitTagId = findHitTagBox(mx, my);
    if (hitTagId) {
      labelOffsets.delete(hitTagId);
      orbitLabelAnchor.delete(hitTagId);
      labelAnchorReset.add(hitTagId);
      followMeFree.delete(hitTagId);
      showToast('Etiket konumu sıfırlandı.');
    }
  });

  window.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (draggingTag) {
      const ddx = mx - draggingTag.startMx;
      const ddy = my - draggingTag.startMy;
      if (Math.hypot(ddx, ddy) > 4) {
        draggingTag.moved = true;
      }
      if (draggingTag.moved) {
        labelOffsets.set(draggingTag.id, {
          dx: draggingTag.origDx + ddx,
          dy: draggingTag.origDy + ddy,
          pinned: true,
          s: camera.scale
        });
      }
      return;
    }

    if (isPanning) {
      camera.x = camStartX - (mx - panStartX) / camera.scale;
      camera.y = camStartY - (my - panStartY) / camera.scale;
      return;
    }
    if (leftDownPos) {
      if (leftDownPos.dragged || Math.hypot(mx - leftDownPos.mx, my - leftDownPos.my) > 4) {
        if (!leftDownPos.dragged) { leftDownPos.mx = mx; leftDownPos.my = my; } // eşik kadar sıçramasın
        leftDownPos.dragged = true;
        camera.x = leftDownPos.camX - (mx - leftDownPos.mx) / camera.scale;
        camera.y = leftDownPos.camY - (my - leftDownPos.my) / camera.scale;
        canvas.style.cursor = 'grabbing';
        return;
      }
    }
    updateHoverTarget(mx, my);
  });

  window.addEventListener('mouseup', (e) => {
    if (draggingTag) {
      const finished = draggingTag;
      draggingTag = null;
      canvas.style.cursor = 'crosshair';
      if (!finished.moved) {
        selectAircraft(finished.id);
      }
      return;
    }
    if (isPanning) {
      isPanning = false;
      canvas.style.cursor = 'crosshair';
      return;
    }
    if (e.button === 0 && leftDownPos) {
      const { wasDrag, mx, my, shiftKey } = {
        wasDrag: leftDownPos.dragged,
        mx: leftDownPos.mx,
        my: leftDownPos.my,
        shiftKey: leftDownPos.shiftKey
      };
      leftDownPos = null;
      canvas.style.cursor = 'crosshair';
      if (!wasDrag) {
        handleRadarClick(mx, my, false, shiftKey);
      }
    }
  });

  let touchState = null;
  let longPressTimer = null;
  let lastTagTap = { id: null, t: 0 };
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    clearTimeout(longPressTimer);
    const rect = canvas.getBoundingClientRect();
    if (e.touches.length === 1) {
      const mx = e.touches[0].clientX - rect.left;
      const my = e.touches[0].clientY - rect.top;
      if (!VIEW_ONLY && !placingPuddleMode && !placingConstrMode && !pickingSpawnPoint) {
        const lay = cornerLayout();
        if (inRect(lay.rain, mx, my)) { touchState = null; toggleRainShortcut(); return; }
        if (inRect(lay.qnh, mx, my) || inRect(lay.time, mx, my)) { touchState = null; return; }
        const whit = windWidgetHit(mx, my);
        if (whit === 'speed') {
          touchState = { mode: 'windSpeed', startX: mx, startY: my, dragged: false };
          return;
        }
        if (whit === 'dial') {
          windDragDeg = windDegFromMouse(mx, my);
          windDragLastSend = performance.now();
          sendWindDir(windDragDeg);
          touchState = { mode: 'windDial', dragged: false };
          return;
        }
      }
      const hitTagId = findHitTagBox(mx, my);
      if (hitTagId && !placingPuddleMode && !placingConstrMode && !pickingSpawnPoint) {
        const ac = renderAcMap.get(hitTagId);
        const p = ac ? worldToScreen(ac.rx, ac.ry) : { sx: mx, sy: my };
        const curPos = resolvedTagPos.get(hitTagId) || (ac && ac._tagBox ? { x: ac._tagBox.x, y: ac._tagBox.y } : { x: p.sx + 13, y: p.sy - 30 });
        touchState = {
          mode: 'dragTag',
          id: hitTagId,
          startX: mx,
          startY: my,
          origDx: curPos.x - p.sx,
          origDy: curPos.y - p.sy,
          dragged: false
        };
        return;
      }
      touchState = { mode: 'single', startX: mx, startY: my, camX: camera.x, camY: camera.y, dragged: false };
      const held = touchState;
      longPressTimer = setTimeout(() => {
        if (touchState !== held || held.dragged || !selectedAircraftId || placingPuddleMode || placingConstrMode || pickingSpawnPoint) return;
        touchState = null;
        handleRadarClick(mx, my, true, true);
      }, 600);
    } else if (e.touches.length >= 2) {
      const x1 = e.touches[0].clientX - rect.left;
      const y1 = e.touches[0].clientY - rect.top;
      const x2 = e.touches[1].clientX - rect.left;
      const y2 = e.touches[1].clientY - rect.top;
      touchState = {
        mode: 'pinch',
        dist: Math.max(10, Math.hypot(x2 - x1, y2 - y1)),
        scale0: camera.scale,
        midWorld: screenToWorld(rect.width / 2, rect.height / 2),
        dragged: true
      };
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (!touchState) return;
    const rect = canvas.getBoundingClientRect();
    if (touchState.mode === 'windDial' && e.touches.length === 1) {
      const wx = e.touches[0].clientX - rect.left;
      const wy = e.touches[0].clientY - rect.top;
      windDragDeg = windDegFromMouse(wx, wy);
      touchState.dragged = true;
      const nowT = performance.now();
      if (nowT - windDragLastSend > 120) {
        windDragLastSend = nowT;
        sendWindDir(windDragDeg);
      }
      return;
    }
    if (touchState.mode === 'windSpeed') return;
    if (touchState.mode === 'dragTag' && e.touches.length === 1) {
      const mx = e.touches[0].clientX - rect.left;
      const my = e.touches[0].clientY - rect.top;
      const ddx = mx - touchState.startX;
      const ddy = my - touchState.startY;
      if (Math.hypot(ddx, ddy) > 6) touchState.dragged = true;
      if (touchState.dragged) {
        labelOffsets.set(touchState.id, { dx: touchState.origDx + ddx, dy: touchState.origDy + ddy, pinned: true, s: camera.scale });
      }
    } else if (touchState.mode === 'single' && e.touches.length === 1) {
      const mx = e.touches[0].clientX - rect.left;
      const my = e.touches[0].clientY - rect.top;
      if (Math.hypot(mx - touchState.startX, my - touchState.startY) > 9) {
        touchState.dragged = true;
        camera.x = touchState.camX - (mx - touchState.startX) / camera.scale;
        camera.y = touchState.camY - (my - touchState.startY) / camera.scale;
      }
    } else if (e.touches.length >= 2) {
      const x1 = e.touches[0].clientX - rect.left;
      const y1 = e.touches[0].clientY - rect.top;
      const x2 = e.touches[1].clientX - rect.left;
      const y2 = e.touches[1].clientY - rect.top;
      const newDist = Math.max(10, Math.hypot(x2 - x1, y2 - y1));
      const midX = rect.width / 2;
      const midY = rect.height / 2;
      if (touchState.mode !== 'pinch') {
        touchState = { mode: 'pinch', dist: newDist, scale0: camera.scale, midWorld: screenToWorld(midX, midY), dragged: true };
        return;
      }
      camera.scale = Math.max(camera.minScale, Math.min(camera.maxScale, touchState.scale0 * (newDist / touchState.dist)));
      const afterWorld = screenToWorld(midX, midY);
      camera.x += touchState.midWorld.wx - afterWorld.wx;
      camera.y += touchState.midWorld.wy - afterWorld.wy;
    }
  }, { passive: false });

  canvas.addEventListener('touchend', (e) => {
    if (touchState && touchState.mode === 'windDial') {
      if (e.touches.length === 0) {
        if (windDragDeg !== null) {
          sendWindDir(windDragDeg);
          showToast('Rüzgar yönü ' + String(windDragDeg).padStart(3, '0') + '° olarak güncellendi.');
        }
        setTimeout(() => { windDragDeg = null; }, 600);
        touchState = null;
      }
      return;
    }
    if (touchState && touchState.mode === 'windSpeed') {
      if (e.touches.length === 0) {
        touchState = null;
        openWindSpeedInput();
      }
      return;
    }
    if (touchState && touchState.mode === 'dragTag' && !touchState.dragged && e.touches.length === 0) {
      const now = Date.now();
      if (lastTagTap.id === touchState.id && now - lastTagTap.t < 350) {
        labelOffsets.delete(touchState.id);
        orbitLabelAnchor.delete(touchState.id);
        labelAnchorReset.add(touchState.id);
        followMeFree.delete(touchState.id);
        showToast('Etiket konumu sıfırlandı.');
      }
      lastTagTap = { id: touchState.id, t: now };
      selectAircraft(touchState.id);
    } else if (touchState && touchState.mode === 'single' && !touchState.dragged && e.touches.length === 0) {
      handleRadarClick(touchState.startX, touchState.startY, true, false);
    }
    if (e.touches.length === 0) touchState = null;
  });

  canvas.addEventListener('touchcancel', () => {
    if (touchState && touchState.mode === 'windDial') windDragDeg = null;
    touchState = null;
  });

  // Odak modunda seçim varken diğer uçaklar dokunulmazdır
  function focusLocked(id) { return !!(focusMode && selectedAircraftId && id !== selectedAircraftId); }

  function findHitTagBox(mx, my) {
    const arr = Array.from(renderAcMap.values());
    for (let i = arr.length - 1; i >= 0; i--) {
      const b = arr[i]._tagBox;
      if (b && mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
        return arr[i].id;
      }
    }
    return null;
  }

  function findHitAircraft(mx, my, isTouch) {
    let bestId = null;
    let bestDist = isTouch ? 28 : 20;
    for (const ac of renderAcMap.values()) {
      const p = worldToScreen(ac.rx, ac.ry);
      const d = Math.hypot(mx - p.sx, my - p.sy);
      if (d < bestDist) {
        bestDist = d;
        bestId = ac.id;
      }
      if (ac._tagBox) {
        const b = ac._tagBox;
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
          return ac.id;
        }
      }
    }
    return bestId;
  }

  // Pist uzantı eksenlerinde (±1875..±2750, y=0) düz turuncu çizgi yerine kesikli çizgi çizer.
  // engine.js güncel olsa da eski kalsa da aynı sonucu verir.
  let _patternLinesDraw = null;
  function getPatternLinesForDraw() {
    if (_patternLinesDraw) return _patternLinesDraw;
    const src = AIRPORT.PATTERN_LINES || [];
    const out = [];
    src.forEach((l) => {
      if ((l.id === 'NORTH_PATTERN' || l.id === 'SOUTH_PATTERN') && l.points.length === 6) {
        out.push({ ...l, points: l.points.slice(1, 5) });
      } else {
        out.push(l);
      }
    });
    if (!src.some((l) => l.id === 'RWY_03R_EXT')) {
      out.push({ id: 'RWY_03R_EXT', dashed: true, points: [[-(AIRPORT.PAT_X || 3404), 0], [-1875, 0]] });
      out.push({ id: 'RWY_21L_EXT', dashed: true, points: [[1875, 0], [(AIRPORT.PAT_X || 3404), 0]] });
    }
    _patternLinesDraw = out;
    return out;
  }

  // BATURATC-GIZLI: Radar ekranında çizilmeyen / tıklanamayan gereksiz hava noktaları.
  // Noktalar motorda durur (trafik rotaları bozulmaz); sadece ekranda gizlenir.
  const HIDDEN_AIR_IDS = new Set([
    'NP_E_MID1', 'NP_E_MID2', 'SP_E_MID1', 'SP_E_MID2',
    'F03L_OUTER',
    // 5 NM çemberi yanındaki ve 5-10 NM arası fazla noktalar
    'W_03R_5NM__IFR_03R_3NM_1', 'W_03L_5NM__IFR_03L_3NM_1', 'E_21L_5NM__IFR_21L_3NM_1', 'E_21R_5NM__IFR_21R_3NM_1'
  ]);
  // Kullanıcının işaretlediği, görünmesi gerekmeyen yer ara noktaları (sadece çizim/seçimden gizlenir; rota mantığı etkilenmez)
  const HIDDEN_GROUND_IDS = new Set([
    'A_AC__K2_MID_1', 'A_AC__K2_MID_2', 'A_K2__K2_MID_1', 'A_K2__K2_MID_2', 'K2_MID__AC_DON_1', 'K2_MID__B2_MID_1', 'K2_MID__B2_MID_2', 'B2_MID__PB3_1', 'B2_MID__PB3_2', 'AC_DON__PB22_1', 'AC_DON__PB22_2', 'K2_MID__AC_DON_2',
    // AB / AC yeni ara noktaları
    'A_C1__A_AC_1', 'A_C1__A_AC_2', 'A_AC__A_K2_1', 'A_AC__A_K2_2', 
    // Radar hareket noktaları: aşağıdakiler yalnızca görünmez/tıklanamaz; uçak fiziği ve rotalar etkilenmez
    'R03L_THR__R03L_TDZ_2', 'R03L_TDZ', 'R03L_TDZ__R03L_E_1',
    'R03L_E__R03L_D_1', 'R03L_D__R03L_C_1', 'R03L_C__R03L_B_1',
    'R03L_B__R03L_F_1', 'R03L_F__R21R_TDZ_1', 'R03L_F__R21R_TDZ_2',
    'R21R_TDZ', 'R03R_THR__R03R_TDZ_2', 'R03R_TDZ',
    'R03R_TDZ__R03R_E_1', 'R03R_E__R03R_D1_2', 'R03R_D1__R03R_D_1',
    'R03R_MID', 'R03R_F', 'R03R_F__R21L_TDZ_1',
    'R03R_F__R21L_TDZ_2', 'R21L_TDZ', 'R21L_TDZ__R21L_THR_1',
    'A_A2__A_W1_2', 'A_W1', 'A_W1__A_E1_1',
    'A_D1__A_W2_2', 'A_W2__A_V_1', 'A_K2__A_MID_2',
    'A_MID__A_K1_1', 'A_B1__A_E_1_2', 'A_E_1',
    'A_E_1__A_E_2_1', 'A_E_1__A_E_2_2', 'A_E_2',
    'A3_ENT__A_A2_1', 'A3_ENT__A_A2_2', 'N5_3B',
    'N5_3', 'N5_2B', 'N5_2',
    'PB101',
    'PB110',
    'B2_MID__PB2_2',
    'R03R_F__TWY_F_MID_1',
    'A_CRV__TWY_A1_S_2',
    'A_CRV__TWY_A1_S_1',
    'D2_ENT',
    'A_B1__B2R_MID_1',
    'A_B1__B2R_MID_2',
    'A_B1__TWY_B1_S_1',
    'A_B1__TWY_B1_S_2',
    'A_C1__TWY_C1_2',
    'A_D1__TWY_D1_2',
    'A_E1__TWY_E1_2',
    'A_E_2__A_E_3_1',
    'A_E_2__A_E_3_2',
    'A_E_3__A_CRV_1',
    'A_E_3__A_CRV_2',
    'A_K1__K1_MID_1',
    'A_K1__K1_MID_2',
    'A_V__TWY_V2_1',
    'A_V__TWY_V2_2',
    'B2R_MID__PB15_1',
    'B2R_MID__PB15_2',
    'D2_ENT__A_D1_1',
    'D2_ENT__A_D1_2',
    'E2_ENT__A_E1_1',
    'E2_ENT__A_E1_2',
    'K1_MID__PB18_1',
    'K1_MID__PB18_2',
    'K2_MID__PB22_1',
    'K2_MID__PB22_2',
    'N5_1B__N5_1_1',
    'N5_1B__N5_1_2',
    'N5_1__R21R_THR_2',
    'N5_2B__N5_2_1',
    'N5_2B__N5_2_2',
    'N5_2__N5_1B_1',
    'N5_2__N5_1B_2',
    'N5_3B__N5_3_1',
    'N5_3B__N5_3_2',
    'N5_3__N5_2B_1',
    'N5_3__N5_2B_2',
    'N5_4__N5_3B_1',
    'N5_4__N5_3B_2',
    'R03R_B__TWY_B_MID_1',
    'R03R_C__TWY_C_MID_1',
    'R03R_D__TWY_D_MID_1',
    'R03R_E__TWY_E_MID_1',
    'R03R_THR__TWY_A2_N_1',
    'R21L_THR__TWY_A1_N_1',
    'TWY_A1_N__R21R_THR_2',
    'TWY_A1_S2__R21L_THR_1',
    'TWY_A1_S2__R21L_THR_2',
    'TWY_A2_N__R03L_THR_2',
    'TWY_A2_S__R03R_THR_2',
    'TWY_B1_N__R03R_B_1',
    'TWY_B1_N__R03R_B_2',
    'TWY_B1_S__TWY_B1_1',
    'TWY_B1_S__TWY_B1_2',
    'TWY_B1__TWY_B1_N_1',
    'TWY_B1__TWY_B1_N_2',
    'TWY_B_MID__R03L_B_2',
    'TWY_C1__R03R_C_2',
    'TWY_C_MID__R03L_C_2',
    'TWY_D1__R03R_D1_2',
    'TWY_D_MID__R03L_D_2',
    'TWY_E1__R03R_E_2',
    'TWY_E_MID__R03L_E_2',
    'TWY_F_MID__R03L_F_2',
    'TWY_V1__R03R_V_2',
    'TWY_V2__TWY_V1_1',
    'TWY_V2__TWY_V1_2'
  ]);
  // "03L/21R noktalarını gizle" açıkken bunlar da gizlenir (pist ve iki pist arası bağlantılar)
  const HIDE_03L21R_GROUND_IDS = new Set([
    'R03L_THR__R03L_TDZ_1', 'R03L_TDZ__R03L_E_2', 'R03L_E', 'R03L_E__R03L_D_2', 'R03L_D', 'R03L_D__R03L_C_2', 'R03L_C', 'R03L_C__R03L_B_2', 'R03L_B', 'R03L_B__R03L_F_2', 'R03L_F', 'R21R_TDZ__R21R_THR_1', 'R21R_TDZ__R21R_THR_2', 'N5_1__R21R_THR_1',
    'TWY_A2_N__R03L_THR_1', 'TWY_A2_N', 'R03R_THR__TWY_A2_N_2',
    'TWY_E_MID__R03L_E_1', 'TWY_E_MID', 'R03R_E__TWY_E_MID_2',
    'TWY_D_MID__R03L_D_1', 'TWY_D_MID', 'R03R_D__TWY_D_MID_2',
    'TWY_C_MID__R03L_C_1', 'TWY_C_MID', 'R03R_C__TWY_C_MID_2',
    'TWY_B_MID__R03L_B_1', 'TWY_B_MID', 'R03R_B__TWY_B_MID_2',
    'TWY_F_MID__R03L_F_1', 'TWY_F_MID', 'R03R_F__TWY_F_MID_2'
  ]);
  function isHiddenGroundDot(wp) {
    if (hide03L21R && wp.type === 'ground' && HIDE_03L21R_GROUND_IDS.has(wp.id)) return true;
    return wp.type === 'ground' && HIDDEN_GROUND_IDS.has(wp.id) && !(!hide03L21R && PATTERN_ZOOM_KEEP_IDS_UPPER.has(wp.id));
  }

  // 03L/21R pisti kullanılmıyorsa: bu pistin hava noktaları ve kesikli eksen çizgileri gizlenir (ATIS panelinden açılıp kapanır).
  let hide03L21R = true;
  try { hide03L21R = localStorage.getItem('baturatc_hide03L21R') !== '0'; } catch (_) { /* yoksay */ }
  const RWY_03L21R_LINE_IDS = new Set(['RWY_03L_21R_EXT', 'RWY_21R_EXT', 'AX_03L_10NM', 'AX_21R_10NM']);

  function isHiddenAirDot(wp) {
    if (wp.type !== 'air') return false;
    if (hide03L21R && /03L|21R/.test(wp.id)) return true;
    if (HIDDEN_AIR_IDS.has(wp.id)) return true;
    // Pist/pattern çerçevesinin içinde kalan ara (küçük) noktalar
    return !!wp.isSubNode && Math.abs(wp.x) <= (AIRPORT.PAT_X || 3404) && Math.abs(wp.y) <= (AIRPORT.PAT_Y || 1460);
  }

  // PATERN zoomunda (ve daha uzakta) pist üzerindeki kırmızı noktalar gizlenir; yalnızca bu 6 nokta yeşil kalır.
  const PATTERN_ZOOM_KEEP_IDS = new Set([
    'R03R_TDZ__R03R_E_2',
    'R03R_D1',
    'R03R_D__R03R_V_2',
    'R03R_C__R03R_MID_2',
    'R03R_MID__R03R_B_1',
    'R03R_B__R03R_F_2'
  ]);
  // 03L/21R pistindeki karşılık gelen yeşil noktalar; "03L/21R noktalarını gizle" kapalıyken 03R/21L gibi davranır
  const PATTERN_ZOOM_KEEP_IDS_UPPER = new Set([
    'R03L_TDZ__R03L_E_2',
    'R03L_E__R03L_D_1',
    'R03L_E__R03L_D_2',
    'R03L_C',
    'R03L_B',
    'R03L_F__R21R_TDZ_1'
  ]);
  PATTERN_ZOOM_KEEP_IDS_UPPER.forEach((id) => PATTERN_ZOOM_KEEP_IDS.add(id));
  let onlyMyStand = true;
  try { onlyMyStand = localStorage.getItem('baturatc_onlyMyStand') !== '0'; } catch (_) { /* yoksay */ }
  let allowKey = '', allowSet = null;
  function apronAllow(sel) {
    if (!onlyMyStand || !sel || !sel.gate || SIM.isGroundVehicleUnit(sel.unitType)) return null;
    const key = `${sel.id}|${sel.gate}|${Math.round(sel.x / 20)}|${Math.round(sel.y / 20)}|${sel.z > 2.5}`;
    if (key === allowKey) return allowSet;
    allowKey = key;
    const st = AIRPORT.WAYPOINT_MAP[`S${String(sel.gate).toUpperCase()}`];
    if (!st) return (allowSet = null);
    allowSet = new Set([st.id, st.pbId]);
    if (!(sel.z > 2.5) && window.TAXI_ROUTE) {
      const r = window.TAXI_ROUTE.findRoute(sel.x, sel.y, sel.headingRad, st.id);
      if (r.all) r.all.forEach((id) => allowSet.add(id));
    }
    return allowSet;
  }
  // Her karede bir kez hesaplanır: seçili uçak havada mı, zoom patern uzaklığında mı?
  function dotContext() {
    const sel = selectedAircraftId ? renderAcMap.get(selectedAircraftId) : null;
    return {
      followMe: !!(sel && sel.unitType === 'FOLLOW_ME'),
      airSel: !!(sel && sel.z > 2.5 && !SIM.isGroundVehicleUnit(sel.unitType)),
      pattern: camera.scale <= (cssW || window.innerWidth) / 7000,
      apronNear: camera.scale >= 0.6,
      allow: apronAllow(sel)
    };
  }
  // 5 NM görünümünün zoom değeri (area5 ön ayarıyla aynı); bundan uzakta sarı pist noktaları gizlenir
  // Patern uzaklığında ve daha uzakta: apron yazıları, park yeri halkaları, pist numaraları, taksi yolu isimleri gizlenir
  function isFarLabelZoom() {
    return camera.scale <= (cssW || window.innerWidth) / 7000;
  }
  function zoom5nm() {
    const w = cssW || window.innerWidth;
    const h = cssH || window.innerHeight - 46;
    return Math.max(camera.minScale, Math.min(w / 22000, h / 20000));
  }
  // Uçak simgesi boyut çarpanı (1.0 = varsayılan). Meydan ve yakını 1.0, patern 8/7, 5 NM 10/7, 10 NM 2.0.
  // Aralarda log-zoom üzerinde yumuşak (smoothstep) geçiş yapılır.
  function aircraftIconK() {
    const w = cssW || window.innerWidth;
    const h = cssH || window.innerHeight - 46;
    const pts = [
      { s: Math.max(camera.minScale, Math.min(w / 43500, h / 43500)), k: 2.0 },      // 10 NM
      { s: Math.max(camera.minScale, Math.min(w / 22000, h / 20000)), k: 10 / 7 },   // 5 NM
      { s: Math.max(camera.minScale, Math.min(w / 8900, h / 3300)), k: 8 / 7 },      // patern
      { s: Math.min(w / 4250, h / 1450), k: 1.0 }                                    // meydan
    ];
    const sc = camera.scale;
    if (sc <= pts[0].s) return pts[0].k;
    if (sc >= pts[3].s) return pts[3].k;
    for (let i = 0; i < 3; i++) {
      const a = pts[i], b = pts[i + 1];
      if (sc <= b.s) {
        const span = Math.log(b.s / a.s);
        if (!(span > 1e-6)) return b.k;
        let t = Math.log(sc / a.s) / span;
        t = t * t * (3 - 2 * t);
        return a.k + (b.k - a.k) * t;
      }
    }
    return 1.0;
  }
  // Patern (downwind vb.) hava noktaları uzaklaşınca üst üste binmesin: ekranda birbirine MIN_PX'ten
  // yakın olanlar seyreltilir. Köşe/uç noktalar (1 ve 9, diğer ana noktalar) önce korunur. Önbellek zoom'a bağlı.
  let crowdCache = { key: '', hidden: new Set() };
  function isAirDotCrowded(wp) {
    if (wp.category !== 'pattern') return false;
    const MIN_PX = 14;
    const key = camera.scale.toFixed(5);
    if (crowdCache.key !== key) {
      const list = AIRPORT.WAYPOINTS.filter((w) => w.type === 'air' && w.category === 'pattern' && !isHiddenAirDot(w));
      const rank = (w) => {
        if (/^(NDW|SDW)_[19]$/.test(w.id)) return 0; // patern köşeleri her zaman önce korunur
        if (w.isSubNode) return 3;
        return /^(NDW|SDW)_[2-8]$/.test(w.id) ? 2 : 1;
      };
      list.sort((a, b) => rank(a) - rank(b));
      const kept = [];
      const hidden = new Set();
      for (const w of list) {
        const px = w.x * camera.scale, py = w.y * camera.scale;
        let ok = true;
        for (const k of kept) {
          if (Math.hypot(px - k.px, py - k.py) < MIN_PX) { ok = false; break; }
        }
        if (ok) kept.push({ px, py }); else hidden.add(w.id);
      }
      crowdCache = { key, hidden };
    }
    return crowdCache.hidden.has(wp.id);
  }
  function isDotSuppressedByContext(wp, dc) {
    // Patern uzaklığında ve daha uzakta mavi hava noktaları da gizlenir
    if (wp.type === 'air') return isAirDotCrowded(wp); // patern hava noktaları yalnızca birbirine çok yaklaşınca seyreltilir
    if (wp.type !== 'ground') return false;
    // Follow Me seçiliyken yalnızca 4 pist başı (THR) noktası
    if (dc.followMe) return !/^R(03|21)[LR]_THR$/.test(wp.id);
    if (dc.allow && (wp.category === 'stand' || wp.category === 'apron') && !dc.allow.has(wp.id) && !/K2_MID|B2_MID|AC_DON/.test(wp.id)) return true;
    if (PATTERN_ZOOM_KEEP_IDS.has(wp.id) && camera.scale < zoom5nm()) return true;
    // Havadaki (inişe gelen) uçak seçiliyken: inene kadar yalnızca pistteki pembe noktalar görünür;
    // aprona yaklaşınca (apronNear) yalnızca park pozisyonu noktaları da açılır.
    if (dc.airSel) {
      if (wp.category === 'stand') return !dc.apronNear;
      if (!PATTERN_ZOOM_KEEP_IDS.has(wp.id)) return true;
      if (hide03L21R && PATTERN_ZOOM_KEEP_IDS_UPPER.has(wp.id)) return true;
      return false;
    }
    // Patern uzaklığında ve daha uzakta: pist üstündeki yeşil noktalar hariç tüm yer noktaları gizli (uçak seçili olsun olmasın)
    if (dc.pattern) {
      if (!PATTERN_ZOOM_KEEP_IDS.has(wp.id)) return true;
      if (hide03L21R && PATTERN_ZOOM_KEEP_IDS_UPPER.has(wp.id)) return true;
    }
    return false;
  }

  function findHitWaypoint(mx, my, isTouch) {
    let bestWp = null;
    let bestDist = isTouch ? 26 : 17;
    const dcHit = dotContext();
    for (const wp of AIRPORT.WAYPOINTS) {
      if (wp.type === 'ground' && !layers.groundNodes) continue;
      if (wp.type === 'air' && !layers.airNodes) continue;
      if (isHiddenAirDot(wp) || isHiddenGroundDot(wp)) continue;
      if (isDotSuppressedByContext(wp, dcHit) && draftRoute.indexOf(wp.id) < 0) continue;
      const p = worldToScreen(wp.x, wp.y);
      const d = Math.hypot(mx - p.sx, my - p.sy);
      if (d < bestDist) {
        bestDist = d;
        bestWp = wp;
      }
    }
    return bestWp;
  }

  function updateHoverTarget(mx, my) {
    if (mx < 0 || my < 0 || mx > cssW || my > cssH) return;
    if (VIEW_ONLY) return;
    if (placingConstrMode) {
      canvas.style.cursor = 'copy';
      hoverNodeBadge.textContent = '🚧 İnşaat Sahası Modu: Kapatmak istediğiniz pist/taksiyolu/apron bölgesine tıklayın';
      return;
    }
    if (placingPuddleMode) {
      canvas.style.cursor = 'copy';
      hoverNodeBadge.textContent = '💧 Su Birikintisi Ekleme Modu: Pist veya taksi yolunda istediğiniz yere tıklayın';
      return;
    }
    hoveredAircraftId = findHitAircraft(mx, my, false);
    hoveredWaypoint = hoveredAircraftId ? null : findHitWaypoint(mx, my, false);

    if (hoveredAircraftId) {
      const ac = renderAcMap.get(hoveredAircraftId);
      const onTag = !!findHitTagBox(mx, my);
      canvas.style.cursor = onTag ? 'move' : 'pointer';
      hoverNodeBadge.textContent = `${ac.callsign} [${ac.aircraftType}] • ${icaoTxt(ac.origin)}➔${icaoTxt(ac.dest)} • ${ac.speedKt} KT${onTag ? ' (Etiketi sürükle / Çift tıkla sıfırla)' : ''}`;
    } else if (hoveredWaypoint) {
      canvas.style.cursor = 'pointer';
      hoverNodeBadge.textContent = selectedAircraftId
        ? 'Rota Modu: Noktalara tıklayın | Serbest yer noktası: Shift+Sol Tık | Kapat: Boşluğa tıkla'
        : 'Uçak veya yer aracına tıklayın (10 NM yaklaşmaları görmek için 10 NM SAHA seçin)';
    } else {
      canvas.style.cursor = 'crosshair';
      hoverNodeBadge.textContent = selectedAircraftId
        ? 'Rota Modu: Noktalara tıklayın | Serbest yer noktası: Shift+Sol Tık | Kapat: Boşluğa tıkla'
        : 'Uçak veya yer aracına tıklayın (10 NM yaklaşmaları görmek için 10 NM SAHA seçin)';
    }
  }

  function handleRadarClick(mx, my, isTouch, shiftKey) {
    if (placingConstrMode) {
      const w = screenToWorld(mx, my);
      const szParts = (document.getElementById('selConstrSize').value || '95x44').split('x');
      const len = Number(szParts[0]) || 95;
      const wid = Number(szParts[1]) || 44;
      const ang = Number(document.getElementById('selConstrAngle').value) || 0;
      sendNet({ type: 'ADD_CONSTRUCTION_ZONE', x: w.wx, y: w.wy, length: len, width: wid, angleRad: ang });
      showToast(`🚧 İnşaat sahası kapatıldı (${len}×${wid}m) — Kamyon, buldozer ve kepçe çalışıyor!`);
      return;
    }
    if (placingPuddleMode) {
      const w = screenToWorld(mx, my);
      const radius = Number(document.getElementById('selPuddleRadius').value) || 32;
      sendNet({ type: 'ADD_PUDDLE', x: w.wx, y: w.wy, radius });
      showToast('💧 Su birikintisi eklendi.');
      return;
    }

    if (pickingSpawnPoint) {
      const wp = findHitWaypoint(mx, my, isTouch);
      if (wp && spawnAfterPick && wp.type === 'air' && SIM.isGroundVehicleUnit(selectedSpawnMode)) {
        showToast('Bu araç için yer noktası seç.', true);
        return;
      }
      if (wp) {
        spSelect.value = wp.id;
        refreshSpawnAutoFields();
        pickingSpawnPoint = false;
        spawnPickBanner.classList.add('hidden');
        if (spawnAfterPick) {
          spawnAfterPick = false;
          spawnAtSelectedPoint();
          return;
        }
        document.getElementById('spawnDrawer').classList.remove('hidden');
        showToast(`Doğuş noktası seçildi: ${wp.label} (${document.getElementById('spOrigin').value} ➔ ${document.getElementById('spDest').value})`);
      }
      return;
    }

    const hitWp = findHitWaypoint(mx, my, isTouch);
    let hitAcId = findHitAircraft(mx, my, isTouch);
    if (hitAcId && focusLocked(hitAcId)) {
      hitAcId = null;
      if (!hitWp) return; // dokunulmaz uçak: hiçbir şey yapma, seçim kalsın
    }

    if (VIEW_ONLY) {
      if (hitAcId) selectAircraft(hitAcId);
      else deselectAircraft();
      return;
    }

    if (selectedAircraftId && shiftKey && !hitWp) {
      const w = screenToWorld(mx, my);
      draftRoute.push({
        id: `FREE_${Date.now() % 10000}`,
        label: `YER(${Math.round(w.wx)},${Math.round(w.wy)})`,
        x: Math.round(w.wx),
        y: Math.round(w.wy),
        z: 0,
        type: 'ground'
      });
      syncSelectedAircraftPanel(true);
      return;
    }

    if (autoRouteMode && selectedAircraftId && hitWp && (!hitAcId || hitAcId === selectedAircraftId)) {
      applyAutoRoute(hitWp.id);
      return;
    }

    if (selectedAircraftId && hitWp && (!hitAcId || hitAcId === selectedAircraftId)) {
      if (draftRoute[draftRoute.length - 1] !== hitWp.id) {
        draftRoute.push(hitWp.id);
        syncSelectedAircraftPanel(true);
      }
      return;
    }

    if (hitAcId) {
      selectAircraft(hitAcId);
      return;
    }

    deselectAircraft();
  }


  // ---------- ODAK MODU ----------
  var focusMode = false;
  const btnFocusMode = document.getElementById('btnFocusMode');
  function setFocusMode(on) {
    focusMode = !!on;
    if (btnFocusMode) btnFocusMode.checked = focusMode;
    document.getElementById('btnDeselectAc').style.display = focusMode ? 'none' : '';
    try { localStorage.setItem('baturatc_focus', focusMode ? '1' : '0'); } catch (_) { /* yoksay */ }
  }
  try { setFocusMode(localStorage.getItem('baturatc_focus') === '1'); } catch (_) { /* yoksay */ }

  // ---------- STABİL MODU: seçili uçağı ekranın ortasında tutar ve takip eder ----------
  var stabilMode = false;
  const chkStabilMode = document.getElementById('chkStabilMode');
  function setStabilMode(on) {
    stabilMode = !!on;
    if (chkStabilMode) chkStabilMode.checked = stabilMode;
    try { localStorage.setItem('baturatc_stabil', stabilMode ? '1' : '0'); } catch (_) { /* yoksay */ }
  }
  try { setStabilMode(localStorage.getItem('baturatc_stabil') === '1'); } catch (_) { /* yoksay */ }
  if (chkStabilMode) chkStabilMode.addEventListener('change', () => setStabilMode(chkStabilMode.checked));
  if (btnFocusMode) btnFocusMode.addEventListener('change', () => setFocusMode(btnFocusMode.checked));

  // ---------- TAXIWAY ADLARI ----------
  var showTwyNames = true;
  const btnTwyNames = document.getElementById('btnTwyNames');
  try { showTwyNames = localStorage.getItem('baturatc_twyNames') !== '0'; } catch (_) { /* yoksay */ }
  function syncTwyBtn() { if (btnTwyNames) btnTwyNames.checked = showTwyNames; }
  syncTwyBtn();
  if (btnTwyNames) {
    btnTwyNames.addEventListener('change', () => {
      showTwyNames = btnTwyNames.checked;
      syncTwyBtn();
      try { localStorage.setItem('baturatc_twyNames', showTwyNames ? '1' : '0'); } catch (_) { /* yoksay */ }
    });
  }

  // ---------- PANEL SAYDAMLIĞI ----------
  const inpPanelAlpha = document.getElementById('inpPanelAlpha');
  function applyPanelAlpha(v) {
    v = Math.min(100, Math.max(25, Number(v) || 97));
    document.documentElement.style.setProperty('--panel-a', (v / 100).toFixed(2));
    document.documentElement.classList.toggle('panel-clear', v < 85);
    if (inpPanelAlpha) inpPanelAlpha.value = v;
    return v;
  }
  try {
    const savedA = localStorage.getItem('baturatc_panelAlpha');
    if (savedA) applyPanelAlpha(savedA);
  } catch (_) { /* yoksay */ }
  if (inpPanelAlpha) {
    inpPanelAlpha.addEventListener('input', () => {
      const v = applyPanelAlpha(inpPanelAlpha.value);
      try { localStorage.setItem('baturatc_panelAlpha', String(v)); } catch (_) { /* yoksay */ }
    });
  }

  // ---------- TUŞ ATAMA ----------
  const KEY_ACTIONS = {
    pause: 'Duraklat / devam', speed1: 'Hız 1x', speed2: 'Hız 2x', speed4: 'Hız 4x', 
    speed6: 'Hız 6x', speed8: 'Hız 8x', 
    taxi: 'TAXI', fly: 'FLY', hold: 'HOLD', teleport: 'IŞINLA', kill: 'Uçağı kaldır (KILL)',
    pas: 'PAS', extend: 'EXTD', otg: 'OTG', undoStep: 'Geri al (adım adım)', focus: 'Odak modu', twyNames: 'Taxiway adları', acList: 'Uçak listesi', cleanScreen: 'Temiz ekran'
  };
  const KEY_DEFAULTS = {
    pause: 'Space', speed1: 'Digit1', speed2: 'Digit2', speed4: 'Digit4', 
    speed6: 'Digit6', speed8: 'Digit8', 
    taxi: 'KeyT', fly: 'KeyF', hold: 'KeyH', teleport: 'KeyG', kill: 'Delete',
    undoStep: 'KeyZ', focus: 'KeyI', pas: 'KeyP', extend: 'KeyE', otg: 'KeyO', twyNames: 'KeyN', acList: 'Tab', cleanScreen: 'KeyV'
  };
  const KEY_RESERVED = new Set(['Escape', 'Backspace', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight']);
  var keyBinds = Object.assign({}, KEY_DEFAULTS);
  try {
    const sk = JSON.parse(localStorage.getItem('baturatc_keys') || 'null');
    if (sk && typeof sk === 'object') {
      if (!sk.otg && sk.focus === 'KeyO') delete sk.focus; // O artık OTG
      Object.keys(KEY_DEFAULTS).forEach((a) => { if (typeof sk[a] === 'string' && sk[a]) keyBinds[a] = sk[a]; });
    }
    // Bir kereye mahsus: PAS = P, OTG = O (eski kayıtlı atamaların üstüne)
    if (!localStorage.getItem('baturatc_keys_po')) {
      Object.keys(keyBinds).forEach((a) => { if (keyBinds[a] === 'KeyP' || keyBinds[a] === 'KeyO') keyBinds[a] = KEY_DEFAULTS[a]; });
      keyBinds.pas = 'KeyP';
      keyBinds.otg = 'KeyO';
      localStorage.setItem('baturatc_keys', JSON.stringify(keyBinds));
      localStorage.setItem('baturatc_keys_po', '1');
    }
  } catch (_) { /* yoksay */ }

  function matchKey(e, action) {
    const b = keyBinds[action];
    if (!b) return false;
    if (e.code === b) return true;
    return /^Digit\d$/.test(b) && e.code === 'Numpad' + b.slice(5);
  }
  function keyLabel(code) {
    if (code === 'Delete') return 'DEL';
    return String(code).replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
  }
  const CMD_KEY_ACTION = { TAXI: 'taxi', FLY: 'fly', HOLD: 'hold', TELEPORT: 'teleport', GOAROUND: 'pas', EXTEND: 'extend', OTG: 'otg' };
  function refreshCmdKeyLabels() {
    Object.entries(CMD_KEY_ACTION).forEach(([cmd, act]) => {
      const el = document.querySelector('.cmd-btn[data-cmd="' + cmd + '"] .cmd-key');
      if (el) el.textContent = keyLabel(keyBinds[act]);
    });
  }
  function saveKeyBinds() {
    try { localStorage.setItem('baturatc_keys', JSON.stringify(keyBinds)); } catch (_) { /* yoksay */ }
    refreshCmdKeyLabels();
  }

  (function initKeyBindUi() {
    const toggle = document.getElementById('btnKeyBinds');
    const list = document.getElementById('keyBindList');
    if (!toggle || !list) return;
    let capture = null;
    function render() {
      list.innerHTML = '';
      Object.keys(KEY_ACTIONS).forEach((act) => {
        const row = document.createElement('div');
        row.className = 'keybind-row';
        const name = document.createElement('span');
        name.textContent = KEY_ACTIONS[act];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = keyLabel(keyBinds[act]);
        btn.addEventListener('click', () => startCapture(act, btn));
        row.appendChild(name);
        row.appendChild(btn);
        list.appendChild(row);
      });
      const rst = document.createElement('button');
      rst.type = 'button';
      rst.className = 'keybind-reset';
      rst.textContent = 'Varsayılana dön';
      rst.addEventListener('click', () => {
        keyBinds = Object.assign({}, KEY_DEFAULTS);
        saveKeyBinds();
        render();
      });
      list.appendChild(rst);
    }
    function stopCapture() {
      window.removeEventListener('keydown', onCapture, true);
      capture = null;
      render();
    }
    function onCapture(e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') { stopCapture(); return; }
      if (KEY_RESERVED.has(e.code) || e.ctrlKey || e.altKey || e.metaKey) return;
      const other = Object.keys(keyBinds).find((a) => a !== capture.action && keyBinds[a] === e.code);
      if (other) {
        showToast('"' + keyLabel(e.code) + '" zaten "' + KEY_ACTIONS[other] + '" için atanmış.', true);
        return;
      }
      keyBinds[capture.action] = e.code;
      saveKeyBinds();
      stopCapture();
    }
    function startCapture(act, btn) {
      if (capture) window.removeEventListener('keydown', onCapture, true);
      render();
      const rows = list.querySelectorAll('.keybind-row button');
      const idx = Object.keys(KEY_ACTIONS).indexOf(act);
      if (rows[idx]) { rows[idx].textContent = 'Tuşa bas…'; rows[idx].classList.add('listening'); }
      capture = { action: act };
      window.addEventListener('keydown', onCapture, true);
    }
    toggle.addEventListener('click', () => {
      list.classList.toggle('hidden');
      if (list.classList.contains('hidden') && capture) stopCapture();
      else render();
    });
    render();
    refreshCmdKeyLabels();
  })();

  window.addEventListener('keydown', (e) => {
    // TAB: uçak listesini aç / kapat
    if (matchKey(e, 'acList') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      const t = e.target;
      const inField = t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable;
      if (!inField || (t.id === 'acListSearch' && e.key === 'Tab')) {
        e.preventDefault();
        document.getElementById('btnToggleAcList').click();
        return;
      }
    }
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;
    // W A S D / yön tuşları: seçili uçağın burnunu çevir ve olduğu yerde durdur
    const headingDir = { KeyW: 'UP', ArrowUp: 'UP', KeyS: 'DOWN', ArrowDown: 'DOWN', KeyA: 'LEFT', ArrowLeft: 'LEFT', KeyD: 'RIGHT', ArrowRight: 'RIGHT' }[e.code];
    if (headingDir && selectedAircraftId && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      draftRoute.length = 0;
      sendNet({ type: 'SET_HEADING_STOP', id: selectedAircraftId, dir: headingDir });
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && matchKey(e, 'cleanScreen')) {
      e.preventDefault();
      if (!e.repeat) { document.body.classList.toggle('clean-screen'); resizeCanvas(); }
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && matchKey(e, 'twyNames')) {
      e.preventDefault();
      if (btnTwyNames) btnTwyNames.click();
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && matchKey(e, 'focus')) {
      e.preventDefault();
      setFocusMode(!focusMode);
      return;
    }
    if (e.key === 'Escape') {
      if (placingPuddleMode || placingConstrMode || pickingSpawnPoint) {
        exitSpecialPickModes();
      } else if (!focusMode) {
        deselectAircraft();
      }
    } else if (e.key === 'Backspace' && selectedAircraftId && draftRoute.length > 0) {
      e.preventDefault();
      draftRoute.pop();
      syncSelectedAircraftPanel(true);
    } else if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && matchKey(e, 'pause')) {
      // SPACE: simülasyonu duraklat / devam ettir
      e.preventDefault();
      document.getElementById('btnPause').click();
    } else if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && [1, 2, 4, 6, 8].some((n) => matchKey(e, 'speed' + n))) {
      // 1, 2, 4, 6, 8: simülasyon hızı
      e.preventDefault();
      setSimSpeed([1, 2, 4, 6, 8].find((n) => matchKey(e, 'speed' + n)));
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ') {
      // CTRL+Z: verilen son komutu geri al
      e.preventDefault();
      sendNet({ type: 'UNDO_COMMAND', id: selectedAircraftId || null });
    } else if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && matchKey(e, 'undoStep')) {
      // Z: tek tek geri al (özel mod -> son nokta -> uçak seçimi)
      e.preventDefault();
      if (placingPuddleMode || placingConstrMode || pickingSpawnPoint) {
        exitSpecialPickModes();
      } else if (selectedAircraftId && draftRoute.length > 0) {
        draftRoute.pop();
        syncSelectedAircraftPanel(true);
      } else if (selectedAircraftId && !focusMode) {
        deselectAircraft();
      }
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && selectedAircraftId) {
      // Komut kısayolları: T = TAXI, F = FLY, H = HOLD
      if (matchKey(e, 'kill')) {
        // DEL: seçili uçağı simülasyondan kaldır (KILL)
        e.preventDefault();
        document.getElementById('btnKillAc').click();
        return;
      }
      let keyCmd = Object.keys(CMD_KEY_ACTION).find((c) => matchKey(e, CMD_KEY_ACTION[c]));
      const selAc = renderAcMap.get(selectedAircraftId);
      if (keyCmd === 'TAXI' && selAc && !SIM.isGroundVehicleUnit(selAc.unitType) && selAc.z > 2.5) keyCmd = 'TOUCHGO';
      if (keyCmd) {
        const btn = document.querySelector('.cmd-btn[data-cmd="' + keyCmd + '"]');
        if (btn && !btn.disabled && btn.offsetParent !== null && btn.style.visibility !== 'hidden') {
          e.preventDefault();
          btn.click();
        }
      }
    }
  });

  function exitSpecialPickModes() {
    pickingSpawnPoint = false;
    placingPuddleMode = false;
    placingConstrMode = false;
    spawnPickBanner.classList.add('hidden');
    document.getElementById('btnPlacePuddleMode').classList.remove('active');
    const bc = document.getElementById('btnPlaceConstrMode');
    if (bc) bc.classList.remove('active');
  }

  // ============================================================================
  // WEATHER, PUDDLES, ATIS & SPAWN AUTO-ICAO / UNIQUE CALLSIGN / 1xxx SQUAWK
  // ============================================================================
  const atisDrawer = document.getElementById('atisDrawer');
  const spawnDrawer = document.getElementById('spawnDrawer');

  const acListDrawer = document.getElementById('acListDrawer');

  const settingsDrawer = document.getElementById('settingsDrawer');
  document.getElementById('btnToggleSettings').addEventListener('click', () => {
    atisDrawer.classList.add('hidden');
    spawnDrawer.classList.add('hidden');
    acListDrawer.classList.add('hidden');
    settingsDrawer.classList.toggle('hidden');
  });
  ['btnToggleAtis', 'btnToggleSpawn', 'btnToggleAcList'].forEach((id) => {
    document.getElementById(id).addEventListener('click', () => settingsDrawer.classList.add('hidden'));
  });

  document.getElementById('btnToggleAtis').addEventListener('click', () => {
    spawnDrawer.classList.add('hidden');
    acListDrawer.classList.add('hidden');
    atisDrawer.classList.toggle('hidden');
  });

  document.getElementById('btnToggleAcList').addEventListener('click', () => {
    atisDrawer.classList.add('hidden');
    spawnDrawer.classList.add('hidden');
    acListDrawer.classList.toggle('hidden');
    if (!acListDrawer.classList.contains('hidden')) renderAcList();
  });

  // ---------- UÇAK / ARAÇ LİSTESİ ----------
  const acListBody = document.getElementById('acListBody');
  const acListSearch = document.getElementById('acListSearch');
  const acListCount = document.getElementById('acListCount');

  // Uçuşun yönü: önce strip kategorisi, yoksa kalkış/varış havalimanından
  function acFlightDir(ac) {
    if (ac.stripCategory === 'DEP') return 'DEP';
    if (ac.stripCategory === 'ARR') return 'ARR';
    const o = String(ac.origin || 'LTAC').toUpperCase();
    const d = String(ac.dest || 'LTAC').toUpperCase();
    if (o === 'LTAC' && d !== 'LTAC') return 'DEP';
    if (d === 'LTAC' && o !== 'LTAC') return 'ARR';
    return '';
  }
  const AC_DIR_ICON = {
    DEP: { ch: '▲', cls: 'dep', tip: 'Kalkış uçuşu' },
    ARR: { ch: '▼', cls: 'arr', tip: 'Varış (iniş) uçuşu' }
  };

  // Meydan kodu -> şehir (liste satırlarında "LTCD-erzincan" biçiminde gösterilir)
  const ICAO_CITY = {
    LTAC: 'Ankara', LTAB: 'Ankara', LTAD: 'Ankara', LTAE: 'Ankara', LTAF: 'Adana', LTAG: 'İncirlik', LTAH: 'Afyon', LTAI: 'Antalya',
    LTAJ: 'Gaziantep', LTAL: 'Kastamonu', LTAN: 'Konya', LTAP: 'Amasya', LTAR: 'Sivas', LTAS: 'Zonguldak', LTAT: 'Malatya',
    LTAU: 'Kayseri', LTAV: 'Çorum', LTAW: 'Tokat', LTAY: 'Denizli', LTAZ: 'Nevşehir', LTBF: 'Balıkesir', LTBG: 'Bandırma',
    LTBH: 'Çanakkale', LTBI: 'Eskişehir', LTBJ: 'İzmir', LTBL: 'İzmir', LTBO: 'Uşak', LTBQ: 'Kocaeli', LTBR: 'Bursa', LTBS: 'Dalaman',
    LTBU: 'Tekirdağ', LTBV: 'Bodrum', LTBX: 'İstanbul', LTBY: 'Eskişehir', LTBZ: 'Kütahya', LTCA: 'Elazığ', LTCB: 'Ordu-Giresun',
    LTCC: 'Diyarbakır', LTCD: 'Erzincan', LTCE: 'Erzurum', LTCF: 'Kars', LTCG: 'Trabzon', LTCH: 'Iğdır', LTCI: 'Van', LTCJ: 'Batman',
    LTCK: 'Muş', LTCL: 'Siirt', LTCM: 'Sinop', LTCN: 'Kahramanmaraş', LTCO: 'Ağrı', LTCP: 'Adıyaman', LTCR: 'Mardin', LTCS: 'Şanlıurfa',
    LTCU: 'Bingöl', LTCV: 'Şırnak', LTCW: 'Hakkari', LTDA: 'Hatay', LTDB: 'Çukurova', LTFC: 'Isparta', LTFD: 'Edremit', LTFE: 'Milas-Bodrum',
    LTFG: 'Gazipaşa-Alanya', LTFH: 'Samsun', LTFJ: 'İstanbul', LTFK: 'Gökçeada', LTFM: 'İstanbul', LTFO: 'Rize-Artvin'
  };
  function icaoCityParts(code) {
    const c = String(code || '').trim().toUpperCase();
    const city = ICAO_CITY[c];
    return { code: c, city: city ? city.toLocaleLowerCase('tr-TR') : '' };
  }
  function icaoWithCity(code) {
    const p = icaoCityParts(code);
    return p.city ? `${p.code}-${p.city}` : p.code;
  }

  // Tablo sütunları: meydan kodu | şehir | stand (araçlarda yalnızca Follow Me pistteyse pist adı)
  function acRowInfo(ac, dir) {
    if (SIM.isGroundVehicleUnit(ac.unitType)) {
      if (ac.unitType !== 'FOLLOW_ME') return { code: '', city: '', sn: '', span: '' };
      for (const rwy of AIRPORT.RUNWAYS) {
        const half = rwy.width / 2 + 6;
        if (Math.abs(ac.y - rwy.y) <= half && ac.x >= rwy.xStart && ac.x <= rwy.xEnd) return { code: '', city: '', sn: '', span: `PİST ${rwy.id}` };
      }
      return { code: '', city: '', sn: '', span: '' };
    }
    const o = String(ac.origin || '').toUpperCase();
    const d = String(ac.dest || '').toUpperCase();
    let other = d;
    if (dir === 'ARR') other = o;
    else if (dir !== 'DEP') other = (o && o !== 'LTAC') ? o : d;
    const p = icaoCityParts(other);
    return { code: p.code, city: p.city, sn: (ac.gate && ac.gate !== '-') ? `SN : ${ac.gate}` : '', span: '' };
  }

  function acGroupKey(ac) {
    if (SIM.isGroundVehicleUnit(ac.unitType)) return 'veh';
    return ac.z > 2.5 ? 'air' : 'ground';
  }

  const AC_GROUPS = [
    { key: 'air', title: 'HAVADA' },
    { key: 'ground', title: 'YERDE' },
    { key: 'veh', title: 'FOLLOW ME & ARAÇ' }
  ];
  const acGroupEls = {};
  const acGroupCollapsed = {};
  AC_GROUPS.forEach((g) => {
    const wrap = document.createElement('div');
    wrap.className = 'ac-grp';
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'ac-grp-head';
    const body = document.createElement('div');
    body.className = 'ac-grp-body';
    head.addEventListener('click', () => { acGroupCollapsed[g.key] = !acGroupCollapsed[g.key]; renderAcList(); });
    wrap.append(head, body);
    acListBody.appendChild(wrap);
    acGroupEls[g.key] = { wrap, head, body };
  });
  const acListEmpty = document.createElement('div');
  acListEmpty.className = 'ac-list-empty';
  acListEmpty.style.display = 'none';
  acListBody.appendChild(acListEmpty);

  const acListRows = new Map(); // id -> { row, dir, cs, type, state }

  function getAcListRow(id) {
    let e = acListRows.get(id);
    if (e) return e;
    const row = document.createElement('button');
    row.type = 'button';
    const dir = document.createElement('span');
    dir.className = 'ac-row-dir';
    const cs = document.createElement('span');
    cs.className = 'ac-row-cs';
    const type = document.createElement('span');
    type.className = 'ac-row-type';
    const code = document.createElement('span');
    code.className = 'ac-row-code';
    const city = document.createElement('span');
    city.className = 'ac-row-city';
    const sn = document.createElement('span');
    sn.className = 'ac-row-sn';
    const span = document.createElement('span');
    span.className = 'ac-row-span';
    row.append(dir, cs, type, code, city, sn, span);
    row.addEventListener('click', () => {
      const cur = renderAcMap.get(id);
      if (!cur) return;
      selectAircraft(id);
      camera.x = cur.x;
      camera.y = cur.y;
    });
    e = { row, dir, cs, type, code, city, sn, span };
    acListRows.set(id, e);
    return e;
  }

  function setText(el, txt) { if (el.textContent !== txt) el.textContent = txt; }

  // Satırları yerinde günceller (dokunuş sırasında DOM yenilenip tıklama kaçmasın diye)
  function renderAcList() {
    if (acListDrawer.classList.contains('hidden')) return;
    const q = acListSearch.value.trim().toUpperCase();
    const list = Array.from(renderAcMap.values())
      .filter((ac) => !q || String(ac.callsign || '').toUpperCase().includes(q))
      .sort((a, b) => cmpEta(a, b) || String(a.callsign || '').localeCompare(String(b.callsign || '')));

    const buckets = { air: [], ground: [], veh: [] };
    list.forEach((ac) => buckets[acGroupKey(ac)].push(ac));

    const keep = new Set();
    AC_GROUPS.forEach((g) => {
      const els = acGroupEls[g.key];
      const items = buckets[g.key];
      const collapsed = !!acGroupCollapsed[g.key];
      els.wrap.style.display = items.length ? '' : 'none';
      setText(els.head, `${collapsed ? '▸' : '▾'} ${g.title} (${items.length})`);
      els.body.style.display = collapsed ? 'none' : '';
      items.forEach((ac, i) => {
        keep.add(ac.id);
        const e = getAcListRow(ac.id);
        const isVeh = g.key === 'veh';
        const dir = isVeh ? null : AC_DIR_ICON[acFlightDir(ac)];
        e.row.className = 'ac-row' + (ac.id === selectedAircraftId ? ' selected' : '');
        e.row.title = isVeh
          ? `${ac.callsign || ''} • ${ac.unitType || 'Araç'}`
          : `${ac.callsign || ''} • ${ac.aircraftType || '-'} • ${icaoWithCity(ac.origin)} ➔ ${icaoWithCity(ac.dest)} • Gate ${ac.gate || '-'} • ${Math.round(ac.speedKt || 0)} kt${dir ? ' • ' + dir.tip : ''}`;
        e.dir.title = dir ? dir.tip : '';
        e.dir.className = 'ac-row-dir' + (dir ? ' ' + dir.cls : '');
        setText(e.dir, isVeh ? '🚜' : (dir ? dir.ch : '·'));
        setText(e.cs, ac.callsign || '—');
        setText(e.type, isVeh ? '' : (ac.aircraftType || ''));
        const inf = acRowInfo(ac, isVeh ? '' : acFlightDir(ac));
        setText(e.code, inf.code);
        setText(e.city, inf.city);
        setText(e.sn, inf.sn);
        setText(e.span, inf.span);
        e.row.classList.toggle('has-span', !!inf.span);
        if (els.body.children[i] !== e.row) els.body.insertBefore(e.row, els.body.children[i] || null);
      });
    });
    acListRows.forEach((e, id) => {
      if (!keep.has(id)) { e.row.remove(); if (!renderAcMap.has(id)) acListRows.delete(id); }
    });
    if (!list.length) {
      acListEmpty.textContent = q ? 'Eşleşen çağrı işareti yok.' : 'Şu an trafik yok.';
      acListEmpty.style.display = '';
    } else {
      acListEmpty.style.display = 'none';
    }
  }
  acListSearch.addEventListener('input', renderAcList);
  setInterval(() => {
    acListCount.textContent = String(renderAcMap.size);
    renderAcList();
  }, 700);

  document.getElementById('btnToggleSpawn').addEventListener('click', () => {
    atisDrawer.classList.add('hidden');
    acListDrawer.classList.add('hidden');
    spawnDrawer.classList.toggle('hidden');
    if (!spawnDrawer.classList.contains('hidden')) {
      refreshSpawnAutoFields();
    }
  });

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.add('hidden'));
  });

  document.querySelectorAll('.wx-btn[data-wx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wx = btn.dataset.wx;
      sendNet({ type: 'SET_WEATHER', precip: wx });
      showToast(wx === 'RAIN' ? '🌧 Yağmur başlatıldı.' : wx === 'SNOW' ? '❄ Kar yağışı başlatıldı.' : '☀ Yağış durduruldu.');
    });
  });

  document.getElementById('btnToggleWetGround').addEventListener('click', () => {
    const nextWet = !(serverState.weather && serverState.weather.wetGround);
    sendNet({ type: 'SET_WEATHER', wetGround: nextWet });
    showToast(nextWet ? '💧 Zemin ISLAK yapıldı (3D Kulede fiziksel ıslaklık aktif).' : '☀ Zemin KURU yapıldı.');
  });

  document.getElementById('btnToggleReflections').addEventListener('click', () => {
    const curRefl = serverState.weather && typeof serverState.weather.reflectionsOn === 'boolean' ? serverState.weather.reflectionsOn : true;
    const nextRefl = !curRefl;
    sendNet({ type: 'SET_WEATHER', reflectionsOn: nextRefl });
    showToast(nextRefl ? '✨ Islak zemin yansımaları AÇILDI.' : '🚫 Islak zemin yansımaları KAPATILDI.');
  });

  document.getElementById('btnPlaceConstrMode').addEventListener('click', function () {
    placingConstrMode = !placingConstrMode;
    placingPuddleMode = false;
    pickingSpawnPoint = false;
    document.getElementById('btnPlacePuddleMode').classList.remove('active');
    this.classList.toggle('active', placingConstrMode);
    if (placingConstrMode) {
      atisDrawer.classList.add('hidden');
      pickBannerText.textContent = '🚧 İnşaat Sahası Modu: Kapatmak istediğiniz pist, taksiyolu veya aprona tıklayın';
      spawnPickBanner.classList.remove('hidden');
    } else {
      spawnPickBanner.classList.add('hidden');
    }
  });

  var showIlsLines = true;
  var showRangeRings = true;
  try { showIlsLines = localStorage.getItem('baturatc_ils') !== '0'; } catch (_) { /* yoksay */ }
  try { showRangeRings = localStorage.getItem('baturatc_rings') !== '0'; } catch (_) { /* yoksay */ }
  (function initIlsRings() {
    const bind = (id, get, set, key) => {
      const chk = document.getElementById(id);
      if (!chk) return;
      chk.checked = get();
      chk.addEventListener('change', () => {
        set(chk.checked);
        try { localStorage.setItem(key, chk.checked ? '1' : '0'); } catch (_) { /* yoksay */ }
      });
    };
    bind('chkIlsLines', () => showIlsLines, (v) => { showIlsLines = v; }, 'baturatc_ils');
    bind('chkRangeRings', () => showRangeRings, (v) => { showRangeRings = v; }, 'baturatc_rings');
  })();

  if (chkAutoTaxiStop) {
    chkAutoTaxiStop.checked = autoStopWanted;
    chkAutoTaxiStop.addEventListener('change', () => {
      autoStopWanted = chkAutoTaxiStop.checked;
      try { localStorage.setItem('baturatc_autoStop', autoStopWanted ? '1' : '0'); } catch (_) { /* yoksay */ }
      sendNet({ type: 'SIM_CONTROL', autoTaxiYield: autoStopWanted });
    });
  }

  let radarBg = '#1e2425';
  try { radarBg = localStorage.getItem('baturatc_bg2') || radarBg; } catch (_) { /* yoksay */ }
  (function initRadarBg() {
    const inp = document.getElementById('inpRadarBg');
    if (!inp) return;
    const mark = () => document.querySelectorAll('[data-bg]').forEach((b) => { b.style.borderColor = b.dataset.bg === radarBg ? '#e6edf5' : '#3a444a'; });
    const set = (v) => {
      radarBg = inp.value = v;
      mark();
      try { localStorage.setItem('baturatc_bg2', v); } catch (_) { /* yoksay */ }
    };
    inp.value = radarBg;
    mark();
    document.querySelectorAll('[data-bg]').forEach((b) => b.addEventListener('click', () => set(b.dataset.bg)));
  })();

  let gridBgOn = false;
  try { gridBgOn = localStorage.getItem('baturatc_gridBg') === '1'; } catch (_) { /* yoksay */ }
  (function initGridBg() {
    const chk = document.getElementById('chkGridBg');
    if (!chk) return;
    chk.checked = gridBgOn;
    chk.addEventListener('change', () => {
      gridBgOn = chk.checked;
      try { localStorage.setItem('baturatc_gridBg', gridBgOn ? '1' : '0'); } catch (_) { /* yoksay */ }
    });
  })();

  (function initHide03L21R() {
    const mine = document.getElementById('chkOnlyMyStand');
    if (mine) {
      mine.checked = onlyMyStand;
      mine.addEventListener('change', () => {
        onlyMyStand = mine.checked;
        allowKey = '';
        try { localStorage.setItem('baturatc_onlyMyStand', onlyMyStand ? '1' : '0'); } catch (_) { /* yoksay */ }
      });
    }
    const chk = document.getElementById('chkHide03L21R');
    if (!chk) return;
    chk.checked = hide03L21R;
    chk.addEventListener('change', () => {
      hide03L21R = chk.checked;
      try { localStorage.setItem('baturatc_hide03L21R', hide03L21R ? '1' : '0'); } catch (_) { /* yoksay */ }
    });
  })();

  // ---------- AYARLAR: etiket yapışma tiki + seçili uçak rengi çemberi ----------
  let colorWheel = null;
  function toggleColorWheel() {
    if (colorWheel) { colorWheel.remove(); colorWheel = null; return; }
    const size = 180, R = size / 2;
    colorWheel = document.createElement('div');
    colorWheel.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10000;background:#1f2528;border:1px solid #3a444a;border-radius:8px;padding:10px;text-align:center';
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    cv.style.cssText = 'display:block;cursor:crosshair;touch-action:none';
    const g = cv.getContext('2d');
    const img = g.createImageData(size, size);
    const hex = (h, sat) => {
      const f = (n) => {
        const k = (n + h / 60) % 6;
        return Math.round(255 * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1))));
      };
      return [f(5), f(3), f(1)];
    };
    const at = (x, y) => {
      const dx = x - R, dy = y - R, d = Math.hypot(dx, dy);
      return d > R ? null : hex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, d / R);
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const c = at(x, y);
        if (c) img.data.set([c[0], c[1], c[2], 255], (y * size + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
    const apply = (c) => {
      selColor = c;
      try { localStorage.setItem('baturatc_selColor', c); } catch (_) { /* yoksay */ }
    };
    const pick = (e) => {
      const b = cv.getBoundingClientRect();
      const c = at((e.clientX - b.left) * size / b.width, (e.clientY - b.top) * size / b.height);
      if (c) apply('#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''));
    };
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pick(e); });
    cv.addEventListener('pointermove', (e) => { if (e.buttons) pick(e); });
    colorWheel.appendChild(cv);
    [['Varsayılan', () => apply('#b57bff')], ['Kapat', toggleColorWheel]].forEach(([txt, fn]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = txt;
      styleLikeKeyBtn(btn);
      btn.style.margin = '8px 4px 0';
      btn.addEventListener('click', fn);
      colorWheel.appendChild(btn);
    });
    document.body.appendChild(colorWheel);
  }

  // Düğmeleri "Tuş atama" düğmesine benzetir
  let keyBtnStyle = null;
  function styleLikeKeyBtn(b, full) {
    const ref = document.getElementById('btnKeyBinds');
    if (ref && ref.isConnected) {
      const cs = getComputedStyle(ref);
      keyBtnStyle = { cls: ref.className, props: {} };
      ['backgroundColor', 'color', 'border', 'borderRadius', 'fontFamily', 'fontSize', 'fontWeight', 'padding'].forEach((k) => { keyBtnStyle.props[k] = cs[k]; });
    }
    if (keyBtnStyle) {
      b.className = keyBtnStyle.cls;
      Object.keys(keyBtnStyle.props).forEach((k) => { b.style[k] = keyBtnStyle.props[k]; });
    }
    b.style.cursor = 'pointer';
    if (full) { b.style.width = '100%'; b.style.textAlign = 'left'; }
  }

  const ALERT_SAMPLES = {
    ground: ['ON THE GROUND', 'THY123 ON THE GROUND'],
    air: ['AIRBORNE', 'THY123 AIRBORNE'],
    pas: ['GO AROUND', 'THY123 GO AROUND!'],
    tag_start: ['TOUCH AND GO', 'THY123 TOUCH AND GO'],
    nm5: ['5NM / DOWNWIND / FINAL', 'THY123 5NM NORTH OF AERODROME'],
    orbit: ['ORBIT COMPLETED', 'THY123 ORBIT COMPLETED'],
    ooc: ['OUT OF CONTROL', 'THY123 OUT OF CONTROL!'],
    inc: ['PİST İHLALİ', ''],
    crash: ['KAZA / HATA', 'ÖRNEK KAZA UYARISI']
  };
  let uiPanel = null;
  let uiSample = null;
  // Ayarları yedekleme: tüm baturatc_ ayarları (radar + kule) tek kodda; başka cihaza yapıştırılır
  function withPeer(cb) {
    if (window.Peer) { cb(true); return; }
    const el = document.createElement('script');
    el.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
    el.onload = () => cb(true);
    el.onerror = () => cb(false);
    document.head.appendChild(el);
  }
  function exportSettings() {
    const o = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf('baturatc_') === 0) o[k] = localStorage.getItem(k);
      }
    } catch (_) { /* yoksay */ }
    const data = JSON.stringify(o);
    const code = 'baturatc-' + String(Math.floor(100000000 + Math.random() * 900000000));
    try { localStorage.setItem('baturatcKod:' + code, data); } catch (_) { /* yoksay */ }
    // Başka cihaz: bu sayfa açık kaldığı sürece kodla bağlanıp ayarları alır
    withPeer((ok) => {
      if (!ok) return;
      try {
        const peer = new window.Peer(code);
        peer.on('connection', (c) => c.on('open', () => c.send(data)));
      } catch (_) { /* yoksay */ }
    });
    navigator.clipboard.writeText(code).then(() => {
      showToast(code + ' kopyalandı. Başka cihazda yüklerken bu sayfa açık kalsın.');
    }).catch(() => {
      prompt('Bu ayar kodunu kopyala:', code);
    });
  }
  function applySettings(data) {
    try {
      const o = JSON.parse(data);
      const keys = Object.keys(o).filter((k) => k.indexOf('baturatc_') === 0 && typeof o[k] === 'string');
      if (!keys.length) throw new Error('boş');
      keys.forEach((k) => localStorage.setItem(k, o[k]));
      showToast('Ayarlar yüklendi, sayfa yenileniyor…');
      setTimeout(() => location.reload(), 700);
    } catch (_) {
      showToast('Ayar kodu geçersiz.', true);
    }
  }
  function importSettings() {
    const code = (prompt('Ayar kodunu yaz (yüklenince sayfa yenilenir):') || '').trim().toLowerCase();
    if (!code) return;
    let local = null;
    try { local = localStorage.getItem('baturatcKod:' + code); } catch (_) { /* yoksay */ }
    if (local) { applySettings(local); return; }
    if (!/^baturatc-\d{9}$/.test(code)) { showToast('Ayar kodu geçersiz.', true); return; }
    withPeer((ok) => { if (ok) fetchSettings(code); else showToast('Bağlantı kurulamadı.', true); });
  }
  function fetchSettings(code) {
    const peer = new window.Peer();
    let done = false;
    const finish = (data) => {
      if (done) return;
      done = true;
      peer.destroy();
      if (data) applySettings(data);
      else showToast('Kod bulunamadı. Kodu üreten sayfa açık olmalı.', true);
    };
    peer.on('open', () => peer.connect(code).on('data', finish));
    peer.on('error', () => finish(null));
    setTimeout(() => finish(null), 10000);
  }
  let uiMoved = null; // Ayarlar penceresinden Kişiselleştirme paneline taşınan öğeler
  // Ayar pencereleri üst barın hemen altında, sol üstte açılır
  function topLeftY() {
    const bar = document.querySelector('.radar-topbar');
    return Math.round((bar ? bar.getBoundingClientRect().bottom : 48) + 6);
  }
  function clearUiPreview() {
    uiPreview = null;
    if (uiSample) uiSample.remove();
    uiSample = null;
  }
  function showUiPreview(kind) {
    clearUiPreview();
    uiPreview = kind;
    applyAlertUi();
    if (kind === 'inc') return; // tuvale çizilir
    const parent = kind === 'crash' ? document.getElementById('hudCrashLines') : ensureAlertStack();
    if (!parent) return;
    uiSample = document.createElement('div');
    uiSample.textContent = ALERT_SAMPLES[kind][1];
    if (kind === 'crash') {
      uiSample.className = 'hud-crash-line';
    } else {
      const st = ALERT_STYLES[kind];
      uiSample.style.cssText = `font:bold 16px Consolas,monospace;padding:4px 10px;border-radius:3px;background:${st.bg};color:${st.fg};border:1px solid ${st.bd}`;
      styleAlert(uiSample, kind);
    }
    parent.appendChild(uiSample);
    if (kind === 'crash') applyAlertUi();
    else clampToScreen(uiSample);
  }
  function openUiMode(page, kind) {
    clearUiPreview();
    if (uiPanel) uiPanel.remove();
    uiPanel = document.createElement('div');
    uiPanel.style.cssText = `position:fixed;left:8px;top:${topLeftY()}px;z-index:10000;width:250px;max-height:calc(100vh - ${topLeftY() + 8}px);overflow-y:auto;overflow-x:hidden;box-sizing:border-box;background:#1f2528;color:#e2e8f0;border:1px solid #3a444a;border-radius:8px;padding:10px;font:12px Consolas,monospace`;
    const add = (el) => { uiPanel.appendChild(el); return el; };
    const button = (text, fn, full) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      styleLikeKeyBtn(b, full);
      b.style.boxSizing = 'border-box';
      b.style.margin = full ? '0 0 6px' : '0 4px 6px 0';
      b.addEventListener('click', fn);
      return add(b);
    };
    const save = () => {
      try { localStorage.setItem('baturatc_ui', JSON.stringify(ui)); } catch (_) { /* yoksay */ }
      applyAlertUi();
    };
    const head = (text) => {
      const h = add(document.createElement('div'));
      h.textContent = text;
      h.style.cssText = 'margin:8px 0 4px;font-weight:bold';
    };
    const slider = (label, value, min, max, onChange) => {
      const row = add(document.createElement('label'));
      row.style.display = 'block';
      const val = document.createElement('span');
      val.textContent = `${label}: `;
      const num = document.createElement('input');
      num.type = 'number';
      num.min = min;
      num.max = max;
      num.value = value;
      num.style.cssText = 'width:62px;margin-left:4px;padding:1px 4px;background:#1f2528;color:#f1f2f4;border:1px solid #3a444a;border-radius:4px;font:inherit';
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = min;
      inp.max = max;
      inp.value = value;
      inp.style.width = '100%';
      inp.addEventListener('input', () => {
        num.value = inp.value;
        onChange(Number(inp.value));
      });
      // Klavyeyle sayı girişi: geçerli sayı yazılınca uygulanır, alandan çıkınca sınırlara çekilir
      num.addEventListener('input', () => {
        const v = Number(num.value);
        if (num.value === '' || !Number.isFinite(v) || v < min || v > max) return;
        inp.value = v;
        onChange(v);
      });
      num.addEventListener('change', () => {
        let v = Number(num.value);
        if (!Number.isFinite(v)) v = Number(inp.value);
        v = Math.max(min, Math.min(max, v));
        num.value = v;
        inp.value = v;
        onChange(v);
      });
      row.append(val, num, inp);
    };
    const check = (label, checked, onChange) => {
      const row = add(document.createElement('label'));
      row.style.display = 'block';
      row.style.margin = '4px 0 8px';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = checked;
      chk.addEventListener('change', () => onChange(chk.checked));
      row.append(chk, ' ' + label);
      return chk;
    };
    const close = add(document.createElement('button'));
    close.type = 'button';
    close.className = 'icon-close-btn';
    close.textContent = '✕';
    close.title = 'Kapat';
    close.style.cssText = 'display:block;margin:0 0 8px auto';
    close.addEventListener('click', () => { clearUiPreview(); uiPanel.remove(); uiPanel = null; });
    const reset = (fn) => {
      const b = button('Sıfırla', fn);
      b.style.background = '#b91c1c';
      b.style.borderColor = '#ef4444';
      b.style.color = '#fff';
    };
    if (page === 'alerts') {
      head('Uyarı seç');
      Object.keys(ALERT_SAMPLES).forEach((k) => {
        button((k === kind ? '▸ ' : '') + ALERT_SAMPLES[k][0], () => openUiMode('alerts', k), true);
        if (k !== kind) return;
        const c = alCfg(k);
        const set = (key, v) => {
          ui.al = ui.al || {};
          ui.al[k] = Object.assign({}, ui.al[k], { [key]: v });
          save();
          showUiPreview(k);
        };
        slider('Boyut %', c.size, 50, 250, (v) => set('size', v));
        if (ALERT_STYLES[k]) slider('Süre (sn, halka da aynı)', Math.round(alertMs(k) / 1000), 1, 30, (v) => set('sec', v));
        slider('Yatay', c.x, -800, 800, (v) => set('x', v));
        slider('Dikey', c.y, -200, 800, (v) => set('y', v));
        const boxChk = check('Kutucuk', c.box, (v) => set('box', v));
        check('Solup belirginleşsin', c.blink !== undefined ? c.blink : k !== 'nm5', (v) => set('blink', v));
        const row = add(document.createElement('label'));
        row.style.cssText = 'display:block;margin-bottom:8px';
        const col = document.createElement('input');
        col.type = 'color';
        col.value = c.color || (ALERT_STYLES[k] && ALERT_STYLES[k].fg) || '#ffffff';
        col.addEventListener('input', () => set('color', col.value));
        row.append('Yazı rengi ', col);
        const boxRow = add(document.createElement('label'));
        boxRow.style.cssText = 'display:block;margin-bottom:8px';
        const boxCol = document.createElement('input');
        boxCol.type = 'color';
        boxCol.value = c.boxColor || (k === 'inc' ? '#b91c1c' : '#0f172a');
        boxCol.addEventListener('input', () => { boxChk.checked = true; set('box', true); set('boxColor', boxCol.value); });
        boxRow.append('Kutucuk rengi ', boxCol);
        reset(() => { if (ui.al) delete ui.al[k]; save(); openUiMode('alerts', k); });
      });
    } else if (page === 'airtag') {
      head('Havadaki çağrı adı');
      slider('Boyut %', ui.airTag, 50, 250, (v) => { ui.airTag = v; save(); });
      check('Uzaklaşınca küçülsün / büyüsün', ui.airTagZoom, (v) => { ui.airTagZoom = v; save(); });
      reset(() => {
        ['airTag', 'airTagZoom'].forEach((k) => { ui[k] = UI_DEFAULTS[k]; });
        save();
        openUiMode('airtag');
      });
    } else if (page === 'gndtag') {
      head('Yerdeki çağrı adı');
      slider('Boyut %', ui.gndTag, 50, 250, (v) => { ui.gndTag = v; save(); });
      check('Uzaklaşınca küçülsün / büyüsün', ui.gndTagZoom, (v) => { ui.gndTagZoom = v; save(); });
      reset(() => {
        ['gndTag', 'gndTagZoom'].forEach((k) => { ui[k] = UI_DEFAULTS[k]; });
        save();
        openUiMode('gndtag');
      });
    }
    if (page === 'backup') {
      head('Yedek');
      button('📋 Ayarları kopyala', exportSettings, true);
      button('📥 Ayarları yükle', importSettings, true);
    }
    document.body.appendChild(uiPanel);
    if (kind) showUiPreview(kind);
  }
  applyAlertUi();

  (function initTagSettings() {
    // Ayarlar penceresi sol üstte (üst barın altında) açılır
    const drawer = document.getElementById('settingsDrawer');
    const placeDrawer = () => {
      if (!drawer) return;
      const y = topLeftY();
      Object.entries({ position: 'fixed', left: document.body.classList.contains('phone-land') ? '68px' : '8px', top: y + 'px', bottom: 'auto', right: 'auto', 'max-height': `calc(100vh - ${y + 8}px)`, 'overflow-y': 'auto' })
        .forEach(([k, v]) => drawer.style.setProperty(k, v, 'important'));
    };
    placeDrawer();
    window.addEventListener('resize', placeDrawer);
    const btnSet = document.getElementById('btnToggleSettings');
    if (btnSet) btnSet.addEventListener('click', placeDrawer);
    const ref = document.getElementById('chkRangeRings');
    const refRow = ref && (ref.closest('label') || ref.parentElement);
    if (!refRow) return;
    // Diğer tiklerle aynı görünüm için mevcut satır kopyalanır
    const copyRow = (id, text, checked, key, set) => {
      const row = refRow.cloneNode(true);
      row.removeAttribute('id');
      row.removeAttribute('for');
      row.removeAttribute('title');
      const chk = row.querySelector('input');
      chk.id = id;
      chk.checked = checked;
      chk.addEventListener('change', () => {
        set(chk.checked);
        try { localStorage.setItem(key, chk.checked ? '1' : '0'); } catch (_) { /* yoksay */ }
      });
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let done = false;
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim()) continue;
        node.textContent = done ? '' : ' ' + text;
        done = true;
      }
      return row;
    };
    const row = copyRow('chkTagSnap', 'Havadaki etiket uçağa yapışsın', tagSnap, 'baturatc_tagSnap', (v) => { tagSnap = v; });
    const gndRow = copyRow('chkGndTagSnap', 'Yerdeki etiket uçağa geri yapışsın', gndTagSnap, 'baturatc_gndTagSnap', (v) => { gndTagSnap = v; });
    const boxRow = copyRow('chkSelBox', 'Seçili etiket kutusu', selBox, 'baturatc_selBox', (v) => { selBox = v; });
    const iconBtn = (html, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = html;
      b.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:-4px 0 -4px 4px;padding:0;background:transparent;border:0;cursor:pointer';
      b.addEventListener('click', (e) => { e.preventDefault(); fn(); });
      return b;
    };
    const RULER = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-45 12 12)"><rect x="1" y="8" width="22" height="8" rx="1" fill="#f7a823" stroke="#333" stroke-width="1.6"/><path d="M5 8v4M8 8v2.5M11 8v4M14 8v2.5M17 8v4M20 8v2.5" stroke="#333" stroke-width="1.4"/></g></svg>';
    const WHEEL = '<span style="width:16px;height:16px;border-radius:50%;background:conic-gradient(#f5e532,#f68a26,#e52d2d,#9c2163,#5450a3,#2a9fc9,#5fb446,#f5e532);-webkit-mask:radial-gradient(circle,transparent 35%,#000 40%);mask:radial-gradient(circle,transparent 35%,#000 40%)"></span>';
    const openSolo = (page) => () => { drawer.classList.add('hidden'); openUiMode(page); };
    row.append(iconBtn(RULER, 'Havadaki çağrı adı boyutu', openSolo('airtag')));
    gndRow.append(iconBtn(RULER, 'Yerdeki çağrı adı boyutu', openSolo('gndtag')));
    boxRow.append(iconBtn(WHEEL, 'Seçili uçak rengi', toggleColorWheel));
    const colorRow = copyRow('chkCmdColor', 'Komutla değişen etiket rengi', cmdColorOn, 'baturatc_cmdColor', (v) => { cmdColorOn = v; });
    document.getElementById('etiketGroup').append(row, gndRow, boxRow, colorRow);
    // Tuş atama: yalnızca simge, listenin sağ altında
    const keyBtn = document.getElementById('btnKeyBinds');
    if (keyBtn) {
      keyBtn.textContent = '⌨';
      keyBtn.title = 'Tuş atama';
      keyBtn.setAttribute('aria-label', 'Tuş atama');
      const square = 'display:inline-flex;align-items:center;justify-content:center;width:40px;height:30px;margin:0;padding:0;font-size:18px;line-height:1';
      keyBtn.style.cssText = square;
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:8px';
      const tool = (html, title, page) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'keybind-toggle';
        b.title = title;
        b.setAttribute('aria-label', title);
        b.innerHTML = html;
        b.style.cssText = square;
        if (page) b.addEventListener('click', openSolo(page));
        return b;
      };
      const FLOPPY = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 3h14l4 4v14H3z"/><path fill="#132536" d="M8 3h8v5H8zM7 13h10v8H7z"/><path stroke="currentColor" stroke-width="1" d="M8.5 15.5h7M8.5 17.5h7M8.5 19.5h7"/></svg>';
      keyBtn.before(bar);
      // ? : kısayolların ne yaptığı (atanmış güncel tuşlarla)
      const help = document.createElement('div');
      help.className = 'keybind-list hidden';
      const helpBtn = tool('<b>?</b>', 'Kısayol yardımı', null);
      helpBtn.onclick = () => {
        help.textContent = '';
        const rows = Object.keys(KEY_ACTIONS).map((a) => [KEY_ACTIONS[a], keyLabel(keyBinds[a])]).concat([
          ['Seçili uçağın burnunu çevirip durdur', 'W A S D / Oklar'],
          ['Seçimi bırak', 'Esc'],
          ['Son rota noktasını sil', 'Backspace'],
          ['Son komutu geri al', 'Ctrl+Z'],
          ['Serbest yer noktası ekle', 'Shift+Sol tık']
        ]);
        rows.forEach(([name, key]) => {
          const r = document.createElement('div');
          r.className = 'keybind-row';
          const s = document.createElement('span');
          s.textContent = name;
          const k = document.createElement('b');
          k.textContent = key;
          r.append(s, k);
          help.appendChild(r);
        });
        help.classList.toggle('hidden');
      };
      bar.append(tool('<b>!</b>', 'Uyarılar', 'alerts'), helpBtn, keyBtn, tool(FLOPPY, 'Ayar yedekleme', 'backup'));
      bar.after(help);
    }
    // Panel saydamlığı satırı Ayarlar'da gösterilmez
    const alphaInp = document.getElementById('inpPanelAlpha');
    const alphaRow = alphaInp && (alphaInp.closest('label') || alphaInp.parentElement);
    if (alphaRow) alphaRow.style.display = 'none';
  })();

  document.getElementById('btnUndoConstr').addEventListener('click', () => {
    sendNet({ type: 'REMOVE_LAST_CONSTRUCTION_ZONE' });
    showToast('Son inşaat sahası kaldırıldı.');
  });

  document.getElementById('btnClearConstr').addEventListener('click', () => {
    sendNet({ type: 'CLEAR_CONSTRUCTION_ZONES' });
    showToast('Tüm inşaat sahaları temizlendi.');
  });

  document.getElementById('btnPlacePuddleMode').addEventListener('click', function () {
    placingPuddleMode = !placingPuddleMode;
    placingConstrMode = false;
    pickingSpawnPoint = false;
    document.getElementById('btnPlaceConstrMode').classList.remove('active');
    this.classList.toggle('active', placingPuddleMode);
    if (placingPuddleMode) {
      atisDrawer.classList.add('hidden');
      pickBannerText.textContent = '💧 Su Birikintisi Ekleme Aktif: Pist/taksi yolunda istediğiniz yerlere tıklayın';
      spawnPickBanner.classList.remove('hidden');
    } else {
      spawnPickBanner.classList.add('hidden');
    }
  });

  document.getElementById('btnUndoPuddle').addEventListener('click', () => {
    sendNet({ type: 'REMOVE_LAST_PUDDLE' });
    showToast('Son eklenen su birikintisi silindi.');
  });

  document.getElementById('btnClearPuddles').addEventListener('click', () => {
    sendNet({ type: 'CLEAR_PUDDLES' });
    showToast('Tüm su birikintileri temizlendi.');
  });

  document.getElementById('btnCancelPick').addEventListener('click', exitSpecialPickModes);


  function publishAtisFromInputs() {
    sendNet({
      type: 'UPDATE_ATIS',
      data: {
        windDir: Number(document.getElementById('atisWindDir').value),
        windSpeed: Number(document.getElementById('atisWindSpeed').value),
        windVariable: !!document.getElementById('atisWindVariable').checked,
        windVarSpan: Number(document.getElementById('atisWindVarSpan').value) || 15,
        windGustOn: !!document.getElementById('atisWindGustOn').checked,
        windGustSpeed: Number(document.getElementById('atisWindGustSpeed').value) || 22,
        infoCode: document.getElementById('atisInfoCode').value,
        temp: Number(document.getElementById('atisTemp').value),
        dewPoint: Number(document.getElementById('atisDew').value),
        qnh: Number(document.getElementById('atisQnh').value),
        visibility: Number(document.getElementById('atisVis').value)
      }
    });
  }

  document.getElementById('btnApplyAtis').addEventListener('click', () => {
    publishAtisFromInputs();
    showToast('ATIS & Rüzgar verileri güncellendi.');
  });

  ['atisWindDir', 'atisWindSpeed', 'atisWindVariable', 'atisWindVarSpan', 'atisWindGustOn', 'atisWindGustSpeed', 'atisTemp', 'atisDew', 'atisQnh', 'atisVis', 'atisInfoCode'].forEach((id) => {
    document.getElementById(id).addEventListener('change', publishAtisFromInputs);
  });

  const adminWindCanvas = document.getElementById('adminWindCanvas');
  const awCtx = adminWindCanvas.getContext('2d');
  let adminAnimWindDir = 30;
  let adminAnimWindSpd = 12;

  function drawAdminWindRose(dirDeg, speedKt, opts = {}) {
    const w = adminWindCanvas.width;
    const h = adminWindCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = 47;
    const baseDir = opts.baseDir ?? dirDeg;
    const varSpan = opts.varSpan ?? 15;
    const isVrb = !!opts.isVrb;
    const isGust = !!opts.isGust;
    const gustMax = opts.gustMax || 0;

    awCtx.clearRect(0, 0, w, h);

    awCtx.beginPath();
    awCtx.arc(cx, cy, r, 0, Math.PI * 2);
    awCtx.fillStyle = '#07111a';
    awCtx.fill();
    awCtx.lineWidth = 1.5;
    awCtx.strokeStyle = '#38bdf8';
    awCtx.stroke();

    // Shaded directional variability arc (±15° or VRB sector)
    const spanDeg = isVrb ? Math.max(40, varSpan) : varSpan;
    const aMin = ((baseDir - spanDeg - 90) * Math.PI) / 180;
    const aMax = ((baseDir + spanDeg - 90) * Math.PI) / 180;
    awCtx.beginPath();
    awCtx.moveTo(cx, cy);
    awCtx.arc(cx, cy, r - 2, aMin, aMax);
    awCtx.closePath();
    awCtx.fillStyle = isVrb ? 'rgba(250, 204, 21, 0.16)' : 'rgba(34, 197, 94, 0.14)';
    awCtx.fill();
    awCtx.beginPath();
    awCtx.arc(cx, cy, r - 2, aMin, aMax);
    awCtx.strokeStyle = isVrb ? 'rgba(250, 204, 21, 0.7)' : 'rgba(74, 222, 128, 0.55)';
    awCtx.lineWidth = 2;
    awCtx.stroke();

    awCtx.fillStyle = '#94a3b8';
    awCtx.font = 'bold 9px Consolas, monospace';
    awCtx.textAlign = 'center';
    awCtx.textBaseline = 'middle';
    awCtx.fillText('360', cx, cy - r - 8);
    awCtx.fillText('090', cx + r + 10, cy);
    awCtx.fillText('180', cx, cy + r + 9);
    awCtx.fillText('270', cx - r - 10, cy);

    const rad = ((dirDeg - 90) * Math.PI) / 180;
    const ax = cx + Math.cos(rad) * (r - 5);
    const ay = cy + Math.sin(rad) * (r - 5);

    awCtx.beginPath();
    awCtx.moveTo(cx + Math.cos(rad) * 18, cy + Math.sin(rad) * 18);
    awCtx.lineTo(ax, ay);
    awCtx.strokeStyle = isGust ? '#fbbf24' : '#22c55e';
    awCtx.lineWidth = 2.6;
    awCtx.stroke();

    const headLen = 8;
    awCtx.beginPath();
    awCtx.moveTo(ax, ay);
    awCtx.lineTo(ax - headLen * Math.cos(rad - 0.45), ay - headLen * Math.sin(rad - 0.45));
    awCtx.lineTo(ax - headLen * Math.cos(rad + 0.45), ay - headLen * Math.sin(rad + 0.45));
    awCtx.closePath();
    awCtx.fillStyle = isGust ? '#fbbf24' : '#22c55e';
    awCtx.fill();

    awCtx.beginPath();
    awCtx.arc(cx, cy, 18, 0, Math.PI * 2);
    awCtx.fillStyle = '#0f2233';
    awCtx.fill();
    awCtx.strokeStyle = isVrb ? '#facc15' : '#476b87';
    awCtx.lineWidth = 1.2;
    awCtx.stroke();

    awCtx.fillStyle = '#f8fafc';
    awCtx.font = 'bold 10.5px Consolas, monospace';
    awCtx.fillText(`${Math.round(speedKt)}`, cx, cy - 4);
    awCtx.font = 'bold 7.5px Consolas, monospace';
    awCtx.fillStyle = isGust ? '#fde047' : '#7dd3fc';
    awCtx.fillText(isGust ? `G${gustMax}` : isVrb ? 'VRB' : 'KT', cx, cy + 6.5);
  }

  adminWindCanvas.addEventListener('click', (e) => {
    const rect = adminWindCanvas.getBoundingClientRect();
    const dx = e.clientX - rect.left - adminWindCanvas.width / 2;
    const dy = e.clientY - rect.top - adminWindCanvas.height / 2;
    let deg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360);
    if (deg === 0) deg = 360;
    document.getElementById('atisWindDir').value = deg;
    drawAdminWindRose(deg, Number(document.getElementById('atisWindSpeed').value));
    publishAtisFromInputs();
  });

  // Populate Spawn Waypoint Dropdown
  (function populateSpawnOptions() {
    const groups = [
      { label: '10 Mil & 5 Mil Düz Yaklaşma Noktaları (Hava)', filter: (w) => w.category === 'outer_nm' },
      { label: 'Son Yaklaşma & 2.5 NM Kapıları (Hava)', filter: (w) => w.category === 'final' || w.category === 'ifr' },
      { label: 'Batı (Üst) Downwind Paterni (Hava)', filter: (w) => w.id.startsWith('NDW_') || w.id.startsWith('NP_') },
      { label: 'Doğu (Alt) Downwind Paterni (Hava)', filter: (w) => w.id.startsWith('SDW_') || w.id.startsWith('SP_') },
      { label: 'Apron Park Pozisyonları (101–120, 201–207, 1A–6, 7–14, 345, 22–15)', filter: (w) => w.category === 'stand' },
      { label: 'Pushback Noktaları (PB)', filter: (w) => w.category === 'pushback' },
      { label: 'Pist Eşikleri & Pist İçi (Yer)', filter: (w) => w.category === 'runway' },
      { label: 'Taksi Yolları (Yer)', filter: (w) => w.category === 'taxi' }
    ];
    groups.forEach((g) => {
      const og = document.createElement('optgroup');
      og.label = g.label;
      AIRPORT.WAYPOINTS.filter((w) => !w.isSubNode && g.filter(w)).forEach((wp) => {
        const opt = document.createElement('option');
        opt.value = wp.id;
        opt.textContent = `${wp.label} (${wp.type === 'air' ? `${wp.altFt} FT` : 'YER'})`;
        og.appendChild(opt);
      });
      spSelect.appendChild(og);
    });
    spSelect.value = 'S106';
  })();

  let selectedSpawnMode = 'IFR';

  function generateClientUniqueCallsign(mode) {
    if (!SIM.isGroundVehicleUnit(mode)) {
      const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const used = new Set([...renderAcMap.values()].map((a) => a.callsign));
      let c;
      do { c = 'TC' + [0, 1, 2].map(() => AZ[Math.floor(Math.random() * 26)]).join(''); } while (used.has(c));
      return c;
    }
    const taken = new Set();
    for (const a of renderAcMap.values()) taken.add(a.callsign);

    if (SIM.isGroundVehicleUnit(mode)) {
      const pfx = { FOLLOW_ME: 'FLW', FIRE_TRUCK: 'ITF', AMBULANCE: 'AMB', PUSHBACK: 'PSH', PERSON: 'PRS', TRUCK: 'TIR' }[mode] || 'GND';
      for (let i = 1; i < 200; i++) {
        const c = `${pfx}-${String(i).padStart(2, '0')}`;
        if (!taken.has(c)) return c;
      }
    }
    if (mode === 'VFR' || mode === 'HELI') {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      for (let i = 0; i < 300; i++) {
        const c = `TC-${chars[Math.floor(Math.random() * chars.length)]}${chars[Math.floor(Math.random() * chars.length)]}${chars[Math.floor(Math.random() * chars.length)]}`;
        if (!taken.has(c)) return c;
      }
    }
    const airlines = ['THY', 'PGT', 'AJT', 'SXS'];
    for (let i = 0; i < 300; i++) {
      const al = airlines[Math.floor(Math.random() * airlines.length)];
      const num = 105 + Math.floor(Math.random() * 880);
      const c = `${al}${num}`;
      if (!taken.has(c)) return c;
    }
    return `THY${Math.floor(1000 + Math.random() * 8000)}`;
  }

  function generateClientUniqueSquawk(mode) {
    if (SIM.isGroundVehicleUnit(mode)) return '0000';
    const taken = new Set();
    for (const a of renderAcMap.values()) taken.add(a.squawk);

    if (mode === 'VFR' || mode === 'HELI') {
      // 4 digits starting with '1' (1001..1777 octal)
      for (let i = 0; i < 200; i++) {
        const sq = `1${Math.floor(Math.random() * 8)}${Math.floor(Math.random() * 8)}${1 + Math.floor(Math.random() * 7)}`;
        if (!taken.has(sq)) return sq;
      }
      return '1245';
    }
    for (let i = 0; i < 200; i++) {
      const sq = `${2 + Math.floor(Math.random() * 4)}${Math.floor(Math.random() * 8)}${Math.floor(Math.random() * 8)}${1 + Math.floor(Math.random() * 7)}`;
      if (!taken.has(sq)) return sq;
    }
    return '4321';
  }

  function refreshSpawnAutoFields() {
    const isVeh = SIM.isGroundVehicleUnit(selectedSpawnMode);
    document.getElementById('lblSpAcTypeWrap').classList.toggle('hidden', isVeh);
    const spLivWrap = document.getElementById('lblSpLiveryWrap');
    if (spLivWrap) spLivWrap.classList.toggle('hidden', isVeh);
    document.getElementById('lblInitialAirWrap').classList.toggle('hidden', isVeh);
    const depWrap = document.getElementById('lblSpDepRwyWrap');
    if (depWrap) depWrap.classList.toggle('hidden', isVeh);

    let wp = AIRPORT.WAYPOINT_MAP[spSelect.value];
    if (isVeh && (!wp || wp.type === 'air')) {
      spSelect.value = 'A_V';
      wp = AIRPORT.WAYPOINT_MAP['A_V'];
    }
    document.getElementById('btnPickSpawnOnMap').textContent = `📍 Haritadan Seç: ${wp ? wp.label : '-'}`;

    document.getElementById('spCallsign').value = generateClientUniqueCallsign(selectedSpawnMode);
    document.getElementById('spSquawk').value = generateClientUniqueSquawk(selectedSpawnMode);

    if (isVeh) {
      document.getElementById('spOrigin').value = 'LTAC';
      document.getElementById('spDest').value = 'LTAC';
      document.getElementById('spGate').value = '-';
      document.getElementById('spLevel').value = 'GND';
      document.getElementById('spAirway').value = 'GND';
      document.getElementById('spStar').value = UNIT_LABELS[selectedSpawnMode] || 'YER ARACI';
      return;
    }

    // Pick geographic Origin & Destination ICAO + Gate automatically based on waypoint!
    const usedIcaoUi = new Set();
    for (const other of renderAcMap.values()) { usedIcaoUi.add(other.origin); usedIcaoUi.add(other.dest); }
    usedIcaoUi.delete('LTAC');
    const route = AIRPORT.pickAutoRouteForWaypoint(wp, Math.random(), usedIcaoUi);
    document.getElementById('spOrigin').value = route.origin;
    document.getElementById('spDest').value = route.dest;
    document.getElementById('spGate').value = route.gate;

    const isAir = wp && wp.type === 'air';
    // Departure Level Rule: East of Esenboğa (LTAC) -> Odd+500 (5500, 7500, 9500 FT); West -> Even+500 (6500, 8500, 10500 FT)
    const depLevel = AIRPORT.pickDepartureLevelForDest
      ? AIRPORT.pickDepartureLevelForDest(route.dest, Math.random(), selectedSpawnMode === 'VFR' ? 'VFR' : 'IFR')
      : route.depLevel || '6500 FT';

    if (selectedSpawnMode === 'HELI') {
      document.getElementById('spAirway').value = 'VFR';
      document.getElementById('spLevel').value = isAir ? `${wp.altFt} FT` : '30m HOVER';
      document.getElementById('spStar').value = 'HELI LOCAL';
    } else if (selectedSpawnMode === 'VFR') {
      document.getElementById('spAirway').value = 'VFR';
      document.getElementById('spLevel').value = isAir ? `${wp.altFt} FT` : depLevel;
      document.getElementById('spStar').value = isAir ? 'VFR ARR' : 'VFR DEP';
    } else {
      document.getElementById('spAirway').value = isAir ? 'UW73' : 'UN131';
      document.getElementById('spLevel').value = isAir ? `${wp.altFt} FT` : depLevel;
      const curDepRwy = spDepRwy ? spDepRwy.value : '03R';
      document.getElementById('spStar').value = isAir ? 'ESB1A' : `SID-${curDepRwy}`;
    }
  }

  if (spDepRwy) {
    spDepRwy.addEventListener('change', () => {
      const starInp = document.getElementById('spStar');
      if (starInp && /^SID-(03L|03R|21L|21R)$/i.test(starInp.value.trim())) {
        starInp.value = `SID-${spDepRwy.value}`;
      }
    });
  }

  spSelect.addEventListener('change', refreshSpawnAutoFields);

  // Live re-assign East (5500/7500/9500) vs West (6500/8500/10500) level if user changes Destination ICAO on departure!
  document.getElementById('spDest').addEventListener('change', () => {
    const isVeh = SIM.isGroundVehicleUnit(selectedSpawnMode);
    const wp = AIRPORT.WAYPOINT_MAP[spSelect.value];
    if (!isVeh && (!wp || wp.type === 'ground') && AIRPORT.pickDepartureLevelForDest) {
      const destCode = document.getElementById('spDest').value.trim().toUpperCase();
      if (destCode && destCode !== 'LTAC') {
        document.getElementById('spLevel').value = AIRPORT.pickDepartureLevelForDest(destCode, Math.random(), selectedSpawnMode === 'VFR' ? 'VFR' : 'IFR');
      }
    }
  });

  document.querySelectorAll('.preset-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      selectedSpawnMode = tab.dataset.utype;
      document.querySelectorAll('.preset-tab').forEach((t) => t.classList.toggle('active', t === tab));
      if (selectedSpawnMode === 'HELI') {
        if (!['EC35', 'A109', 'B412'].includes(spAcType.value)) spAcType.value = 'EC35';
      } else if (selectedSpawnMode === 'VFR' && ['B738', 'A320', 'A333', 'EC35', 'A109', 'B412'].includes(spAcType.value)) {
        spAcType.value = 'GLF4';
      } else if (selectedSpawnMode === 'IFR' && !['B738', 'A320', 'A333', 'DH8D', 'GLF5'].includes(spAcType.value)) {
        spAcType.value = 'B738';
      }
      if (selectedSpawnMode === 'FOLLOW_ME') spSelect.value = 'FM_BASE';
      refreshSpawnAutoFields();
    });
  });

  document.getElementById('btnPickSpawnOnMap').addEventListener('click', () => {
    placingPuddleMode = false;
    pickingSpawnPoint = true;
    spawnDrawer.classList.add('hidden');
    pickBannerText.textContent = '🎯 Unsurun doğacağı noktaya tıklayın (Geliş/Gidiş ICAO otomatik atanır)';
    spawnPickBanner.classList.remove('hidden');
  });

  // OLUŞTUR: panel kapanır, haritada nokta seçilince unsur orada doğar
  document.getElementById('btnCreateTraffic').addEventListener('click', () => {
    placingPuddleMode = false;
    spawnAfterPick = true;
    pickingSpawnPoint = true;
    spawnDrawer.classList.add('hidden');
    pickBannerText.textContent = '🎯 Nokta seç';
    spawnPickBanner.classList.remove('hidden');
  });

  function spawnAtSelectedPoint() {
    const isVeh = SIM.isGroundVehicleUnit(selectedSpawnMode);
    sendNet({
      type: 'SPAWN_AIRCRAFT',
      config: {
        unitType: isVeh ? selectedSpawnMode : 'AIRCRAFT',
        aircraftType: spAcType.value,
        livery: spLivery ? spLivery.value : 'AUTO',
        rules: (selectedSpawnMode === 'VFR' || selectedSpawnMode === 'HELI') ? 'VFR' : 'IFR',
        callsign: document.getElementById('spCallsign').value,
        squawk: document.getElementById('spSquawk').value,
        origin: document.getElementById('spOrigin').value,
        dest: document.getElementById('spDest').value,
        gate: document.getElementById('spGate').value,
        airway: document.getElementById('spAirway').value,
        assignedLevel: document.getElementById('spLevel').value,
        star: document.getElementById('spStar').value.replace(/^SID-.*/, ''),
        departureRunway: '', // motor rüzgara göre aktif pisti seçer
        waypointId: spSelect.value,
        initialAirAction: document.getElementById('spInitialAirAction').value
      }
    });
  }

  document.getElementById('btnPause').addEventListener('click', () => {
    sendNet({ type: 'SIM_CONTROL', simPaused: !serverState.simPaused });
  });
  function setSimSpeed(v) {
    sendNet({ type: 'SIM_CONTROL', simPaused: false, simSpeed: v });
  }
  document.querySelectorAll('.spd-btn[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => setSimSpeed(Number(btn.dataset.speed)));
  });
  const inpSimSpeed = document.getElementById('inpSimSpeed');
  inpSimSpeed.addEventListener('input', () => setSimSpeed(Number(inpSimSpeed.value)));
  inpSimSpeed.addEventListener('pointerup', () => { setSimSpeed(Number(inpSimSpeed.value)); inpSimSpeed.blur(); });
  // Fareyle tıklanan hız kontrolleri odakta kalmasın (Space ve sayı tuşları çalışsın)
  document.querySelector('.sim-speed-group').addEventListener('click', (e) => {
    const el = e.target.closest('button, input');
    if (el) el.blur();
  });
  document.getElementById('btnResetScenario').addEventListener('click', () => {
    deselectAircraft();
    etaLocal.clear();
    etaPlanned.clear();
    sendNet({ type: 'SIM_CONTROL', action: 'RESET_SCENARIO' });
    showToast('Varsayılan senaryo yüklendi.');
  });
  document.getElementById('btnQuickDefault').addEventListener('click', () => {
    if (window.confirm('Simülasyon varsayılan senaryoya döndürülsün mü? Mevcut trafik silinecek.')) {
      document.getElementById('btnResetScenario').click();
    }
  });
  document.getElementById('btnClearAllTraffic').addEventListener('click', () => {
    deselectAircraft();
    etaLocal.clear();
    etaPlanned.clear();
    sendNet({ type: 'SIM_CONTROL', action: 'CLEAR_ALL' });
    showToast('Sahadaki tüm unsurlar temizlendi.');
  });

  // ============================================================================
  // RADAR RENDERER
  // ============================================================================
  function drawPolygonWorld(pts, fillStyle, strokeStyle, lineWidth = 1) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    pts.forEach(([wx, wy], i) => {
      const p = worldToScreen(wx, wy);
      if (i === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    });
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  // Taksi yolu eksenini köşelerde yuvarlatarak çizer (kıvrımlı, gerçekçi dönüşler)
  // Apron içinde serbest biten taksiyolu ucu keskin/yuvarlak bitmesin: apron kenarından uca doğru aprona karışarak solar.
  function worldPointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  // Apron 3'e bağlanan taksi yolları (AB, AA, B2): solmadan, apron kenarına düz bağlanır
  const APRON3_JOIN_Y = {};
  function taxiDrawPts(twy) {
    const y = APRON3_JOIN_Y[twy.id];
    if (y === undefined) return twy.points;
    if (!twy._joinPts) {
      const pts = twy.points.map((p) => p.slice());
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      if (b[1] !== a[1]) {
        const t = (y - a[1]) / (b[1] - a[1]);
        if (t > 0 && t < 1) pts[pts.length - 1] = [a[0] + (b[0] - a[0]) * t, y];
      }
      twy._joinPts = pts;
    }
    return twy._joinPts;
  }

  function taxiFadeInfo(twy) {
    return null; // bağlantılar birleşik: uç soldurma yok
    if (APRON3_JOIN_Y[twy.id] !== undefined) return null;
    if (twy._fade !== undefined) return twy._fade;
    twy._fade = null;
    const pts = twy.points || [];
    if (pts.length < 2) return null;
    const inApron = (x, y) => AIRPORT.APRONS.some((ap) => worldPointInPoly(x, y, ap.polygon));
    const shared = (x, y) => AIRPORT.TAXIWAYS.some((o) => o !== twy && (o.points || []).some((q) => Math.hypot(q[0] - x, q[1] - y) < 2));
    const ends = [
      { e: pts[pts.length - 1], p: pts[pts.length - 2] },
      { e: pts[0], p: pts[1] }
    ];
    for (const { e, p } of ends) {
      if (!inApron(e[0], e[1]) || shared(e[0], e[1])) continue;
      const segLen = Math.hypot(p[0] - e[0], p[1] - e[1]) || 1;
      const ux = (p[0] - e[0]) / segLen, uy = (p[1] - e[1]) / segLen;
      let dist = 0;
      while (dist < Math.min(segLen, 70) && inApron(e[0] + ux * dist, e[1] + uy * dist)) dist += 1;
      dist = Math.max(14, dist);
      twy._fade = { ex: e[0], ey: e[1], sx: e[0] + ux * dist, sy: e[1] + uy * dist };
      break;
    }
    return twy._fade;
  }

  function taxiFadeStyle(twy, rgb, alpha) {
    const f = taxiFadeInfo(twy);
    if (!f) return `rgba(${rgb}, ${alpha})`;
    const a = worldToScreen(f.sx, f.sy);
    const b = worldToScreen(f.ex, f.ey);
    const g = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
    g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    return g;
  }

  function traceTaxiPath(pts, width) {
    const n = pts.length;
    const S = (x, y) => worldToScreen(x, y);
    const f = S(pts[0][0], pts[0][1]);
    ctx.moveTo(f.sx, f.sy);
    if (n < 3) {
      for (let i = 1; i < n; i++) { const q = S(pts[i][0], pts[i][1]); ctx.lineTo(q.sx, q.sy); }
      return;
    }
    const R = Math.max(40, (width || 24) * 2.4);
    for (let i = 1; i < n - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      const d1 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      const d2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      const r = Math.min(R, d1 * 0.45, d2 * 0.45);
      const p1 = S(b[0] + (a[0] - b[0]) / d1 * r, b[1] + (a[1] - b[1]) / d1 * r);
      const p2 = S(b[0] + (c[0] - b[0]) / d2 * r, b[1] + (c[1] - b[1]) / d2 * r);
      const bs = S(b[0], b[1]);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.quadraticCurveTo(bs.sx, bs.sy, p2.sx, p2.sy);
    }
    const l = S(pts[n - 1][0], pts[n - 1][1]);
    ctx.lineTo(l.sx, l.sy);
  }

  function renderRadar(nowMs) {
    if (window.__towerOverlayOn) { updateRunwayIncursions(nowMs || performance.now()); requestAnimationFrame(renderRadar); return; }
    const W = cssW;
    const H = cssH;
    stepZoomAnim();
    if (stabilMode && selectedAircraftId && !isPanning && !draggingTag &&
        !(leftDownPos && leftDownPos.dragged) &&
        !(touchState && (touchState.dragged || touchState.mode === 'pinch'))) {
      const fa = renderAcMap.get(selectedAircraftId);
      if (fa && Number.isFinite(fa.rx) && Number.isFinite(fa.ry)) {
        camera.x += (fa.rx - camera.x) * 0.35;
        camera.y += (fa.ry - camera.y) * 0.35;
      }
    }
    ctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    ctx.fillStyle = radarBg;
    ctx.fillRect(0, 0, W, H);

    // Kareli defter zemini (haritayla birlikte kayar; kapatılabilir)
    if (gridBgOn) {
      let stepPx = 0.25 * AIRPORT.NM_TO_M * camera.scale;
      while (stepPx < 16) stepPx *= 2;
      const org = worldToScreen(0, 0);
      const x0 = ((org.sx % stepPx) + stepPx) % stepPx;
      const y0 = ((org.sy % stepPx) + stepPx) % stepPx;
      ctx.save();
      ctx.beginPath();
      for (let gx = x0; gx <= W; gx += stepPx) { ctx.moveTo(Math.round(gx) + 0.5, 0); ctx.lineTo(Math.round(gx) + 0.5, H); }
      for (let gy = y0; gy <= H; gy += stepPx) { ctx.moveTo(0, Math.round(gy) + 0.5); ctx.lineTo(W, Math.round(gy) + 0.5); }
      ctx.strokeStyle = 'rgba(96, 150, 200, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    const datum = worldToScreen(0, -105);
    ctx.save();
    if (showRangeRings) [1, 2, 5, 10].forEach((nm) => {
      const rPx = nm * AIRPORT.NM_TO_M * camera.scale;
      if (rPx < 25) return;
      ctx.beginPath();
      ctx.arc(datum.sx, datum.sy, rPx, 0, Math.PI * 2);
      ctx.strokeStyle = nm >= 5 ? 'rgba(170, 177, 182, 0.45)' : 'rgba(170, 177, 182, 0.3)';
      ctx.lineWidth = nm >= 5 ? 1.3 : 1;
      ctx.stroke();
      ctx.fillStyle = nm >= 5 ? 'rgba(196, 202, 206, 0.7)' : 'rgba(170, 177, 182, 0.55)';
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.fillText(`${nm} NM`, datum.sx + 6, datum.sy - rPx + 12);
    });
    ctx.restore();

    ctx.save();
    getPatternLinesForDraw().forEach((pline) => {
      if (hide03L21R && RWY_03L21R_LINE_IDS.has(pline.id)) return;
      if (!showIlsLines && (pline.dashed || pline.longRange)) return;
      ctx.beginPath();
      pline.points.forEach(([wx, wy], i) => {
        const p = worldToScreen(wx, wy);
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      });
      if (pline.longRange) {
        { const nmPx = AIRPORT.NM_TO_M * camera.scale; ctx.setLineDash([0.075 * nmPx, 0.175 * nmPx]); } // zoomda çizgi sayısı sabit
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.75)';
        ctx.lineWidth = 1.25;
      } else {
        // Pattern çizgileri: ince gri kesikli
        { const nmPx = AIRPORT.NM_TO_M * camera.scale; ctx.setLineDash([0.0625 * nmPx, 0.0625 * nmPx]); }
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
        ctx.lineWidth = 0.9;
      }
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.restore();

    // --- APRONS, STAND SAFETY BOXES & TAXILANES ---
    AIRPORT.APRONS.forEach((ap) => {
      drawPolygonWorld(ap.polygon, '#2d3133', '#62696d', 1.3);
      if (false && camera.scale > 0.16 && ap.taxilanePts && ap.taxilanePts.length > 1) { // apron sarı bitişik çizgi kapatıldı
        ctx.save();
        ctx.beginPath();
        ap.taxilanePts.forEach(([wx, wy], i) => {
          const p = worldToScreen(wx, wy);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        });
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.52)';
        ctx.lineWidth = Math.max(1.0, 1.4 * camera.scale * 2.2);
        ctx.stroke();
        ctx.restore();
      }
    });
    // Apron 1 ile Apron 2'nin ortak kenar çizgisi görünmesin (uçlardaki dış kenarlara dokunmadan)
    {
      const e1 = worldToScreen(71.6, 549.8);
      const e2 = worldToScreen(268.4, 569.2);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(e1.sx, e1.sy);
      ctx.lineTo(e2.sx, e2.sy);
      ctx.strokeStyle = '#2d3133';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'butt';
      ctx.stroke();
      ctx.restore();
    }
    // Apron yazıları tüm apronlar çizildikten sonra (üstte kalsın), beyaz; 1/2/4 çizgi boyunca eğik
    if (!isFarLabelZoom()) {
      const APRON_LABEL_OVERRIDE = {
        'APRON 4': { x: -1148, y: 548, ang: 0.19 },
        'APRON 1': { x: -34, y: 487, ang: 0.86 },
        'APRON 2': { x: -197, y: 712, ang: -0.66 },
        'APRON 3': { x: 567, y: 515, ang: 0 },
        'APRON 5': { x: 1082, y: -662, ang: 0 }
      };
      AIRPORT.APRONS.forEach((ap) => {
        const ov = APRON_LABEL_OVERRIDE[ap.name];
        const lp = ov ? worldToScreen(ov.x, ov.y) : worldToScreen(ap.labelPos[0], ap.labelPos[1]);
        ctx.save();
        ctx.translate(lp.sx, lp.sy);
        if (ov) ctx.rotate(ov.ang);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.font = `bold ${Math.max(9, Math.min(13, camera.scale * 38))}px Segoe UI, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ap.name, 0, 0);
        ctx.restore();
      });
    }

    // Jetway Underpass Apron Service Roads (matching 1000248838.jpg!)
    if (!isFarLabelZoom() && AIRPORT.SERVICE_ROADS) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      AIRPORT.SERVICE_ROADS.forEach((sr) => {
        ctx.beginPath();
        sr.points.forEach(([wx, wy], i) => {
          const p = worldToScreen(wx, wy);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        });
        ctx.strokeStyle = 'rgba(58, 62, 65, 0.92)';
        ctx.lineWidth = Math.max(3.0, sr.width * camera.scale);
        ctx.stroke();
      });
      ctx.restore();
    }

    // --- FLARED TAXIWAY INTERSECTION FILLETS & TAXIWAYS ---
    if (AIRPORT.TAXIWAY_FILLETS) {
      AIRPORT.TAXIWAY_FILLETS.forEach((poly) => {
        drawPolygonWorld(poly, '#45494c', '#6d7377', Math.max(1.2, 3.0 * camera.scale));
      });
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    AIRPORT.TAXIWAYS.forEach((twy) => {
      // Yumuşak dış omuz (kenara doğru solan geçiş)
      ctx.beginPath();
      ctx.lineCap = APRON3_JOIN_Y[twy.id] !== undefined ? 'butt' : 'round';
      traceTaxiPath(taxiDrawPts(twy), twy.width);
      ctx.strokeStyle = taxiFadeStyle(twy, '96, 102, 106', 0.28);
      ctx.lineWidth = Math.max(3.0, (twy.width + 11) * camera.scale);
      ctx.stroke();
      // Kenar şeridi
      ctx.beginPath();
      traceTaxiPath(taxiDrawPts(twy), twy.width);
      ctx.strokeStyle = taxiFadeStyle(twy, '96, 102, 106', 1);
      ctx.lineWidth = Math.max(2.0, (twy.width + 5) * camera.scale);
      ctx.stroke();
    });
    // Re-fill fillet asphalt over shoulder strokes so junctions blend seamlessly!
    if (AIRPORT.TAXIWAY_FILLETS) {
      AIRPORT.TAXIWAY_FILLETS.forEach((poly) => {
        drawPolygonWorld(poly, '#45494c', null, 0);
      });
    }
    AIRPORT.TAXIWAYS.forEach((twy) => {
      ctx.beginPath();
      ctx.lineCap = APRON3_JOIN_Y[twy.id] !== undefined ? 'butt' : 'round';
      traceTaxiPath(taxiDrawPts(twy), twy.width);
      ctx.strokeStyle = taxiFadeStyle(twy, '69, 73, 76', 1);
      ctx.lineWidth = Math.max(1.4, twy.width * camera.scale);
      ctx.stroke();
    });
    ctx.restore();

    // --- TERMINAL BUILDINGS & JETBRIDGES (PASSENGER BOARDING BRIDGES) ---
    AIRPORT.BUILDINGS.forEach((b) => {
      drawPolygonWorld(b.polygon, '#50565a', '#8d9499', 1.3);
    });

    if (!isFarLabelZoom() && AIRPORT.JETBRIDGES) {
      ctx.save();
      AIRPORT.JETBRIDGES.forEach((jb) => {
        const p1 = worldToScreen(jb.x1, jb.y1);
        const p2 = worldToScreen(jb.x2, jb.y2);
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = Math.max(2.2, 5.5 * camera.scale);
        ctx.stroke();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = Math.max(1.0, 2.5 * camera.scale);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p2.sx, p2.sy, Math.max(2.2, 4.2 * camera.scale), 0, Math.PI * 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fill();
      });
      ctx.restore();
    }

    // Equipment Restraint Area (ERA) Chamfered White & Red Safety Lines for EVERY parking stand (binaların üstünde çizilir, sekizgen tabanı kesilmesin)
    if (!isFarLabelZoom()) {
      ctx.save();
      AIRPORT.WAYPOINTS.forEach((wp) => {
        if (wp.category !== 'stand') return;
        const p = worldToScreen(wp.x, wp.y);
        const sc = camera.scale;
        const noseAng = typeof wp.standNoseAngleRad === 'number' ? wp.standNoseAngleRad : Math.PI * 0.5;
        ctx.save();
        ctx.translate(p.sx, p.sy);
        ctx.rotate(noseAng); // +X is toward nose/gate, +Y is starboard (right)

        // Chamfered octagonal White ERA safety envelope around aircraft
        const fL = 21 * sc;
        const rL = 23 * sc;
        const hW = 20 * sc;
        const nW = 9.5 * sc;
        const tW = 11 * sc;
        ctx.beginPath();
        ctx.moveTo(fL, -nW);
        ctx.lineTo(fL, nW);
        ctx.lineTo(7 * sc, hW);
        ctx.lineTo(-9 * sc, hW);
        ctx.lineTo(-rL, tW);
        ctx.lineTo(-rL, -tW);
        ctx.lineTo(-9 * sc, -hW);
        ctx.lineTo(7 * sc, -hW);
        ctx.closePath();
        ctx.fillStyle = 'rgba(15, 24, 36, 0.34)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
        ctx.lineWidth = Math.max(0.9, 1.4 * sc);
        ctx.stroke();

        // White GSE Equipment Staging Box safely to starboard-front of stand
        if (sc > 0.25) {
          // Yellow nosewheel stop-bar T
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = Math.max(1.2, 2.0 * sc);
          ctx.beginPath();
          ctx.moveTo(13 * sc, -3.5 * sc);
          ctx.lineTo(13 * sc, 3.5 * sc);
          ctx.stroke();
        }
        ctx.restore();
      });
      ctx.restore();
    }

    // --- PARALLEL RUNWAYS 03L/21R & 03R/21L ---
    AIRPORT.RUNWAYS.forEach((rwy) => {
      const p1 = worldToScreen(rwy.xStart, rwy.y);
      const p2 = worldToScreen(rwy.xEnd, rwy.y);
      const halfH = Math.max(2.5, (rwy.width * 0.5) * camera.scale);
      const rwyLenPx = p2.sx - p1.sx;

      ctx.fillStyle = '#62686c';
      ctx.fillRect(p1.sx, p1.sy - halfH - 1.5, rwyLenPx, halfH * 2 + 3);
      ctx.fillStyle = '#383b3e';
      ctx.fillRect(p1.sx, p1.sy - halfH, rwyLenPx, halfH * 2);
      ctx.strokeStyle = '#b9bfc3';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(p1.sx, p1.sy - halfH, rwyLenPx, halfH * 2);

      // Threshold piano-key stripes & TDZ aiming blocks when zoomed in
      if (!isFarLabelZoom()) {
        const stripeLen = Math.max(4, 38 * camera.scale);
        ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
        for (let s = -3; s <= 3; s++) {
          if (s === 0) continue;
          const syOff = p1.sy + (s / 4.2) * halfH;
          const barH = Math.max(1.0, 2.2 * camera.scale);
          ctx.fillRect(p1.sx + 4 * camera.scale, syOff - barH * 0.5, stripeLen, barH);
          ctx.fillRect(p2.sx - 4 * camera.scale - stripeLen, syOff - barH * 0.5, stripeLen, barH);
        }
        // Aiming point blocks at +/-1500m
        const tdz03 = worldToScreen(-1500, rwy.y);
        const tdz21 = worldToScreen(1500, rwy.y);
        const aimLen = Math.max(5, 48 * camera.scale);
        const aimH = Math.max(1.5, 5.5 * camera.scale);
        ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
        ctx.fillRect(tdz03.sx - aimLen * 0.5, p1.sy - halfH * 0.52, aimLen, aimH);
        ctx.fillRect(tdz03.sx - aimLen * 0.5, p1.sy + halfH * 0.52 - aimH, aimLen, aimH);
        ctx.fillRect(tdz21.sx - aimLen * 0.5, p1.sy - halfH * 0.52, aimLen, aimH);
        ctx.fillRect(tdz21.sx - aimLen * 0.5, p1.sy + halfH * 0.52 - aimH, aimLen, aimH);
      }

      if (camera.scale > 0.08) {
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([10, 8]);
        ctx.moveTo(p1.sx + 14, p1.sy);
        ctx.lineTo(p2.sx - 14, p2.sy);
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.65)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();

        if (!isFarLabelZoom()) {
          ctx.fillStyle = '#f8fafc';
          ctx.font = `bold ${Math.max(9, Math.min(14, camera.scale * 40))}px Consolas, monospace`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(rwy.thr03.name, p1.sx + 8, p1.sy);
          ctx.textAlign = 'right';
          ctx.fillText(rwy.thr21.name, p2.sx - 8, p2.sy);
        }
      }
    });

    // --- CURVED YELLOW TAXIWAY LEAD-ON / LEAD-OFF ARCS & RUNWAY HOLD-SHORT BARS ---
    if (false && camera.scale > 0.14 && AIRPORT.YELLOW_TAXI_ARCS) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.82)';
      ctx.lineWidth = Math.max(1.1, Math.min(2.3, camera.scale * 3.5));
      AIRPORT.YELLOW_TAXI_ARCS.forEach((arc) => {
        if (!arc || arc.length < 2) return;
        ctx.beginPath();
        arc.forEach(([wx, wy], i) => {
          const p = worldToScreen(wx, wy);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        });
        ctx.stroke();
      });
      ctx.restore();
    }

    if (!isFarLabelZoom() && AIRPORT.HOLD_SHORT_BARS) {
      ctx.save();
      AIRPORT.HOLD_SHORT_BARS.forEach((hb) => {
        const p1 = worldToScreen(hb.x1, hb.y1);
        const p2 = worldToScreen(hb.x2, hb.y2);
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.90)';
        ctx.lineWidth = Math.max(3.2, 5.5 * camera.scale);
        ctx.stroke();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(1.3, 2.2 * camera.scale);
        ctx.stroke();
      });
      ctx.restore();
    }

    if (showTwyNames && !layers.groundNodes && !isFarLabelZoom()) {
      ctx.save();
      ctx.font = `bold ${Math.max(8, Math.min(10.5, camera.scale * 29))}px Consolas, monospace`;
      ctx.lineJoin = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      AIRPORT.TAXIWAYS.forEach((twy) => {
        if (!twy.label) return;
        (twy.labelPositions || []).forEach(([lx, ly]) => {
          const p = worldToScreen(lx, ly);
          ctx.strokeStyle = 'rgba(5, 10, 15, 0.9)';
          ctx.lineWidth = 3;
          ctx.strokeText(twy.label, p.sx, p.sy);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(twy.label, p.sx, p.sy);
        });
      });
      ctx.restore();
    }

    if (serverState.puddles && serverState.puddles.length > 0) {
      ctx.save();
      serverState.puddles.forEach((pdl) => {
        const p = worldToScreen(pdl.x, pdl.y);
        const rPx = Math.max(4, pdl.radius * camera.scale);
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy, rPx * 1.25, rPx * 0.85, 0.25, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.8)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      });
      ctx.restore();
    }

    if (serverState.constructionZones && serverState.constructionZones.length > 0) {
      ctx.save();
      const blinkOn = Math.floor((nowMs || 0) / 360) % 2 === 0;
      serverState.constructionZones.forEach((cz) => {
        const p = worldToScreen(cz.x, cz.y);
        const wPx = Math.max(14, cz.length * camera.scale);
        const hPx = Math.max(10, cz.width * camera.scale);
        ctx.save();
        ctx.translate(p.sx, p.sy);
        ctx.rotate(cz.angleRad || 0);

        ctx.fillStyle = 'rgba(234, 88, 12, 0.24)';
        ctx.fillRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);

        // Red-white hazard perimeter border
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.4;
        ctx.strokeRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);
        ctx.setLineDash([7, 7]);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2.0;
        ctx.strokeRect(-wPx * 0.5, -hPx * 0.5, wPx, hPx);
        ctx.setLineDash([]);

        // Big yellow ICAO Closed Surface "X"
        const xHalf = Math.min(wPx * 0.28, hPx * 0.36);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = Math.max(2.2, Math.min(5, camera.scale * 12));
        ctx.beginPath();
        ctx.moveTo(-xHalf, -xHalf); ctx.lineTo(xHalf, xHalf);
        ctx.moveTo(xHalf, -xHalf); ctx.lineTo(-xHalf, xHalf);
        ctx.stroke();

        // Flashing amber corner warning beacons
        if (blinkOn) {
          ctx.fillStyle = '#fbbf24';
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
            ctx.beginPath();
            ctx.arc(sx * wPx * 0.5, sy * hPx * 0.5, 3.0, 0, Math.PI * 2);
            ctx.fill();
          });
        }

        // Mini animated construction vehicles inside the fenced boundary!
        const t = (nowMs || 0) * 0.00055;
        const truckX = Math.sin(t * 1.4) * (wPx * 0.30);
        const dozerX = Math.cos(t * 0.9) * (wPx * 0.22);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(truckX - 4, -hPx * 0.24 - 2.5, 8, 5);
        ctx.fillRect(dozerX - 3.5, hPx * 0.24 - 2.5, 7, 5);

        ctx.rotate(-(cz.angleRad || 0));
        ctx.fillStyle = '#fed7aa';
        ctx.font = 'bold 9.5px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`🚧 ${cz.label || 'İNŞAAT KAPALI'}`, 0, -hPx * 0.5 - 6);
        ctx.restore();
      });
      ctx.restore();
    }

    if (camera.scale > 0.06) {
      const tp = worldToScreen(AIRPORT.TOWER.x, AIRPORT.TOWER.y);
      ctx.save();
      ctx.beginPath();
      ctx.arc(tp.sx, tp.sy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#aab1b6';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = '#e5e7e9';
      ctx.stroke();
      if (camera.scale > 0.12) {
        ctx.fillStyle = '#bae6fd';
        ctx.font = 'bold 4.75px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TWR', tp.sx, tp.sy + 9);
      }
      ctx.restore();
    }

    // Seçili olmayan uçakların aktif komut rotaları: soluk gösterilir
    renderAcMap.forEach((oac) => {
      if (oac.id !== selectedAircraftId) drawFaintRoute(oac);
    });

    if (selectedAircraftId) {
      const selAc = renderAcMap.get(selectedAircraftId);
      if (selAc) {
        drawSelectedAircraftRoute(selAc);
      }
    }

    const dotCtxNow = dotContext();
    AIRPORT.WAYPOINTS.forEach((wp) => {
      if (wp.type === 'ground' && !layers.groundNodes) return;
      if (wp.type === 'air' && !layers.airNodes) return;
      const isHovered = false; // fare ile üzerine gelince sarı/isim gösterimi kapatıldı
      const inDraftIdx = draftRoute.indexOf(wp.id);

      if ((isHiddenAirDot(wp) || isHiddenGroundDot(wp)) && inDraftIdx < 0) return;
      if (isDotSuppressedByContext(wp, dotCtxNow) && inDraftIdx < 0) return;
      const patternKeepDot = wp.type === 'ground' && PATTERN_ZOOM_KEEP_IDS.has(wp.id) && !(hide03L21R && PATTERN_ZOOM_KEEP_IDS_UPPER.has(wp.id));
      if (wp.type === 'ground' && !dotCtxNow.followMe && isFarLabelZoom() && !patternKeepDot && !isHovered && inDraftIdx < 0) return;
      if (wp.type === 'ground' && wp.isSubNode && !patternKeepDot && isFarLabelZoom() && !isHovered && inDraftIdx < 0) return;
      if ((wp.category === 'stand' || wp.category === 'pushback') && isFarLabelZoom() && !isHovered && inDraftIdx < 0) return;

      const p = worldToScreen(wp.x, wp.y);
      if (p.sx < -30 || p.sx > W + 30 || p.sy < -30 || p.sy > H + 30) return;

      if (wp.type === 'ground') {
        const isPb = wp.category === 'pushback';
        const isStand = wp.category === 'stand';
        // Park pozisyonu noktaları eski boyutta kalır; diğer tüm hareket noktaları tek boyutta
        const baseR = isStand
          ? Math.max(2.8, Math.min(4.8, camera.scale * 13))
          : Math.max(2.4, Math.min(4.0, camera.scale * 11));
        const greenR = Math.max(4.6, Math.min(6.9, camera.scale * 25.3)); // yakınlaşınca aşırı büyümesin, uzakta da fark edilsin
        const dimRed = !selectedAircraftId && !patternKeepDot && inDraftIdx < 0; // uçak seçili değilken küçük ve soluk
        const r = isHovered ? 6.5 : patternKeepDot ? greenR : inDraftIdx >= 0 ? 5.8 : dimRed ? baseR * 0.65 : baseR;
        ctx.globalAlpha = dimRed ? 0.45 : 1;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.fillStyle = isHovered ? '#fde047' : isPb ? '#ef4444' : patternKeepDot ? '#c1fdc2' : wp.isSubNode ? 'rgba(248, 113, 113, 0.85)' : '#ef4444';
        ctx.fill();
        ctx.lineWidth = isStand ? 1.1 : 1.0;
        ctx.strokeStyle = patternKeepDot ? '#3f6b40' : '#450a0a';
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Crisp stand number label when zoomed in on apron
        if (wp.category === 'stand' && wp.standNum && !isFarLabelZoom() && !isHovered && inDraftIdx < 0) {
          // Boyut: meydan zoomunda 9px (eski varsayılan), maksimum zoomda 18px (2x), arası doğrusal
          const gW = cssW || window.innerWidth, gH = cssH || window.innerHeight - 46;
          const sGround = Math.min(gW / 4250, gH / 1450);
          const tt = Math.max(0, Math.min(1, (camera.scale - sGround) / Math.max(0.01, camera.maxScale - sGround)));
          const fpx = 9 + 9 * tt;
          // Konum: park eksenine simetrik, kuyruğun arkasında (ERA çokgeninin dışında); yazı eksene dik
          const nose = typeof wp.standNoseAngleRad === 'number' ? wp.standNoseAngleRad : Math.PI * 0.5;
          const dist = 23 * camera.scale + 5 + fpx * 0.6;
          let ta = nose + Math.PI / 2;
          if (Math.cos(ta) < -0.001) ta += Math.PI;
          ctx.save();
          ctx.translate(p.sx - Math.cos(nose) * dist, p.sy - Math.sin(nose) * dist);
          ctx.rotate(ta);
          ctx.font = `bold ${fpx}px Consolas, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#ffffff';
          ctx.fillText(wp.standNum, 0, 0);
          ctx.restore();
        }
      } else {
        const isOuterNm = wp.category === 'outer_nm';
        const is5nm = /^([NS]|[WE]_(03|21)[LR])_5NM$/.test(wp.id);
        const baseR = is5nm ? 4.2 : wp.isSubNode ? 1.7 : isOuterNm ? 2.8 : 2.4;
        const r = isHovered ? 6.2 : inDraftIdx >= 0 ? 4.8 : baseR;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.globalAlpha = inDraftIdx >= 0 ? 1 : 0.8;
        ctx.fillStyle = isHovered ? '#e5e7e9' : '#aab1b6';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#e5e7e9';
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Seçim sırası: nokta üstte çizildiği için numara burada yazılır
      if (inDraftIdx >= 0) {
        ctx.fillStyle = wp.type === 'air' || patternKeepDot ? '#091017' : '#ffffff';
        ctx.font = 'bold 8px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(inDraftIdx + 1), p.sx, p.sy + 0.5);
        ctx.textBaseline = 'alphabetic';
      }

      const showLbl =
        isHovered ||
        (inDraftIdx < 0 && !wp.isSubNode && layers.labels && (wp.category === 'outer_nm' || (wp.type === 'air' ? camera.scale > 0.08 : !isFarLabelZoom())));

      if (showLbl) {
        ctx.font = wp.category === 'outer_nm' || isHovered ? 'bold 10px Consolas, monospace' : '9.5px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = wp.type === 'air' ? '#7dd3fc' : '#fca5a5';
        const txt = wp.category === 'outer_nm' ? `${wp.label} (${wp.altFt}FT)` : wp.label;
        ctx.fillText(txt, p.sx, p.sy - 10);
      }
    });


    // Yer noktaları açıkken taxiway isimleri noktaların altında kalmasın: yola yan tarafa, noktaların ÜSTÜNE çiz
    if (showTwyNames && layers.groundNodes && !isFarLabelZoom()) {
      ctx.save();
      ctx.font = `bold ${Math.max(8, Math.min(10.5, camera.scale * 29))}px Consolas, monospace`;
      ctx.lineJoin = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      AIRPORT.TAXIWAYS.forEach((twy) => {
        if (!twy.label) return;
        const pts = twy.points || [];
        (twy.labelPositions || []).forEach(([lx, ly]) => {
          let seg = null;
          let bestD = Infinity;
          for (let i = 0; i < pts.length - 1; i++) {
            const x0 = pts[i][0], y0 = pts[i][1], x1 = pts[i + 1][0], y1 = pts[i + 1][1];
            const sdx = x1 - x0, sdy = y1 - y0;
            const l2 = sdx * sdx + sdy * sdy || 1;
            const t = Math.max(0, Math.min(1, ((lx - x0) * sdx + (ly - y0) * sdy) / l2));
            const d = Math.hypot(lx - (x0 + t * sdx), ly - (y0 + t * sdy));
            if (d < bestD) { bestD = d; seg = [sdx, sdy]; }
          }
          let nx = 0, ny = -1;
          if (seg) {
            const len = Math.hypot(seg[0], seg[1]) || 1;
            nx = -seg[1] / len;
            ny = seg[0] / len;
            if (Math.abs(seg[1]) > Math.abs(seg[0]) * 1.5) {
              if (nx < 0) { nx = -nx; ny = -ny; }
            } else if (ny > 0) {
              nx = -nx; ny = -ny;
            }
          }
          const p = worldToScreen(lx, ly);
          const dist = ((twy.width || 24) / 2) * camera.scale + 11;
          const cx = p.sx + nx * dist;
          const cy = p.sy + ny * dist;
          // Kutusuz beyaz yazı; noktaların üstünde okunsun diye ince koyu kontur
          ctx.strokeStyle = 'rgba(5, 10, 15, 0.9)';
          ctx.lineWidth = 3;
          ctx.strokeText(twy.label, cx, cy);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(twy.label, cx, cy);
        });
      });
      ctx.restore();
    }

    // Interpolate aircraft positions & prepare label layout pass (Req #6: Overlap Prevention + Draggable Labels)
    const unitList = [];
    for (const ac of renderAcMap.values()) {
      ac.rx += (ac.x - ac.rx) * 0.28;
      ac.ry += (ac.y - ac.ry) * 0.28;
      let dH = ac.headingRad - ac.rHeading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      ac.rHeading += dH * 0.42;
      unitList.push(ac);
    }

    // Çağrı adı etiketi her durumda en son konumlandığı yerde (dünya konumunda) kalır; uçak nereye giderse gitsin yerinden oynamaz.
    // Etiketi elle sürüklersen yeni konumu bırakıldığı yer olur; çift tık varsayılan konuma döndürür.
    const liveIds = new Set();
    for (let i = 0; i < unitList.length; i++) {
      const u = unitList[i];
      liveIds.add(u.id);
      const isFm = u.unitType === 'FOLLOW_ME';
      updateTagZone(u);
      let born = tagSpawn.get(u.id);
      if (!born) tagSpawn.set(u.id, born = { x: u.x, y: u.y, left: (u.z || 0) > 2.5 });
      if (!born.left && ((u.z || 0) > 2.5 || Math.hypot(u.x - born.x, u.y - born.y) > 5)) born.left = true;
      u._tagAdj = false;
      const isPlane = !SIM.isGroundVehicleUnit(u.unitType);
      const onGnd = (u.z || 0) <= 2.5;
      if (onGnd) seenGround.add(u.id);
      else {
        seenAirborne.add(u.id);
        if (seenGround.has(u.id)) seenDeparted.add(u.id);
      }
      // Havada meydana giren uçak: tam iniş yapana kadar yapışık (pas geçme / touch and go dahil)
      if (isPlane && !onGnd && noGoPolyContains(LABEL_NOGO_WORLD, u.rx, u.ry)) airfieldStick.add(u.id);
      else if (onGnd && !u.touchGo) airfieldStick.delete(u.id);
      if (isPlane && onGnd) { tagWasOnGround.add(u.id); tagAirFollow.delete(u.id); }
      else if (isPlane && tagWasOnGround.delete(u.id)) {
        // Teker keser kesmez: bekleme/sabit konum silinir, etiket uçağa yapışır
        tagAirFollow.add(u.id);
        freeTagHold.delete(u.id);
      }
      if ((draggingTag && draggingTag.id === u.id) || (touchState && touchState.id === u.id)) {
        // Elle çekilen etiket (10 NM'den gelen / orbitteki uçak): bırakıldıktan 10 sn sonra uçağın yanına döner
        if (u._tagMode) tagHold.set(u.id, { releaseAt: null, sig: tagCmdSig(u) });
        orbitLabelAnchor.delete(u.id);
        if (!u._tagMode && !SIM.isGroundVehicleUnit(u.unitType)) freeTagHold.set(u.id, null);
        if (isFm) { followMeFree.add(u.id); followMeReleaseAt.delete(u.id); }
        continue;
      }
      // Sürükleme bırakıldıktan 5 sn sonra Follow Me etiketi tekrar marker'ın üstüne döner
      if (isFm && followMeFree.has(u.id)) {
        const nowT = Date.now();
        if (!followMeReleaseAt.has(u.id)) followMeReleaseAt.set(u.id, nowT);
        else if (nowT - followMeReleaseAt.get(u.id) >= 5000) {
          followMeFree.delete(u.id);
          followMeReleaseAt.delete(u.id);
          orbitLabelAnchor.delete(u.id);
        }
      }
      if (isFm && !followMeFree.has(u.id)) {
        // Follow Me: etiket varsayılan olarak marker'ın tam üstünde, hareketle birlikte gider
        const fmInfo = getUnitTagLines(u);
        labelOffsets.set(u.id, { dx: -fmInfo.w * 0.5, dy: -fmInfo.h - 7, pinned: true });
        orbitLabelAnchor.delete(u.id);
        continue;
      }
      if (freeTagHold.has(u.id)) {
        const nowT = Date.now();
        if (freeTagHold.get(u.id) === null) freeTagHold.set(u.id, nowT);
        const snapOn = !onGnd ? (tagSnap && (airfieldStick.has(u.id) || tagAirFollow.has(u.id) || acFlightDir(u) === 'DEP')) : (gndTagSnap && u.speedKt > 0); // yerde yalnızca hareket ederken yapışır
        const sigNow = tagCmdSig(u);
        if (gndTagSig.has(u.id) && gndTagSig.get(u.id) !== sigNow) freeTagHold.set(u.id, nowT);
        gndTagSig.set(u.id, sigNow);
        if (snapOn && nowT - freeTagHold.get(u.id) >= TAG_HOLD_INBOUND_MS) {
          gndTagSig.delete(u.id);
          freeTagHold.delete(u.id);
          labelOffsets.delete(u.id);
          orbitLabelAnchor.delete(u.id);
          labelAnchorReset.add(u.id);
        }
      }
      if (u._tagMode) {
        const hold = tagHold.get(u.id);
        if (hold) {
          const nowT = Date.now();
          const sigNow = tagCmdSig(u);
          if (hold.releaseAt === null) hold.releaseAt = nowT;
          if (sigNow !== hold.sig) { hold.sig = sigNow; hold.releaseAt = nowT; } // yeni komut: 10 sn daha beklesin
          if (tagSnap && nowT - hold.releaseAt >= (u._tagMode === 'pattern' ? TAG_HOLD_PATTERN_MS : u._tagMode === 'escort' ? TAG_HOLD_INBOUND_MS : TAG_HOLD_MS)) { tagHold.delete(u.id); orbitLabelAnchor.delete(u.id); }
        }
        if (!tagHold.has(u.id) && u._tagMode !== 'pattern') {
          const o = adjacentTagOffset(u, u._tagMode);
          labelOffsets.set(u.id, { dx: o.dx, dy: o.dy, pinned: true });
          orbitLabelAnchor.delete(u.id);
          u._tagAdj = true;
          continue;
        }
        // elle çekilmiş: aşağıdaki serbest konum koduna düşer (etiket bıraktığın yerde kalır)
      } else if (tagHold.has(u.id)) {
        tagHold.delete(u.id);
      }
      if (u._tagZone === 'pattern' && !tagHold.has(u.id)) {
        // Paternde: etiket uçağın hemen dışında (kuzey: üst, güney: alt, batı/doğu base: yan) ve onunla birlikte hareket eder
        u._tagAdj = true;
        const inf = getUnitTagLines(u);
        const g = 13;
        let dx = -inf.w * 0.5, dy = -inf.h - g;
        if (u._patEdge === 'S') { dy = g; }
        else if (u._patEdge === 'W') { dx = -inf.w - g; dy = -inf.h * 0.5; }
        else if (u._patEdge === 'E') { dx = g; dy = -inf.h * 0.5; }
        labelOffsets.set(u.id, { dx, dy, pinned: true });
        orbitLabelAnchor.delete(u.id);
        continue;
      }
      if (airfieldStick.has(u.id) && !freeTagHold.has(u.id) && !tagHold.has(u.id)) {
        u._tagAdj = true;
        const inf = getUnitTagLines(u);
        labelOffsets.set(u.id, { dx: -inf.w * 0.5, dy: 13, pinned: true });
        orbitLabelAnchor.delete(u.id);
        continue;
      }
      // Yerdeki ve yeni kalkan uçak: etiket uçağın altında, onunla birlikte hareket eder
      if (isPlane && !freeTagHold.has(u.id) && !tagHold.has(u.id) && (onGnd || (tagSnap && tagAirFollow.has(u.id)))) {
        u._tagAdj = true;
        labelAnchorReset.delete(u.id); // tıklayınca etiket o an bulunduğu yerde kalsın
        const inf = getUnitTagLines(u);
        labelOffsets.set(u.id, { dx: -inf.w * 0.5, dy: 13, pinned: true });
        orbitLabelAnchor.delete(u.id);
        continue;
      }
      const pp = worldToScreen(u.rx, u.ry);
      let anc = orbitLabelAnchor.get(u.id);
      if (!anc) {
        const useDefault = labelAnchorReset.has(u.id);
        labelAnchorReset.delete(u.id);
        let cur = (!useDefault && resolvedTagPos.get(u.id)) || null;
        if (!cur) {
          // Varsayılan konum: meydanın (apron/bina) içine düşüyorsa uçağa en yakın dış noktaya al
          cur = { x: pp.sx + 13, y: pp.sy - 30 };
          if (!SIM.isGroundVehicleUnit(u.unitType)) {
            const inf = getUnitTagLines(u);
            const spot = findLabelSpotOutsideApron(pp.sx, pp.sy, cur.x, cur.y, inf.w, inf.h, W, H);
            if (spot) cur = spot;
          }
        }
        const w0 = screenToWorld(cur.x, cur.y);
        anc = { wx: w0.wx, wy: w0.wy };
        orbitLabelAnchor.set(u.id, anc);
      }
      const a = worldToScreen(anc.wx, anc.wy);
      labelOffsets.set(u.id, { dx: a.sx - pp.sx, dy: a.sy - pp.sy, pinned: true, s: camera.scale });
    }
    for (const id of Array.from(orbitLabelAnchor.keys())) {
      if (!liveIds.has(id)) { orbitLabelAnchor.delete(id); labelOffsets.delete(id); }
    }
    for (const id of Array.from(followMeFree)) { if (!liveIds.has(id)) followMeFree.delete(id); }
    for (const id of Array.from(tagSpawn.keys())) { if (!liveIds.has(id)) tagSpawn.delete(id); }
    for (const id of Array.from(tagZoneState.keys())) { if (!liveIds.has(id)) tagZoneState.delete(id); }
    for (const id of Array.from(tagModeState.keys())) { if (!liveIds.has(id)) tagModeState.delete(id); }
    for (const id of Array.from(tagHold.keys())) { if (!liveIds.has(id)) tagHold.delete(id); }

    const tagLayout = computeLabelLayout(unitList, W, H);
    for (let i = 0; i < unitList.length; i++) {
      drawUnitTarget(unitList[i], nowMs || 0, tagLayout.get(unitList[i].id));
    }

    drawIntersectionTakeoffDist();

    // Live animate ATIS drawer wind rose needle when drawer is visible!
    if (!atisDrawer.classList.contains('hidden')) {
      const a = serverState.atis || {};
      const targetDir = a.liveWindDir ?? a.windDir ?? 30;
      const targetSpd = a.liveWindSpeed ?? a.windSpeed ?? 12;
      let dAng = ((targetDir - adminAnimWindDir + 540) % 360) - 180;
      adminAnimWindDir = ((adminAnimWindDir + dAng * 0.14) % 360 + 360) % 360;
      adminAnimWindSpd = targetSpd;
      drawAdminWindRose(adminAnimWindDir, adminAnimWindSpd, {
        baseDir: a.windDir ?? 30,
        varSpan: a.windVarSpan ?? 15,
        isVrb: !!a.windVariable,
        isGust: !!a.windGustOn,
        gustMax: a.windGustSpeed ?? 22
      });
    }

    drawExtdLines();
    drawAirRings(nowMs || performance.now());
    updateRunwayIncursions(nowMs || performance.now());
    drawIncursionAlerts(W, nowMs || performance.now());
    drawCornerWindRose(W - 83, H - 83, serverState.atis || {});
    drawCornerExtras(serverState.atis || {});
    requestAnimationFrame(renderRadar);
  }

  // Kavşak kalkışı: seçili uçak E1/D1/C1/B1 taksi yoluna girip pist yönünde ilerlerken (bekleme noktasına kadar)
  // o noktanın yanına kalan pist mesafesi yazılır
  const XTO_POINTS = [
    { x: -1180, y: 46, m: 3250, sides: ['R'], path: [[-1180, 0], [-1180, 210]] },  // E1 (03R)
    { x: -890, y: 46, m: 3042, sides: ['R'], path: [[-890, 0], [-890, 210]] },     // D1 (03R)
    { x: -197, y: 46, m: 1876, sides: ['L', 'R'], path: [[-230, 0], [-80, 210]] }, // C1 (03R ve 21R)
    { x: 986, y: 46, m: 2752, sides: ['L'], path: [[940, 0], [1005, 65], [1012, 125], [965, 175], [880, 210]] } // B1 (21R)
  ];
  function distToPath(px, py, pts) {
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const dx = x2 - x1, dy = y2 - y1;
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)));
    }
    return best;
  }
  function drawIntersectionTakeoffDist() {
    if (!selectedAircraftId) return;
    const ac = renderAcMap.get(selectedAircraftId);
    if (!ac || SIM.isGroundVehicleUnit(ac.unitType) || ac.z > 2.5) return;
    // Pist yönüne (y azalan) giden uçak; taksi yoluna girmiş (y<=195) ve bekleme çizgisini geçmemiş (y>=40)
    if (Math.sin(ac.rHeading) > -0.3 || ac.ry > 195 || ac.ry < 40) return;
    for (const hp of XTO_POINTS) {
      if (distToPath(ac.rx, ac.ry, hp.path) > 28) continue;
      const p = worldToScreen(hp.x, hp.y);
      ctx.save();
      ctx.font = 'bold 14px Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f0abfc';
      ctx.strokeStyle = '#0b0f14';
      ctx.lineWidth = 3;
      const txt = hp.m + 'm';
      hp.sides.forEach((sd) => {
        ctx.textAlign = sd === 'R' ? 'left' : 'right';
        const tx = p.sx + (sd === 'R' ? 14 : -14);
        ctx.strokeText(txt, tx, p.sy);
        ctx.fillText(txt, tx, p.sy);
      });
      ctx.restore();
      break;
    }
  }

  // ---- Patern bölge kuralları (çağrı adı) ----
  // 'pattern': paternde (downwind/base) uçan uçak; etiketi uçağın hemen dışında (üst/alt/yan) onu takip eder, patern içine giremez.
  // 'inside': yerdeki uçak (veya kalkıp henüz patern çizgilerinden çıkmamış); etiketi patern dışına çıkamaz.
  // Final yapıp inen uçak: kısıt yok, etiket patern içine girebilir.
  function patternHalf() { return { px: AIRPORT.PAT_X || 3404, py: AIRPORT.PAT_Y || 1460 }; }

  function updateTagZone(u) {
    if (SIM.isGroundVehicleUnit(u.unitType)) { u._tagZone = null; u._patEdge = null; u._tagMode = null; return; }
    const { px, py } = patternHalf();
    const airborne = (u.z || 0) > 2.5;
    const prev = tagZoneState.get(u.id) || null;
    let zone = null, edge = null;
    if (!airborne) {
      zone = 'inside';
    } else {
      const hx = Math.abs(Math.cos(u.rHeading)), hy = Math.abs(Math.sin(u.rHeading));
      const maxD = prev === 'pattern' ? 550 : 450;
      const minT = prev === 'pattern' ? 0.45 : 0.6;
      const edges = [
        { id: 'N', d: Math.abs(u.ry + py), ok: Math.abs(u.rx) <= px + maxD, t: hx },
        { id: 'S', d: Math.abs(u.ry - py), ok: Math.abs(u.rx) <= px + maxD, t: hx },
        { id: 'W', d: Math.abs(u.rx + px), ok: Math.abs(u.ry) <= py + maxD, t: hy },
        { id: 'E', d: Math.abs(u.rx - px), ok: Math.abs(u.ry) <= py + maxD, t: hy }
      ].filter((e) => e.ok && e.d <= maxD && e.t >= minT).sort((a, b) => a.d - b.d);
      if (edges.length) {
        zone = 'pattern';
        edge = edges[0].id;
      } else if (prev === 'inside' && Math.abs(u.rx) <= px && Math.abs(u.ry) <= py) {
        zone = 'inside'; // kalkış sonrası patern çizgilerinden çıkana kadar
      }
    }
    // Takip biçimi: orbit > patern > 10 NM'den gelen (uçağın sağında)
    const prevMode = tagModeState.get(u.id) || null;
    let mode = null;
    const orbiting = airborne && u.orbitCenter && (u.activeCommand === 'ORBIT_L' || u.activeCommand === 'ORBIT_R' || u.activeCommand === 'ORBIT');
    if (orbiting) {
      mode = 'orbit';
      zone = (prev === 'inside' && Math.abs(u.rx) <= px && Math.abs(u.ry) <= py) ? 'inside' : null;
      edge = null;
    } else if (zone === 'pattern') {
      mode = 'pattern';
    } else if (airborne && zone === null) {
      const tx = -u.rx, ty = -(u.ry + 105);
      const dist = Math.hypot(tx, ty);
      if (dist <= 10 * AIRPORT.NM_TO_M && dist > 1) {
        const cosIn = (Math.cos(u.rHeading) * tx + Math.sin(u.rHeading) * ty) / dist;
        if (cosIn > (prevMode === 'escort' ? -0.2 : 0.2)) mode = 'escort';
      }
    }
    u._tagZone = zone;
    u._patEdge = edge;
    u._tagMode = mode;
    tagZoneState.set(u.id, zone);
    tagModeState.set(u.id, mode);
  }

  // Komut imzası: yeni komut/rota verilince değişir (elle çekilmiş etiketin süresini yeniler)
  function tagCmdSig(u) {
    const r = Array.isArray(u.activeRoute) ? u.activeRoute.map((w) => (w && w.id ? w.id : '') + ':' + Math.round((w && w.x) || 0) + ',' + Math.round((w && w.y) || 0)).join(';') : '';
    return String(u.activeCommand || '') + '|' + r;
  }

  // Etiketin uçağa göre yanındaki konumu: 'escort' = uçağın sağında, 'orbit' = orbitin iç tarafında (merkeze doğru)
  function adjacentTagOffset(u, mode) {
    const inf = getUnitTagLines(u);
    const g = 14;
    let ux, uy, cap = Infinity;
    if (mode === 'orbit' && u.orbitCenter) {
      const pp = worldToScreen(u.rx, u.ry);
      const c = worldToScreen(u.orbitCenter.x, u.orbitCenter.y);
      const vx = c.sx - pp.sx, vy = c.sy - pp.sy;
      const L = Math.hypot(vx, vy);
      if (L < 0.5) { ux = 0; uy = 1; } else { ux = vx / L; uy = vy / L; }
      cap = Math.max(g, u.orbitCenter.radius * camera.scale);
    } else {
      ux = -Math.sin(u.rHeading); // uçağın sağ tarafı
      uy = Math.cos(u.rHeading);
    }
    const sup = Math.abs(ux) * inf.w * 0.5 + Math.abs(uy) * inf.h * 0.5;
    const dist = Math.min(g + sup, cap);
    return { dx: ux * dist - inf.w * 0.5, dy: uy * dist - inf.h * 0.5 };
  }

  function patternRectScreen() {
    const { px, py } = patternHalf();
    const a = worldToScreen(-px, -py);
    const b = worldToScreen(px, py);
    return { x0: Math.min(a.sx, b.sx), y0: Math.min(a.sy, b.sy), x1: Math.max(a.sx, b.sx), y1: Math.max(a.sy, b.sy) };
  }

  function applyPatternZone(it, R) {
    if (!it.zone) {
      // Patern dışındaki uçağın etiketi patern içine giremez
      const outside = it.sx < R.x0 || it.sx > R.x1 || it.sy < R.y0 || it.sy > R.y1;
      const hit = it.x < R.x1 && it.x + it.w > R.x0 && it.y < R.y1 && it.y + it.h > R.y0;
      if (!outside || !hit) return;
      if (it.sy < R.y0) it.y = R.y0 - it.h - 2;
      else if (it.sy > R.y1) it.y = R.y1 + 2;
      else if (it.sx < R.x0) it.x = R.x0 - it.w - 2;
      else it.x = R.x1 + 2;
      return;
    }
    if (it.zone === 'inside') {
      const m = 3;
      const minX = R.x0 + m, maxX = R.x1 - it.w - m;
      const minY = R.y0 + m, maxY = R.y1 - it.h - m;
      it.x = minX > maxX ? (R.x0 + R.x1 - it.w) / 2 : Math.max(minX, Math.min(maxX, it.x));
      it.y = minY > maxY ? (R.y0 + R.y1 - it.h) / 2 : Math.max(minY, Math.min(maxY, it.y));
    } else if (it.zone === 'pattern') {
      const overlaps = it.x < R.x1 && it.x + it.w > R.x0 && it.y < R.y1 && it.y + it.h > R.y0;
      if (!overlaps) return;
      if (it.edge === 'N') it.y = R.y0 - it.h - 2;
      else if (it.edge === 'S') it.y = R.y1 + 2;
      else if (it.edge === 'W') it.x = R.x0 - it.w - 2;
      else if (it.edge === 'E') it.x = R.x1 + 2;
    }
  }

  // Çağrı adı boyutu: radar merkezine (çemberlerin merkezi) uzaklığa göre.
  // 10 NM ve dışı = 3/10, patern (2 NM) ve içi = 10/10 (mevcut boyut); arası doğrusal.
  const TAG_SIZE_REF = 10, TAG_SIZE_MAX = 12, TAG_SIZE_MIN = 7, TAG_FAR_NM = 10, TAG_NEAR_NM = 2;
  function tagSizeFactor(ac) {
    const dNm = Math.hypot(ac.rx, ac.ry + 105) / AIRPORT.NM_TO_M;
    const t = Math.max(0, Math.min(1, (TAG_FAR_NM - dNm) / (TAG_FAR_NM - TAG_NEAR_NM)));
    const distSize = TAG_SIZE_MIN + (TAG_SIZE_MAX - TAG_SIZE_MIN) * t;
    // Uzaklaştıkça küçül: 10 NM SAHA görünümünde (ve daha uzakta) her çağrı adı en küçük boyuta iner,
    // 5 NM görünümünde ve yakınında mesafeye göre eski boyutunu alır; arası logaritmik.
    const s10 = Math.max(camera.minScale, Math.min(cssW / 43500, cssH / 39500));
    const s5 = Math.max(camera.minScale, Math.min(cssW / 22000, cssH / 20000));
    const z = Math.max(0, Math.min(1, Math.log(camera.scale / s10) / Math.log(Math.max(1.01, s5 / s10))));
    const base = (TAG_SIZE_MIN + (distSize - TAG_SIZE_MIN) * z) / TAG_SIZE_REF;
    // Yerdeki uçak: meydan zoom'una (ground ön ayarı) ve daha yakınına gelene kadar %60 boyut
    if ((ac.z || 0) <= 2.5) {
      const sG = Math.min(cssW / 4250, cssH / 1450);
      const t = Math.max(0, Math.min(1, (camera.scale - sG * 0.85) / (sG * 0.15)));
      return base * (0.6 + 0.4 * t);
    }
    return base;
  }

  // Follow Me çağrı adı kutusu: 0.05 ve altı zoom'da %35, 0.4 ve üstünde %100 (arası logaritmik)
  function followMeTagScale() {
    const t = (Math.log(camera.scale) - Math.log(0.05)) / (Math.log(0.4) - Math.log(0.05));
    return 0.35 + 0.65 * Math.max(0, Math.min(1, t));
  }

  function getUnitTagLines(ac) {
    const isVeh = SIM.isGroundVehicleUnit(ac.unitType);
    const tagAir = (ac.z || 0) > 2.5;
    const ls = isVeh ? 1 : ((tagAir ? ui.airTagZoom : ui.gndTagZoom) ? tagSizeFactor(ac) : 1) * (tagAir ? ui.airTag : ui.gndTag) / 100;
    // Follow Me kutusu zoom'a göre ölçeklenir: uzaklaşınca küçücük kalır, yakınlaşınca tam boyut
    const vs = ac.unitType === 'FOLLOW_ME' ? followMeTagScale() : 1;
    const line1 = ac.callsign || '';
    const line2 = !isVeh ? (ac.aircraftType || '') : '';
    ctx.font = isVeh ? `${8.5 * vs}px Consolas, monospace` : `bold ${15 * ls}px Consolas, monospace`;
    const w1 = ctx.measureText(line1).width;
    let w2 = 0;
    if (!isVeh && line2) {
      ctx.font = `${11 * ls}px Consolas, monospace`;
      w2 = ctx.measureText(line2).width;
    }
    const w = Math.max(w1, w2) + (isVeh ? 8 * vs : 14 * ls);
    const line3 = !isVeh && ac.isLocal ? 'LOCAL' : '';
    const h = isVeh ? 14 * vs : (line2 ? 34 * ls : 23 * ls) + (line3 ? 12 * ls : 0);
    return { line1, line2, line3, w, h, small: isVeh, ls, vs };
  }

  // Seçili unsur paneli = yasaklı bölge. Panelin o anki gerçek kutusu kullanılır:
  // "Bilgiler" alanı kapalıyken panel küçülür, yasaklı bölge de küçülür.
  // Rota taslağı penceresi: QNH kutusuyla aynı genişlikte, alt kenarı QNH'nin 4px üstünde,
  // üst kenarı komut panelinin üst kenarıyla aynı hizada.
  function positionRouteBox() {
    if (!routeStatusBox || !aircraftPanel || aircraftPanel.classList.contains('hidden')) return;
    const pr = aircraftPanel.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    if (pr.width < 2 || cr.width < 2) return;
    const lay = cornerLayout();
    const left = cr.left + lay.qnh.x;
    const bottomEdge = cr.top + lay.qnh.y - 4;
    let top = pr.top;
    let height = bottomEdge - top;
    if (window.innerWidth <= 1100) { // dar ekran: panelin hemen üstünde
      height = 40;
      top = pr.top - height - 6;
    } else if (height < 34) { // çok alçak panel: alt kenar QNH'de kalır, yukarı doğru uzar
      height = 34;
      top = bottomEdge - height;
    }
    const s = routeStatusBox.style;
    s.left = left + 'px';
    s.top = top + 'px';
    s.width = lay.qnh.w + 'px';
    s.height = height + 'px';
    s.right = 'auto';
    s.bottom = 'auto';
  }
  window.addEventListener('resize', positionRouteBox);

  let panelWall = null;
  // Komut paneli etiketleri itmez: açılınca çağrı adları yerinden zıplamasın (panelin altında kalır)
  function readPanelWall() {
    panelWall = null;
  }

  // Etiketi panelin içine sokmaz; en yakın uygun kenara (sol / sağ / üst) kaydırır.
  function pushRectOutOfPanel(it, W, H) {
    const wall = panelWall;
    if (!wall) return false;
    const pad = 6;
    const wL = wall.x - pad;
    const wR = wall.x + wall.w + pad;
    const wT = wall.y - pad;
    const wB = wall.y + wall.h + pad;
    if (!(it.x + it.w > wL && it.x < wR && it.y + it.h > wT && it.y < wB)) return false;
    const maxX = W - it.w - 4;
    const maxY = H - it.h - 4;
    const cands = [
      { x: wL - it.w, y: it.y },
      { x: wR, y: it.y },
      { x: it.x, y: wT - it.h },
      { x: it.x, y: wB }
    ].filter((c) => c.x >= 4 && c.x <= maxX && c.y >= 4 && c.y <= maxY);
    if (cands.length) {
      cands.sort((a, b) => (Math.abs(a.x - it.x) + Math.abs(a.y - it.y)) - (Math.abs(b.x - it.x) + Math.abs(b.y - it.y)));
      it.x = cands[0].x;
      it.y = cands[0].y;
    } else {
      it.y = Math.max(4, wT - it.h);
    }
    return true;
  }

  // Sağ alt köşedeki yasaklı bölgeler (rüzgar gülü, yağmur düğmesi, QNH, saat) + seçili unsur paneli
  function labelWallRects() {
    const { cx, cy } = windWidgetCenter();
    const lay = cornerLayout();
    const pad = 4;
    const raw = [{ x: cx - 75, y: cy - 75, w: 150, h: 150 }, lay.rain, lay.qnh, lay.time];
    const rects = raw.map((r) => ({ L: r.x - pad, R: r.x + r.w + pad, T: r.y - pad, B: r.y + r.h + pad }));
    if (panelWall) {
      const pp = 6;
      rects.push({ L: panelWall.x - pp, R: panelWall.x + panelWall.w + pp, T: panelWall.y - pp, B: panelWall.y + panelWall.h + pp });
    }
    return rects;
  }

  function rectHitsWall(x, y, w, h, rects) {
    for (let k = 0; k < rects.length; k++) {
      const r = rects[k];
      if (x + w > r.L && x < r.R && y + h > r.T && y < r.B) return r;
    }
    return null;
  }

  // Etiket köşede duvarın içine sıkışırsa (en yakın çıkış ekran dışına düşer): ekranın içinde kalan,
  // hiçbir duvara değmeyen ve başlangıç yerine en yakın boş noktayı bulur.
  function findFreeLabelSpot(x0, y0, w, h, rects, W, H) {
    const minX = 4, maxX = W - w - 4, minY = 4, maxY = H - h - 4;
    let best = null;
    const visit = (x, y, depth) => {
      const hit = rectHitsWall(x, y, w, h, rects);
      if (!hit) {
        const cost = Math.abs(x - x0) + Math.abs(y - y0);
        if (!best || cost < best.cost) best = { x, y, cost };
        return;
      }
      if (depth >= 3) return;
      const cands = [[hit.L - w, y], [hit.R, y], [x, hit.T - h], [x, hit.B]];
      for (let k = 0; k < cands.length; k++) {
        const nx = cands[k][0], ny = cands[k][1];
        if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
        visit(nx, ny, depth + 1);
      }
    };
    visit(x0, y0, 0);
    return best;
  }

  // Havalimanı bölgesi (dünya koordinatı): uçak etiketleri yalnız doğarken içine konmaz.
  // Muaf: FOLLOW ME, İTFAİYE, TIR, PUSHBACK, İNSAN, AMBULANS (hepsi yer aracı birimi).
  const LABEL_NOGO_WORLD = [
    [-1945,-260],[190,-260],[190,-650],[1340,-650],[1340,-470],[1750,-445],[1855,-385],[1885,-260],[1945,-260],
    [1945,280],[910,280],[910,520],[310,520],[318,590],[-340,1100],[-465,950],[-800,785],[-1160,575],[-1945,575]
  ];
  let labelNoGoScreen = null;
  let labelNoGoBox = null;

  function updateLabelNoGoScreen() {
    const pts = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < LABEL_NOGO_WORLD.length; i++) {
      const s = worldToScreen(LABEL_NOGO_WORLD[i][0], LABEL_NOGO_WORLD[i][1]);
      pts.push([s.sx, s.sy]);
      if (s.sx < minX) minX = s.sx;
      if (s.sx > maxX) maxX = s.sx;
      if (s.sy < minY) minY = s.sy;
      if (s.sy > maxY) maxY = s.sy;
    }
    labelNoGoScreen = pts;
    labelNoGoBox = { minX, minY, maxX, maxY };
  }

  function noGoSegmentHitsRect(ax, ay, bx, by, L, T, R, B) {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    const p = [-dx, dx, -dy, dy];
    const q = [ax - L, R - ax, ay - T, B - ay];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const t = q[i] / p[i];
        if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
      }
    }
    return true;
  }

  function noGoContainsPoint(x, y) {
    const P = labelNoGoScreen;
    let inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const xi = P[i][0], yi = P[i][1], xj = P[j][0], yj = P[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function rectHitsNoGo(x, y, w, h) {
    const P = labelNoGoScreen;
    const bb = labelNoGoBox;
    if (!P || x + w < bb.minX || x > bb.maxX || y + h < bb.minY || y > bb.maxY) return false;
    if (noGoContainsPoint(x + w * 0.5, y + h * 0.5)) return true;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      if (noGoSegmentHitsRect(P[j][0], P[j][1], P[i][0], P[i][1], x, y, x + w, y + h)) return true;
    }
    return false;
  }

  function pushRectOutOfCornerWalls(it, W, H) {
    const pad = 4;
    it.x = Math.max(4, Math.min(W - it.w - 4, it.x));
    it.y = Math.max(4, Math.min(H - it.h - 4, it.y));
    const startX = it.x;
    const startY = it.y;
    const { cx, cy } = windWidgetCenter();
    const lay = cornerLayout();
    const walls = [
      { x: cx - 75, y: cy - 75, w: 150, h: 150 },
      lay.rain,
      lay.qnh,
      lay.time
    ];
    for (let pass = 0; pass < 4; pass++) {
      let hit = false;
      for (let k = 0; k < walls.length; k++) {
        const wall = walls[k];
        const wL = wall.x - pad;
        const wR = wall.x + wall.w + pad;
        const wT = wall.y - pad;
        const wB = wall.y + wall.h + pad;
        if (it.x + it.w > wL && it.x < wR && it.y + it.h > wT && it.y < wB) {
          hit = true;
          const penLeft = (it.x + it.w) - wL;
          const penRight = wR - it.x;
          const penTop = (it.y + it.h) - wT;
          const penBottom = wB - it.y;
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) it.x = wL - it.w;
          else if (minPen === penRight) it.x = wR;
          else if (minPen === penTop) it.y = wT - it.h;
          else it.y = wB;
          it.x = Math.max(4, Math.min(W - it.w - 4, it.x));
          it.y = Math.max(4, Math.min(H - it.h - 4, it.y));
        }
      }
      if (pushRectOutOfPanel(it, W, H)) hit = true;
      if (!hit) break;
    }
    // Eski yöntem etiketi hâlâ yasaklı bölgenin içinde bıraktıysa (köşeye sıkışma), boş yere taşı
    const rects = labelWallRects();
    if (rectHitsWall(it.x, it.y, it.w, it.h, rects)) {
      const spot = findFreeLabelSpot(startX, startY, it.w, it.h, rects, W, H);
      if (spot) {
        it.x = spot.x;
        it.y = spot.y;
      }
    }
  }

  // Yasak bölgenin etiket sütunundaki üst/alt kenarı (dünya y'si)
  function airfieldLabelEdge(x, halfW, up) {
    const P = LABEL_NOGO_WORLD;
    const x1 = x - halfW, x2 = x + halfW;
    let edge = up ? -260 : 280;
    const take = (y) => { edge = up ? Math.min(edge, y) : Math.max(edge, y); };
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [ax, ay] = P[j], [bx, by] = P[i];
      if (bx >= x1 && bx <= x2) take(by);
      if (ax === bx) continue;
      for (const sx of [x1, x2]) {
        if (sx >= Math.min(ax, bx) && sx <= Math.max(ax, bx)) take(ay + ((by - ay) * (sx - ax)) / (bx - ax));
      }
    }
    return edge;
  }

  // Varsayılan etiket konumu için: etiket kutusu apron/bina poligonlarına değiyor mu?
  function rectHitsScreenPoly(x, y, w, h, P) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < P.length; i++) {
      if (P[i][0] < minX) minX = P[i][0];
      if (P[i][0] > maxX) maxX = P[i][0];
      if (P[i][1] < minY) minY = P[i][1];
      if (P[i][1] > maxY) maxY = P[i][1];
    }
    if (x + w < minX || x > maxX || y + h < minY || y > maxY) return false;
    if (noGoPolyContains(P, x + w * 0.5, y + h * 0.5)) return true;
    if (noGoPolyContains(P, x, y) || noGoPolyContains(P, x + w, y) || noGoPolyContains(P, x, y + h) || noGoPolyContains(P, x + w, y + h)) return true;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      if (noGoSegmentHitsRect(P[j][0], P[j][1], P[i][0], P[i][1], x, y, x + w, y + h)) return true;
    }
    return false;
  }

  function noGoPolyContains(P, x, y) {
    let inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const xi = P[i][0], yi = P[i][1], xj = P[j][0], yj = P[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function findLabelSpotOutsideApron(px, py, dx0, dy0, w, h, W, H) {
    const polys = [];
    AIRPORT.APRONS.forEach((ap) => polys.push(ap.polygon.map(([wx, wy]) => { const q = worldToScreen(wx, wy); return [q.sx, q.sy]; })));
    (AIRPORT.BUILDINGS || []).forEach((b) => polys.push(b.polygon.map(([wx, wy]) => { const q = worldToScreen(wx, wy); return [q.sx, q.sy]; })));
    const walls = labelWallRects();
    updateLabelNoGoScreen();
    const free = (x, y) => {
      if (x < 4 || y < 4 || x > W - w - 4 || y > H - h - 4) return false;
      if (rectHitsWall(x, y, w, h, walls)) return false;
      if (rectHitsNoGo(x, y, w, h)) return false;
      for (let k = 0; k < polys.length; k++) if (rectHitsScreenPoly(x, y, w, h, polys[k])) return false;
      return true;
    };
    if (free(dx0, dy0)) return { x: dx0, y: dy0 };
    // Meydanın içinde doğan uçak: etiket uçağın hemen altına, meydanın dışındaki en yakın boş yere iner
    for (let dy = 12; dy <= 1400; dy += 4) {
      for (let k = 0; k <= 40; k++) {
        const dx = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 6;
        const x = px - w * 0.5 + dx, y = py + dy;
        if (free(x, y)) return { x, y };
      }
    }
    // Uçaktan dışa doğru halkalar; ilk tercih varsayılan yön (sağ üst)
    const base = Math.atan2(dy0 + h * 0.5 - py, dx0 + w * 0.5 - px);
    for (let r = 14; r <= 700; r += 6) {
      for (let a = 0; a < 24; a++) {
        const ang = base + (a % 2 ? 1 : -1) * Math.ceil(a / 2) * (Math.PI / 12);
        const x = px + Math.cos(ang) * r - w * 0.5;
        const y = py + Math.sin(ang) * r - h * 0.5;
        if (free(x, y)) return { x, y };
      }
    }
    return null;
  }

  function computeLabelLayout(units, W, H) {
    readPanelWall();
    updateLabelNoGoScreen();
    const patR = patternRectScreen();
    const items = [];
    for (let i = 0; i < units.length; i++) {
      const ac = units[i];
      const p = worldToScreen(ac.rx, ac.ry);
      const info = getUnitTagLines(ac);
      const rawOff = labelOffsets.get(ac.id) || { dx: 13, dy: -30, pinned: false };
      const k = rawOff.s ? camera.scale / rawOff.s : 1;
      // Sürüklenen etiket: ofset kutu MERKEZİNE göre ölçeklenir (kutu piksel sabit, konum dünya/NM sabit)
      const off = rawOff.s
        ? { dx: (rawOff.dx + info.w * 0.5) * k - info.w * 0.5, dy: (rawOff.dy + info.h * 0.5) * k - info.h * 0.5, pinned: rawOff.pinned }
        : { dx: rawOff.dx, dy: rawOff.dy, pinned: rawOff.pinned };
      items.push({
        id: ac.id,
        sx: p.sx,
        sy: p.sy,
        x: p.sx + off.dx,
        y: p.sy + off.dy,
        baseX: p.sx + off.dx,
        baseY: p.sy + off.dy,
        w: info.w,
        h: info.h,
        pinned: !!off.pinned,
        veh: SIM.isGroundVehicleUnit(ac.unitType),
        gnd: (ac.z || 0) <= 2.5 && !airfieldStick.has(ac.id),
        zone: ac._tagZone || null,
        edge: ac._patEdge || null,
        info
      });
    }

    if (overlapPrevention && items.length > 1) {
      const pad = 5;
      for (let iter = 0; iter < 24; iter++) {
        let movedAny = false;
        // Yay: serbest etiketler çapaya doğru çekilir; ayrıştırma her turda bunun ARDINDAN yapılır
        if (iter > 0) {
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (!it.pinned) {
              it.x += (it.baseX - it.x) * 0.08;
              it.y += (it.baseY - it.y) * 0.08;
            }
          }
        }
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const a = items[i];
            const b = items[j];
            const ox = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
            if (ox > 0 && oy > 0) {
              movedAny = true;
              const aDrag = !!(draggingTag && draggingTag.id === a.id);
              const bDrag = !!(draggingTag && draggingTag.id === b.id);
              // Elle çekilenler de birbirinin içinden geçmez; sürüklenen sabit kalır, diğeri kayar
              const wA = aDrag ? 0 : bDrag ? 1 : (a.pinned && !b.pinned) ? 0 : (b.pinned && !a.pinned) ? 1 : 0.5;
              const wB = 1 - wA;
              if (oy <= ox) {
                const dir = (a.y + a.h * 0.5) <= (b.y + b.h * 0.5) ? -1 : 1;
                a.y += dir * oy * wA;
                b.y -= dir * oy * wB;
              } else {
                const dir = (a.x + a.w * 0.5) <= (b.x + b.w * 0.5) ? -1 : 1;
                a.x += dir * ox * wA;
                b.x -= dir * ox * wB;
              }
            }
          }
        }
        for (let i = 0; i < items.length; i++) {
          pushRectOutOfCornerWalls(items[i], W, H);
          applyPatternZone(items[i], patR);
        }
        if (!movedAny) break;
      }
    }

    for (let i = 0; i < items.length; i++) {
      pushRectOutOfCornerWalls(items[i], W, H);
      applyPatternZone(items[i], patR);
    }

    const out = new Map();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const prev = resolvedTagPos.get(it.id);
      let rx = it.x;
      let ry = it.y;
      if (prev && !it.pinned && !(draggingTag && draggingTag.id === it.id)) {
        rx = prev.x + (it.x - prev.x) * 0.38;
        ry = prev.y + (it.y - prev.y) * 0.38;
      }
      const clamped = { sx: it.sx, sy: it.sy, x: rx, y: ry, w: it.w, h: it.h, veh: it.veh, gnd: it.gnd, zone: it.zone, edge: it.edge };
      pushRectOutOfCornerWalls(clamped, W, H);
      applyPatternZone(clamped, patR);
      rx = clamped.x;
      ry = clamped.y;
      resolvedTagPos.set(it.id, { x: rx, y: ry });
      out.set(it.id, { x: rx, y: ry, info: it.info, pinned: it.pinned });
    }
    return out;
  }

  function drawFaintRoute(ac) {
    if (!ac || ac.crashed) return;
    const cmd = ac.activeCommand;
    const col = routeColor(ac);
    ctx.save();
    ctx.globalAlpha = 1;
    if (ac.splinePreview && ac.splinePreview.length > 1) {
      let startIdx = 0;
      let bestD = Infinity;
      ac.splinePreview.forEach(([wx, wy], i) => {
        const d = Math.hypot(wx - ac.rx, wy - ac.ry);
        if (d < bestD) { bestD = d; startIdx = i; }
      });
      const rest = ac.splinePreview.slice(startIdx + 1);
      if (rest.length) {
        const a0 = worldToScreen(ac.rx, ac.ry);
        ctx.beginPath();
        ctx.moveTo(a0.sx, a0.sy);
        rest.forEach(([wx, wy]) => {
          const p = worldToScreen(wx, wy);
          ctx.lineTo(p.sx, p.sy);
        });
        ctx.strokeStyle = col;
        ctx.lineWidth = (ac.cmdTag || ac.activeCommand) === 'TOUCHGO' ? 0.93 : 0.93;
        ctx.stroke();
        const last = rest[rest.length - 1];
        const lp = worldToScreen(last[0], last[1]);
        ctx.beginPath();
        ctx.arc(lp.sx, lp.sy, 3, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(String(ac.callsign || '') + ' ' + String(cmd || ''), lp.sx + 6, lp.sy - 5);
      }
    } else if ((cmd === 'ORBIT_L' || cmd === 'ORBIT_R' || cmd === 'ORBIT') && ac.orbitCenter) {
      drawOrbitRing(ac, 0.8);
    }
    ctx.restore();
  }

  // Orbit halkası: gerçek yarıçapla çizilir; uçağın arkasında kalan (uçulmuş) kesikler silinir, tur bitince halka sıfırlanır
  function drawOrbitRing(ac, lineW) {
    const o = ac.orbitCenter;
    if (!o) return null;
    const c = worldToScreen(o.x, o.y);
    const R = o.radius * camera.scale;
    const TWO = Math.PI * 2;
    const dir = o.dir === -1 ? -1 : 1;
    const a0 = Math.atan2(ac.ry - o.y, ac.rx - o.x);
    let prog = 0;
    if (typeof o.startAng === 'number') {
      let g = dir * (a0 - o.startAng);
      g = ((g % TWO) + TWO) % TWO;
      const t = ((o.totalAng || 0) % TWO + TWO) % TWO;
      prog = Math.abs(g - t) > Math.PI ? t : g;
    }
    const remaining = TWO - prog;
    if (remaining > 0.03) {
      ctx.beginPath();
      ctx.arc(c.sx, c.sy, R, a0, a0 + dir * remaining, dir === -1);
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = routeColor(ac);
      ctx.lineWidth = lineW;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Merkezde: tamamlanan tam tur sayısı (uçak seçili olsun olmasın)
    ctx.save();
    ctx.fillStyle = '#93c5fd';
    ctx.font = `bold ${Math.max(7, Math.min(10, R * 0.9))}px Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(o.revs || 0), c.sx, c.sy);
    ctx.restore();
    return c;
  }

  let expandKey = '', expandRes = null;
  // Follow Me, itfaiye, ambulans, pushback, insan, tır ve helikopter: yalnızca elle seçilen noktalar
  const isManualRouteUnit = (ac) => !!ac && (ac.isHeli || SIM.isGroundVehicleUnit(ac.unitType));

  function expandTaxiRoute(ac) {
    if (isManualRouteUnit(ac)) return { route: draftRoute.slice() };
    const key = `${ac.id}|${(serverState.aircraft || []).map((a) => `${Math.round(a.x / 20)},${Math.round(a.y / 20)}`).join(';')}|${Math.round(ac.x / 5)}|${Math.round(ac.y / 5)}|${JSON.stringify(draftRoute)}`;
    if (key === expandKey) return expandRes;
    expandKey = key;
    let x = ac.x, y = ac.y, h = ac.headingRad;
    const route = [];
    for (const p of draftRoute) {
      const w = typeof p === 'string' ? AIRPORT.WAYPOINT_MAP[p] : p;
      if (!w) continue;
      if (typeof p === 'string' && window.TAXI_ROUTE) {
        const r = window.TAXI_ROUTE.findRoute(x, y, h, p);
        if (r.error === 'Uçak zaten bu noktada.') continue;
        if (r.error) return (expandRes = { error: r.error, route: draftRoute.slice() });
        route.push(...r.ids);
        // Sonraki bacak için burun yönü: rotanın son parçası
        const prev = r.all && r.all.length > 1 && AIRPORT.WAYPOINT_MAP[r.all[r.all.length - 2]];
        if (prev) { x = prev.x; y = prev.y; }
      } else {
        route.push(p);
      }
      h = Math.atan2(w.y - y, w.x - x);
      x = w.x; y = w.y;
    }
    return (expandRes = { route });
  }

  // Downwind'deki uçağın FLY rotası: kısa yaklaşma ve karşı downwind'e dikdörtgeni dolaşarak geçiş
  function expandAirRoute(ac) {
    const draft = draftRoute.slice();
    const t = typeof draft[0] === 'string' ? AIRPORT.WAYPOINT_MAP[draft[0]] : draft[0];
    if (!t || ac.isHeli || SIM.isGroundVehicleUnit(ac.unitType)) return draft;
    // Pistteki ya da patern içinde finaldeki uçak patern noktasına giderken önce pisti sonuna kadar geçer
    const along = ac.x * Math.sign(Math.cos(ac.headingRad)); // gidiş yönünde pist ortasına göre konum
    const overRwy = along >= -3900 && along <= 1860 && (Math.abs(ac.y) <= 100 || Math.abs(ac.y + 210) <= 100) &&
      Math.abs(Math.cos(ac.headingRad)) > 0.9;
    const tOnPattern = (Math.abs(Math.abs(t.y) - 1460) < 450 && Math.abs(t.x) < 3850) ||
      (Math.abs(Math.abs(t.x) - 3404) < 450 && Math.abs(t.y) < 1900);
    const viaUpwind = overRwy && t.type === 'air' && tOnPattern && !/_SHORT$/.test(String(t.id));
    if (viaUpwind) {
      const east = Math.cos(ac.headingRad) > 0;
      const north = Math.abs(ac.y + 210) <= 100;
      const up = `F${east ? (north ? '21R' : '21L') : (north ? '03L' : '03R')}_OUTER`;
      const w = AIRPORT.WAYPOINT_MAP[up];
      if (Math.hypot(t.x - w.x, t.y - w.y) > 300) draft.unshift(up);
    }
    if (!viaUpwind && !(ac.z > 3)) return draft;
    // Kısa yaklaşma noktası seçildiyse: downwind'deki uçak ikinci noktadan base dönmeden doğrudan gider (base'deki zaten doğrudan)
    if (/^F(03|21)[LR]_SHORT$/.test(String(draft[0]))) {
      const west = t.x < 0;
      if (Math.abs(Math.abs(ac.y) - 1460) < 350 && (west ? ac.x > -2326 : ac.x < 2326)) {
        draft.unshift(`${ac.y < 0 ? 'N' : 'S'}DW_${west ? 2 : 8}`);
      }
      return draft;
    }
    // Pist üstü nokta seçildiyse: paterni dolaşıp aktif pistin final noktasından gelir
    const onRwy = Math.abs(t.x) <= 1850 && (Math.abs(t.y) <= 30 || Math.abs(t.y + 210) <= 30);
    const onPattern = (Math.abs(Math.abs(ac.y) - 1460) < 450 && Math.abs(ac.x) < 3850) ||
      (Math.abs(Math.abs(ac.x) - 3404) < 450 && Math.abs(ac.y) < 1900);
    if (onRwy && onPattern && Math.abs(ac.y) > 300) {
      const wd = (((Number((serverState.atis || {}).windDir) || 360) % 360) + 360) % 360;
      const d = (wd >= 300 || wd <= 120) ? 1 : -1;
      const south = Math.abs(t.y) <= 30;
      const rw = d > 0 ? (south ? '03R' : '03L') : (south ? '21L' : '21R');
      draft.unshift(`F${rw}_OUTER`);
    }
    // Patern dikdörtgeni üzerinde bir noktadan diğerine: köşelerden dolaşarak (kısa yönden)
    const X = 3404, Y = 1460, W = 2 * X, H = 2 * Y, L = 2 * (W + H);
    const pos = (p) => { // dikdörtgen üzerindeki konum; uzaktaysa null
      const x = Math.max(-X, Math.min(X, p.x)), y = Math.max(-Y, Math.min(Y, p.y));
      const list = [
        [Math.abs(p.y + Y), Math.abs(p.x - x), x + X],
        [Math.abs(p.x - X), Math.abs(p.y - y), W + y + Y],
        [Math.abs(p.y - Y), Math.abs(p.x - x), W + H + X - x],
        [Math.abs(p.x + X), Math.abs(p.y - y), 2 * W + H + Y - y]
      ].filter((e) => Math.hypot(e[0], e[1]) < 450).sort((a, b) => a[0] - b[0]);
      return list.length ? list[0][2] : null;
    };
    const corners = [['NDW_1', 0], ['NDW_9', W], ['SDW_9', W + H], ['SDW_1', 2 * W + H]];
    const out = [];
    let prev = viaUpwind ? null : pos(ac);
    for (const item of draft) {
      const p = typeof item === 'string' ? AIRPORT.WAYPOINT_MAP[item] : item;
      const cur = p && p.type === 'air' ? pos(p) : null;
      if (prev !== null && cur !== null) {
        const cw = (cur - prev + L) % L;
        const dir = cw <= L - cw ? 1 : -1;
        const len = dir > 0 ? cw : L - cw;
        corners.map(([id, s]) => ({ id, d: (((s - prev) * dir) % L + L) % L }))
          .filter((c) => c.d > 100 && c.d < len - 100)
          .sort((a, b) => a.d - b.d)
          .forEach((c) => out.push(c.id));
      }
      out.push(item);
      prev = cur;
    }
    return out;
  }

  function drawSelectedAircraftRoute(ac) {
    ctx.save();
    const acScreen = worldToScreen(ac.rx, ac.ry);

    if (draftRoute.length > 0) {
      const resolvedDraft = draftRoute.map(resolveRouteItem).filter(Boolean);
      const isVeh = SIM.isGroundVehicleUnit(ac.unitType);
      const isAllGround = isVeh || (resolvedDraft.every((w) => w.type === 'ground') && ac.z < 3);
      const env = SIM.getEnvelope(ac);
      // Yerde önizleme de taksi yollarını izler
      const pathPts = ac.z <= 2.5 && resolvedDraft.every((w) => w.type !== 'air')
        ? expandTaxiRoute(ac).route.map(resolveRouteItem).filter(Boolean)
        : expandAirRoute(ac).map(resolveRouteItem).filter(Boolean);
      const draftSpline = SIM.buildFilletPath(
        { x: ac.rx, y: ac.ry, z: ac.z, type: ac.z > 3 ? 'air' : 'ground' },
        pathPts,
        isAllGround,
        env
      );

      if (draftSpline && draftSpline.previewPoints.length > 1) {
        ctx.beginPath();
        draftSpline.previewPoints.forEach(([wx, wy], idx) => {
          const p = worldToScreen(wx, wy);
          if (idx === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        });
        ctx.setLineDash([8, 5]);
        ctx.strokeStyle = (SIM.isGroundVehicleUnit(ac.unitType) ? null : commandColor(ac)) || selColor;
        ctx.lineWidth = 0.87;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      resolvedDraft.forEach((w, idx) => {
        const p = worldToScreen(w.x, w.y);
        const green = w.type === 'ground' && PATTERN_ZOOM_KEEP_IDS.has(w.id) && !(hide03L21R && PATTERN_ZOOM_KEEP_IDS_UPPER.has(w.id));
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, w.type === 'air' ? 4.8 : 6, 0, Math.PI * 2);
        ctx.fillStyle = w.type === 'air' ? (w.isSubNode || w.category === 'outer_nm' ? '#38bdf8' : '#0ea5e9') : green ? '#c1fdc2' : '#ef4444';
        ctx.fill();
        ctx.fillStyle = w.type === 'air' || green ? '#091017' : '#ffffff';
        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), p.sx, p.sy + 0.5);
      });
    } else if (ac.splinePreview && ac.splinePreview.length > 1) {
      let startIdx = 0;
      let bestD = Infinity;
      ac.splinePreview.forEach(([wx, wy], i) => {
        const d = Math.hypot(wx - ac.rx, wy - ac.ry);
        if (d < bestD) {
          bestD = d;
          startIdx = i;
        }
      });
      ctx.beginPath();
      ctx.moveTo(acScreen.sx, acScreen.sy);
      ac.splinePreview.slice(startIdx + 1).forEach(([wx, wy]) => {
        const p = worldToScreen(wx, wy);
        ctx.lineTo(p.sx, p.sy);
      });
      ctx.strokeStyle = routeColor(ac);
      ctx.lineWidth = (ac.cmdTag || ac.activeCommand) === 'TOUCHGO' ? 1.67 : 1.67;
      ctx.stroke();
    } else if ((ac.activeCommand === 'ORBIT_L' || ac.activeCommand === 'ORBIT_R' || ac.activeCommand === 'ORBIT') && ac.orbitCenter) {
      drawOrbitRing(ac, 1.33);
    }
    ctx.restore();
  }

  function drawUnitTarget(ac, nowMs, layoutItem) {
    const p = worldToScreen(ac.rx, ac.ry);
    const isSelected = ac.id === selectedAircraftId;
    const isHovered = ac.id === hoveredAircraftId;
    drawPeerSelections(ac, p);
    const isVeh = SIM.isGroundVehicleUnit(ac.unitType);

    const unitColors = {
      FOLLOW_ME: '#facc15',
      FIRE_TRUCK: '#ef4444',
      AMBULANCE: '#f8fafc',
      PUSHBACK: '#fb923c',
      PERSON: '#2dd4bf',
      TRUCK: '#a3e635'
    };
    const cmdCol = isVeh ? null : commandColor(ac);
    const color = cmdCol ? cmdCol : isSelected
      ? selColor
      : isVeh
      ? (unitColors[ac.unitType] || '#facc15')
      : ac.z > 4 // havadaki: yerden kalkan açık mavi, havadan gelen açık pembe
      ? (seenDeparted.has(ac.id) ? '#7dd3fc' : '#ffb6d9')
      : seenAirborne.has(ac.id) // yeni inmiş: cırtlak yeşil
      ? '#b1d67f'
      : ac.isLocal
      ? '#4ade80'
      : ac.isHeli
      ? '#f87171'
      : ac.rules === 'VFR'
      ? '#4ade80'
      : '#38bdf8';
    ac._tagColor = color;

    // Draw attached Pushback Tug & Towbar right in front of aircraft nose when pushing back!
    if (ac.pushbackActive && ac.tugPos) {
      const tp = worldToScreen(ac.tugPos.x, ac.tugPos.y);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(tp.sx, tp.sy);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.translate(tp.sx, tp.sy);
      ctx.rotate(ac.tugPos.headingRad);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(-3.6, -2.1, 7.2, 4.2);
      ctx.strokeStyle = '#091017';
      ctx.lineWidth = 1;
      ctx.strokeRect(-3.6, -2.1, 7.2, 4.2);
      if (Math.floor(nowMs / 180) % 2 === 0) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Render walking headset technician guiding the pushback right beside the nose/tug!
      if (ac.walkerPos) {
        const wp = worldToScreen(ac.walkerPos.x, ac.walkerPos.y);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tp.sx, tp.sy);
        ctx.lineTo(wp.sx, wp.sy);
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = 'rgba(163, 230, 53, 0.72)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(wp.sx, wp.sy, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = '#bef264';
        ctx.fill();
        ctx.strokeStyle = '#1a2e05';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.save();
    if (ac.waitHold) ctx.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(nowMs * 0.004));

    if (ac.fireOn || ac.smokeOn) {
      const pulseR = 14 + Math.sin(nowMs * 0.01) * 4;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, pulseR, 0, Math.PI * 2);
      ctx.fillStyle = ac.fireOn ? 'rgba(239, 68, 68, 0.28)' : 'rgba(148, 163, 184, 0.25)';
      ctx.fill();
      ctx.strokeStyle = ac.fireOn ? '#f97316' : '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (isHovered || isSelected) {
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, isVeh ? 7 : 12, 0, Math.PI * 2);
      ctx.save();
      ctx.globalAlpha *= 0.6;
      ctx.strokeStyle = color; // halka etiketle aynı renkte
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }

    const vecLen = Math.max(12, Math.min(46, ac.speedKt * 0.22));
    if (ac.speedKt > 0.5) {
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(p.sx + Math.cos(ac.rHeading) * vecLen, p.sy + Math.sin(ac.rHeading) * vecLen);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.translate(p.sx, p.sy);
    ctx.rotate(ac.rHeading);
    if (!isVeh) {
      // Uçak sembolü zoom'a göre ölçeklenir (varsayılan boyut = 1.0)
      // Yerdeki uçak: eski davranış (zoom ile 0.3–1.09). Havadaki uçak: zoom eğrisi, en fazla 8/7.
      // Havalanma/inişte ani sıçrama olmasın diye z = 2–8 m arasında yumuşak geçiş.
      const groundK = ui.gndIconZoom ? Math.max(0.3, Math.min(1, camera.scale / 0.19)) : 1;
      const airK = ui.airIconZoom ? Math.min(aircraftIconK(), 8 / 7) : 1;
      const airT = Math.max(0, Math.min(1, ((ac.z || 0) - 2) / 6));
      const userK = (ui.gndIcon + (ui.airIcon - ui.gndIcon) * airT) / 100;
      const acK = (groundK + (airK - groundK) * airT) * userK;
      ctx.scale(acK, acK);
    }
    ctx.fillStyle = color;

    if (ac.unitType === 'PERSON') {
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (isVeh) {
      const halfL = ac.unitType === 'TRUCK' ? 5.2 : 3.6;
      const halfW = 2.1;
      ctx.fillRect(-halfL, -halfW, halfL * 2, halfW * 2);
      ctx.strokeStyle = '#091017';
      ctx.lineWidth = 1;
      ctx.strokeRect(-halfL, -halfW, halfL * 2, halfW * 2);
      if (['FIRE_TRUCK', 'AMBULANCE', 'FOLLOW_ME'].includes(ac.unitType) && Math.floor(nowMs / 180) % 2 === 0) {
        ctx.fillStyle = ac.unitType === 'FOLLOW_ME' ? '#f59e0b' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(0.9, 0, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ac.isHeli) {
      // Helicopter symbol: Red-White fuselage + spinning 4-blade main rotor!
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(1.5, 0, 6.2, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-9.5, -0.9, 8.5, 1.8);
      ctx.fillRect(-10.2, -3.0, 1.8, 6.0);
      const rotorAng = (nowMs * 0.018) % (Math.PI * 2);
      ctx.rotate(rotorAng);
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-9.5, 0); ctx.lineTo(9.5, 0);
      ctx.moveTo(0, -9.5); ctx.lineTo(0, 9.5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(2, 2.2);
      ctx.lineTo(-2, 8.5);
      ctx.lineTo(-4.5, 8.5);
      ctx.lineTo(-2.5, 2);
      ctx.lineTo(-7.5, 1.6);
      ctx.lineTo(-9.5, 4.5);
      ctx.lineTo(-10.5, 4.5);
      ctx.lineTo(-9, 0);
      ctx.lineTo(-10.5, -4.5);
      ctx.lineTo(-9.5, -4.5);
      ctx.lineTo(-7.5, -1.6);
      ctx.lineTo(-2.5, -2);
      ctx.lineTo(-4.5, -8.5);
      ctx.lineTo(-2, -8.5);
      ctx.lineTo(2, -2.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (focusLocked(ac.id)) { ac._tagBox = null; return; } // odak modu: diğerlerinin etiketi yok
    const info = layoutItem ? layoutItem.info : getUnitTagLines(ac);
    const tagX = layoutItem ? layoutItem.x : (p.sx + 13);
    const tagY = layoutItem ? layoutItem.y : (p.sy - 30);
    const { line1, line2, line3, w: boxW, h: boxH } = info;
    const ls = info.ls || 1;
    const vs = info.vs || 1;

    const VEH_RED = '#ff1a1a';
    ctx.save();
    // Bekleyen (NDW_5 / SDW_5'te duran) uçak: aynı renkte yavaşça solup belirir
    if (ac.waitHold) ctx.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(nowMs * 0.004));
    ctx.font = isVeh ? `${8.5 * vs}px Consolas, monospace` : `bold ${15 * ls}px Consolas, monospace`;

    // Connect leader line cleanly from aircraft symbol to nearest point on tag box!
    let nearX = Math.max(tagX, Math.min(tagX + boxW, p.sx));
    let nearY = Math.max(tagY, Math.min(tagY + boxH, p.sy));
    // Uçakta çizgi, çağrı adının üstündeki üçgenin tepe noktasına bağlanır
    const triSide = 7 * ls;
    const triH = triSide * Math.sqrt(3) / 2;
    const triCx = tagX + 7 * ls + ctx.measureText(line1).width / 2;
    const triBase = tagY + 2 * ls;
    if (!isVeh) {
      nearX = triCx;
      nearY = triBase - triH;
    }
    // Follow Me etiketi varsayılan (simgenin tam üstü) konumdayken çizgi çizilmez
    const fmNoLine = (ac.unitType === 'FOLLOW_ME' && !followMeFree.has(ac.id)) || (ac._tagAdj && !(draggingTag && draggingTag.id === ac.id));
    if (!fmNoLine) {
    ctx.beginPath();
    ctx.moveTo(p.sx, p.sy);
    ctx.lineTo(nearX, nearY);
    ctx.strokeStyle = isSelected ? selColor : isVeh ? 'rgba(255, 26, 26, 0.75)' : 'rgba(203, 213, 225, 0.62)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    }

    // Uçak etiketinde kutu yok (araçlarda ve yangında kalır)
    if (isVeh || ac.fireOn) {
      ctx.fillStyle = ac.fireOn
        ? 'rgba(69, 15, 15, 0.92)'
        : 'rgba(28, 6, 8, 0.92)';
      ctx.fillRect(tagX, tagY, boxW, boxH);
      ctx.strokeStyle = ac.fireOn ? '#f97316' : VEH_RED;
      ctx.lineWidth = ac.fireOn ? 1.5 : Math.max(0.5, vs);
      ctx.strokeRect(tagX, tagY, boxW, boxH);
    }

    // Yerden 4 metreden yüksekteki uçakların etiketi açık pembe
    const pink = !isSelected && !SIM.isGroundVehicleUnit(ac.unitType) && ac.z > 4 ? color : null;
    ctx.fillStyle = cmdCol || (isSelected ? selColor : ac.isLocal ? color : isVeh ? VEH_RED : (pink || color));
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const tX = isVeh ? 4 * vs : 7 * ls;
    ctx.fillText(line1, tagX + tX, tagY + (isVeh ? 2.5 * vs : 4 * ls));

    if (!isVeh) {
      // Çağrı adının üstünde, yazıya ortalı, yazıyla aynı renkte dolu eşkenar üçgen
      ctx.beginPath();
      ctx.moveTo(triCx, triBase - triH);
      ctx.lineTo(triCx - triSide / 2, triBase);
      ctx.lineTo(triCx + triSide / 2, triBase);
      ctx.closePath();
      ctx.fill();
    }

    if (!isVeh && line2) {
      ctx.font = `${11 * ls}px Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(line2, tagX + boxW / 2, tagY + 20 * ls);
    }
    // LOCAL uçak: tipin altında, aynı boyda, turuncu
    if (line3) {
      ctx.font = `${11 * ls}px Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fb923c';
      ctx.fillText(line3, tagX + boxW / 2, tagY + (line2 ? 32 : 20) * ls);
    }
    // Seçili uçak: yazılara teğet dikdörtgen kutu (üstteki üçgen dahil)
    if (selBox && isSelected && !isVeh) {
      ctx.strokeStyle = selColor;
      ctx.lineWidth = 1.1;
      ctx.strokeRect(tagX + 7 * ls - 2, tagY - 6 * ls, boxW - 14 * ls + 4, boxH + 6 * ls);
    }
    ctx.restore();

    ac._tagBox = { x: tagX, y: tagY, w: boxW, h: boxH };
  }

  // Sağ alt: kuledekiyle aynı rüzgar gülü
  function drawCornerWindRose(cx, cy, a) {
    const deg = (windDragDeg !== null) ? windDragDeg : (a.liveWindDir ?? a.windDir ?? 30);
    const kt = a.liveWindSpeed ?? a.windSpeed ?? 12;
    const rad = (d) => ((d - 90) * Math.PI) / 180;
    const at = (d, r) => [Math.cos(rad(d)) * r, Math.sin(rad(d)) * r];
    const line = (p, q, col, w) => { ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
    ctx.save();
    ctx.translate(cx, cy);
    ctx.setLineDash([]);
    ctx.fillStyle = '#f3f4f6'; ctx.fillRect(-75, -75, 150, 150);
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.fillStyle = '#d7dbdf'; ctx.fill();
    ctx.fillStyle = '#111827'; ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let d = 30; d <= 360; d += 30) { ctx.fillText(String(d).padStart(3, '0'), ...at(d, 63)); line(at(d, 47), at(d, 52), '#000', 2); }
    line(at(213, 42), at(33, 42), '#111827', 4);
    line([0, 0], at(deg, 46), '#16a34a', 2);
    ctx.beginPath(); ctx.moveTo(...at(deg, 52)); ctx.lineTo(...at(deg - 5, 42)); ctx.lineTo(...at(deg + 5, 42)); ctx.closePath(); ctx.fillStyle = '#16a34a'; ctx.fill();
    const gust = a.windGustOn ? ` G${a.windGustSpeed}` : '';
    ctx.fillStyle = '#fff'; ctx.fillRect(-25, -9, 50, 18);
    ctx.fillStyle = '#111827'; ctx.fillText(`${Math.round(kt)}${gust} kt`, 0, 0);
    ctx.restore();
  }

  // ============================================================================
  // PİST İHLALİ (RUNWAY INCURSION) UYARISI
  // Pist doluyken (üzerinde uçak/araç var) başka biri piste girerse ya da
  // 2 NM içinde, pistle hizalı, alçak inişe gelirse uyarı çıkar.
  // ============================================================================
  const RWY_MARGIN_M = 6;
  const RWY_FINAL_ZONE_M = 2 * 1852;
  const rwyHolder = {};
  let activeIncursions = [];
  const reportedIncursions = new Set();
  let lastIncursionCheck = 0;

  function updateRunwayIncursions(nowMs) {
    if (nowMs - lastIncursionCheck < 200) return;
    lastIncursionCheck = nowMs;
    const found = [];
    const aircraftList = Array.from(renderAcMap.values()).filter((ac) => ac && !ac.crashed);

    for (const rwy of AIRPORT.RUNWAYS) {
      const half = rwy.width / 2 + RWY_MARGIN_M;
      const on = [];
      const finals = [];
      for (const ac of aircraftList) {
        const latOff = Math.abs(ac.y - rwy.y);
        if (latOff <= half && ac.x >= rwy.xStart && ac.x <= rwy.xEnd && ac.z <= 15) {
          on.push(ac);
          continue;
        }
        const isVeh = SIM.isGroundVehicleUnit(ac.unitType);
        if (isVeh || ac.z <= 2.5 || (ac.altFt || 0) > 1800) continue;
        const hx = Math.cos(ac.headingRad);
        const hy = Math.sin(ac.headingRad);
        if (Math.abs(hy) > 0.42 || latOff > 150) continue;
        const approaching = hx > 0
          ? (ac.x < rwy.xStart && ac.x >= rwy.xStart - RWY_FINAL_ZONE_M)
          : (ac.x > rwy.xEnd && ac.x <= rwy.xEnd + RWY_FINAL_ZONE_M);
        if (approaching) finals.push(ac);
      }

      // Pisti ilk kullanan (holder) korunur; ayrılınca sıradaki devralır
      let holder = on.find((ac) => ac.id === rwyHolder[rwy.id]) || on[0] || null;
      rwyHolder[rwy.id] = holder ? holder.id : null;
      if (!holder) continue;

      for (const ac of on) {
        if (ac.id === holder.id) continue;
        found.push({
          key: `${rwy.id}|${ac.id}|ENTER`,
          offenderId: ac.id,
          text: `${ac.callsign} piste girdi — pist ${holder.callsign} tarafından dolu!`
        });
      }
      for (const ac of finals) {
        found.push({
          key: `${rwy.id}|${ac.id}|FINAL`,
          offenderId: ac.id,
          text: `${ac.callsign} inişe geldi — pist ${holder.callsign} tarafından dolu!`
        });
      }
    }

    activeIncursions = found;
    const activeKeys = new Set(found.map((f) => f.key));
    for (const f of found) {
      if (!reportedIncursions.has(f.key)) {
        reportedIncursions.add(f.key);
        showToast(`⚠ PİST İHLALİ — ${f.text}`, true);
      }
    }
    for (const k of Array.from(reportedIncursions)) {
      if (!activeKeys.has(k)) reportedIncursions.delete(k);
    }
  }

  // Uyarı gelen uçağın etrafına, uyarı renginde yanıp sönen halka çizer
  function alertRingColor(kind) {
    const key = kind === 'tag_done' ? 'tag_start' : kind;
    const c = alCfg(key);
    if (c.color) return c.color;
    const base = ALERT_STYLES[key] || ALERT_STYLES.orbit;
    // Koyu zeminli uyarılarda halka, komutun ana rengiyle çizilir
    if (key === 'pas') return '#ef4444';
    if (key === 'tag_start') return kind === 'tag_done' ? '#4b6bdc' : '#3b82f6';
    if (key === 'ground') return '#16a34a';
    return base.fg;
  }
  // Süren komutun kısayol rengi (EXTD her zaman; diğerleri ayara bağlı). FLY renk değiştirmez.
  function commandColor(a) {
    if (a.extd) return '#a78bfa';
    const t = cmdColorOn && a.cmdTag;
    if (!t) return null;
    const fixed = { TOUCHGO: '#4059ad', GOAROUND: '#ef4444', OTG: '#22c55e', ORBIT_R: '#f5ecd2', ORBIT_L: '#f5ecd2' };
    return fixed[t] || shortcutColors(t, { bg: null }).bg || null;
  }
  // Uçuş izi rengi: süren talimatın kısayol düğmesiyle aynı
  function routeColor(a) {
    const t = a.extd ? 'EXTEND' : a.cmdTag || a.activeCommand;
    const fixed = { EXTEND: '#a78bfa', TOUCHGO: '#4059ad', GOAROUND: '#ef4444', OTG: '#22c55e', ORBIT_R: '#f5ecd2', ORBIT_L: '#f5ecd2', FLY: '#22c55e' };
    return fixed[t] || shortcutColors(t, { bd: '#22c55e' }).bd;
  }
  // EXTD uçağının önünde gideceği yönün izi (EXTD düğmesinin renginde)
  function drawExtdLines() {
    for (const a of renderAcMap.values()) {
      if (!a.extd || a.crashed || !Number.isFinite(a.rx) || !Number.isFinite(a.ry)) continue;
      const h = Number.isFinite(a.rHeading) ? a.rHeading : a.headingRad;
      const p = worldToScreen(a.rx, a.ry);
      const q = worldToScreen(a.rx + Math.cos(h) * 8000, a.ry + Math.sin(h) * 8000);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy);
      ctx.lineTo(q.sx, q.sy);
      ctx.strokeStyle = '#a78bfa';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }
  function drawAirRings(nowMs) {
    if (!alertRings.size || !ui.ringOn) return;
    const pulse = 0.5 + 0.5 * Math.cos((nowMs / 1600) * Math.PI * 2);
    for (const [cs, r] of Array.from(alertRings)) {
      if (nowMs > r.until) { alertRings.delete(cs); continue; }
      let ac = null;
      for (const a of renderAcMap.values()) { if (a.callsign === cs) { ac = a; break; } }
      if (!ac || !Number.isFinite(ac.rx) || !Number.isFinite(ac.ry)) continue;
      const p = worldToScreen(ac.rx, ac.ry);
      ctx.save();
      ctx.globalAlpha = 0.2 + 0.8 * pulse;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, ui.ringR, 0, Math.PI * 2);
      ctx.strokeStyle = ac._tagColor || alertRingColor(r.kind);
      ctx.lineWidth = ui.ringW;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawIncursionAlerts(W, nowMs) {
    const incList = activeIncursions.length ? activeIncursions : uiPreview === 'inc' ? [{ text: 'ÖRNEK: RWY 03R MEŞGUL' }] : [];
    if (!incList.length) { positionAlertStack(0); return; }
    const inc_ = alCfg('inc');
    positionAlertStack(Math.max(0, (30 + Math.min(3, incList.length) * 18 + 8) * inc_.size / 100 + inc_.y));
    const blink = alCfg('inc').blink === false || Math.floor(nowMs / 450) % 2 === 0;
    ctx.save();
    ctx.setLineDash([]);

    // İhlal eden uçağın etrafına kırmızı halka
    for (const inc of activeIncursions) {
      const ac = renderAcMap.get(inc.offenderId);
      if (!ac) continue;
      const p = worldToScreen(ac.rx, ac.ry);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 18, 0, Math.PI * 2);
      ctx.strokeStyle = blink ? '#ef4444' : '#fca5a5';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Üst orta uyarı bandı
    const lines = incList.slice(0, 3).map((i) => i.text);
    ctx.font = 'bold 13px Arial';
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width), ctx.measureText('⚠ PİST İHLALİ').width);
    const boxW = Math.min(W - 20, textW + 36);
    const boxH = 30 + lines.length * 18;
    const bx = W / 2 - boxW / 2;
    const by = 10;
    const k = inc_.size / 100;
    const halfW = boxW * k / 2;
    ctx.translate(Math.max(halfW, Math.min(W - halfW, W / 2 + inc_.x)), Math.max(0, Math.min(cssH - boxH * k, by + inc_.y)));
    ctx.scale(k, k);
    if (inc_.blink) ctx.globalAlpha = 0.6 + 0.4 * Math.sin(nowMs * 0.004);
    ctx.translate(-W / 2, -by);
    ctx.fillStyle = inc_.boxColor || (blink ? 'rgba(185, 28, 28, 0.95)' : 'rgba(127, 29, 29, 0.95)');
    if (inc_.box) ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = inc_.boxColor || '#fecaca';
    ctx.lineWidth = 2;
    if (inc_.box) ctx.strokeRect(bx, by, boxW, boxH);
    ctx.fillStyle = inc_.color || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 15px Arial';
    ctx.fillText('⚠ PİST İHLALİ', W / 2, by + 16);
    ctx.font = 'bold 13px Arial';
    lines.forEach((l, i) => ctx.fillText(l, W / 2, by + 36 + i * 18));
    ctx.restore();
  }

  function drawCornerExtras(a) {
    const lay = cornerLayout();
    const raining = !!(serverState.weather && serverState.weather.precip === 'RAIN');
    ctx.save();
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Yağmur kısayolu: basılı (yağmur yağıyor) iken mavi ve çerçeveli
    const r = lay.rain;
    ctx.fillStyle = raining ? '#0ea5e9' : '#f3f4f6';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.lineWidth = raining ? 2.5 : 1;
    ctx.strokeStyle = raining ? '#075985' : '#9ca3af';
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.font = '16px Arial, "Segoe UI Emoji", sans-serif';
    ctx.fillStyle = '#111827';
    ctx.fillText('🌧', r.x + r.w / 2, r.y + r.h / 2 + 1);

    // QNH ve saat kutuları
    const q = lay.qnh, t = lay.time;
    [[q, `QNH ${a.qnh ?? '----'}`], [t, `${(serverState.zTime && serverState.zTime.hhmmss) || '--:--:--'}`]].forEach(([b, txt]) => {
      ctx.fillStyle = '#f3f4f6';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#9ca3af';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 12px Arial';
      ctx.fillText(txt, b.x + b.w / 2, b.y + b.h / 2 + 0.5);
    });

    ctx.restore();
  }


  resizeCanvas();
  drawAdminWindRose(30, 12);
  refreshSpawnAutoFields();
  requestAnimationFrame(renderRadar);
})();;
    // Üst bar iki satıra geçince radar tuvalini yeniden boyutlandır
    if (window.ResizeObserver) new ResizeObserver(function () { window.dispatchEvent(new Event('resize')); }).observe(document.querySelector('.radar-stage'));
  ;
    (function () {
      const link = document.getElementById('linkOpenTower');
      if (new URLSearchParams(location.search).has('embed')) {
        link.addEventListener('click', function (e) {
          e.preventDefault();
          parent.postMessage('atc-kule', location.origin);
        });
        return;
      }
      // Radar ana sayfadaysa: kule aynı sekmede, radarın üstünde açılır (radar arkada çalışmaya devam eder)
      let towerFrame = null;
      function showTower(on) {
        if (!towerFrame) {
          const u = new URL(link.href, location.href);
          u.searchParams.set('embed', '1');
          towerFrame = document.createElement('iframe');
          towerFrame.src = u.toString();
          towerFrame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:1000;background:#07131f';
          document.body.appendChild(towerFrame);
        }
        window.__towerOverlayOn = !!on;
        towerFrame.style.visibility = on ? 'visible' : 'hidden';
        try { towerFrame.contentWindow.__radarOverlayOn = !on; } catch (err) {}
        if (on) towerFrame.focus(); else window.focus();
      }
      link.addEventListener('click', function (e) {
        e.preventDefault();
        showTower(true);
      });
      window.addEventListener('message', function (e) {
        if (e.origin === location.origin && e.data === 'atc-radar') showTower(false);
      });
    })();
  

// Yatay telefon yerleşimi: solda dikey hız çubuğu ve T (kule), rüzgar gülünde açılır menü
(function () {
  const mq = window.matchMedia('(pointer: coarse) and (max-height: 520px) and (orientation: landscape)');
  const stage = document.querySelector('.radar-stage');
  const speed = document.querySelector('.sim-speed-group');
  const inp = document.getElementById('inpSimSpeed');
  const lbl = document.getElementById('lblSimSpeed');
  const tower = document.getElementById('linkOpenTower');
  const towerHtml = tower.innerHTML;
  const make = (tag, id, parent) => { const el = document.createElement(tag); el.id = id; parent.appendChild(el); return el; };
  const rail = make('div', 'phRail', stage);
  const track = make('div', 'phTrack', rail);
  const thumb = make('i', 'phThumb', track);
  const arrow = make('button', 'phArrow', stage);
  arrow.type = 'button';
  arrow.textContent = '‹';
  const menu = make('div', 'phMenu', stage);
  menu.className = 'hidden';

  const sync = () => {
    const f = (Number(inp.value) - Number(inp.min)) / (Number(inp.max) - Number(inp.min));
    thumb.style.bottom = `calc(${f} * (100% - 13px))`;
  };
  new MutationObserver(sync).observe(lbl, { childList: true, characterData: true, subtree: true });
  const drag = (e) => {
    const r = track.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (r.bottom - 6.5 - e.clientY) / (r.height - 13)));
    const v = String(Math.round(Number(inp.min) + f * (Number(inp.max) - Number(inp.min))));
    if (v !== inp.value) { inp.value = v; inp.dispatchEvent(new Event('input')); }
    sync();
  };
  track.addEventListener('pointerdown', (e) => { track.setPointerCapture(e.pointerId); drag(e); });
  track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture(e.pointerId)) drag(e); });

  const openMenu = (on) => { menu.classList.toggle('hidden', !on); arrow.textContent = on ? '›' : '‹'; };
  arrow.addEventListener('click', () => openMenu(menu.classList.contains('hidden')));
  menu.addEventListener('click', () => openMenu(false));
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target) && e.target !== arrow) openMenu(false); }, true);

  let homes = []; // taşınan öğelerin eski yerleri
  const move = (el, to) => {
    if (!el) return;
    const mark = document.createComment('');
    el.before(mark);
    homes.push([el, mark]);
    to.appendChild(el);
  };
  function apply() {
    homes.forEach(([el, mark]) => mark.replaceWith(el));
    homes = [];
    openMenu(false);
    document.body.classList.toggle('phone-land', mq.matches);
    if (mq.matches) {
      move(speed, rail);
      move(tower, rail);
      tower.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-label="Kule"><path d="M7.5 0h1v2h-1zM3 2.5h10l-1.5 4h-7zM6 7h4l.8 8H12v1H4v-1h1.2z"/></svg>';
      ['btnToggleSettings', 'btnQuickDefault', 'btnToggleSpawn', 'btnPeople', 'btnReload'].forEach((id) => move(document.getElementById(id), menu));
      sync();
    } else {
      tower.innerHTML = towerHtml;
    }
    window.dispatchEvent(new Event('resize'));
  }
  mq.addEventListener('change', apply);
  apply();
})();
