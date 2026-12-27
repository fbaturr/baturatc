/* =====================================================================
 * BATURATC otomatik taksi rotası (taxi-route.js)
 * engine.js'den SONRA yüklenir. Radar'daki "OTO ROTA" butonu bunu kullanır.
 * Grafik: engine.js'deki GROUND_CHAINS + apron şeritleri (aşağıdaki EXTRA_CHAINS).
 * Yeni bir taksi bağlantısı eklenirse buraya zincir olarak yaz.
 * ===================================================================== */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory;
  else root.TAXI_ROUTE = factory(root.AIRPORT_DATA);
})(typeof window !== 'undefined' ? window : globalThis, function (AIRPORT) {
  'use strict';
  const MAP = AIRPORT.WAYPOINT_MAP;

  // Her stand: stand <-> pushback noktası
  const EXTRA_CHAINS = [];
  AIRPORT.WAYPOINTS.forEach((w) => {
    if (w.category === 'stand' && w.pbId && MAP[w.pbId]) EXTRA_CHAINS.push([w.id, w.pbId]);
  });

  const ids = (prefix, list) => list.map((n) => prefix + n);
  // Apron 1 + 2 şeridi: C1 hattından AP1/2 köşesi üzerinden Apron 2'ye
  EXTRA_CHAINS.push(['A_C1', ...ids('PB', ['1A', '1', '2', '3', '4', '5', '6']), 'AP1_CRN', ...ids('PB', ['7', '8', '9', '10', '11', '12', '13', '14', '345'])]);
  // Apron 3 şeridi (AB, AA, B2 bağlantıları zaten zincirlerde; PB'leri birbirine bağla)
  EXTRA_CHAINS.push(ids('PB', [22, 21, 20, 19, 18, 17, 16, 15]));
  // Apron 4: A3 / E2 / D2 girişleri ve şeritleri
  // A3_ENT, PB101 ile PB102 arasında: öyle bağlanmazsa rota 101'e kadar gidip geri dönüyor
  EXTRA_CHAINS.push(['PB101', 'A3_ENT', ...ids('PB', [102, 103, 104, 105, 106, 107, 108, 109]), 'E2_ENT', 'PB110']);
  EXTRA_CHAINS.push(['A_E1', 'AP4_E2_1', 'E2_ENT']);
  // 111–120 tek orta şeritte; 201–207 karşısındaki 114–120 ile aynı noktada (sıfır boylu bağlantı kurulmaz)
  EXTRA_CHAINS.push(['E2_ENT', ...ids('PB', [111, 112, 113]), 'AP4_D2_2', ...ids('PB', [114, 115, 116, 117, 118, 119, 120])]);
  EXTRA_CHAINS.push(['PB113', ...ids('PB', [201, 202, 203, 204, 205, 206, 207])]);
  for (let i = 0; i < 7; i++) {
    EXTRA_CHAINS.push([`PB${113 + i}`, `PB${201 + i}`]);
    if (i < 6) EXTRA_CHAINS.push([`PB${201 + i}`, `PB${115 + i}`]);
  }
  EXTRA_CHAINS.push(['A_D1', 'AP4_D2_1', 'D2_ENT', 'AP4_D2_2']);
  // Apron 5 (kuzey): G hattı sonundan stand şeridine
  EXTRA_CHAINS.push(['N5_4', ...ids('PB', ['P6', 'P5', 'P4', 'P3', 'P2', 'P1', 289, 288, 287, 286, 243, 242, 240, 239, 238])]);

  // C1 - AC arasındaki ek hareket noktası
  EXTRA_CHAINS.push(['A_C1__A_AC_1', 'A_C1_AC', 'A_C1__A_AC_2']);

  // Taksiden kaçınılması gereken yerler: pist düğümleri ağır maliyetli (geçiş mümkün, tercih edilmez)
  const RUNWAY_PENALTY = 6;

  const adj = new Map(); // id -> Map(neighborId -> cost)
  function link(a, b) {
    const A = MAP[a], B = MAP[b];
    if (!A || !B || A.type === 'air' || B.type === 'air') return;
    const d = Math.hypot(A.x - B.x, A.y - B.y);
    const put = (p, q, node) => {
      if (!adj.has(p)) adj.set(p, new Map());
      const cost = d * (node.category === 'runway' ? RUNWAY_PENALTY : 1);
      const cur = adj.get(p).get(q);
      if (cur === undefined || cost < cur) adj.get(p).set(q, cost);
    };
    put(a, b, B);
    put(b, a, A);
  }

  function expandChain(chain) {
    const seq = [];
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i], b = chain[i + 1];
      seq.push(a);
      for (let k = 1; k <= 2; k++) {
        const sid = `${a}__${b}_${k}`;
        if (MAP[sid]) seq.push(sid);
      }
    }
    seq.push(chain[chain.length - 1]);
    for (let i = 0; i < seq.length - 1; i++) link(seq[i], seq[i + 1]);
  }
  (AIRPORT.GROUND_CHAINS || []).forEach(expandChain);
  EXTRA_CHAINS.forEach(expandChain);

  // Taksiciye uygun olmayan keskin dönüş (110°'den fazla: çıkışa tersten girme, geri dönme) ağır cezalı
  const SHARP_PENALTY = 3000;
  function sharp(ux, uy, vx, vy) {
    const n = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    return n > 1 && (ux * vx + uy * vy) / n < -0.34;
  }

  // inDir: uçağın burun yönü [hx, hy] (stand'dan başlarken yok). Durum = (önceki düğüm, düğüm).
  function dijkstra(from, to, blocked, inDir, edgeBlocked) {
    if (!adj.has(from) || !adj.has(to)) return null;
    const start = { id: from, d: 0, prev: null };
    const dist = new Map([['|' + from, 0]]);
    const open = [start];
    const done = new Set();
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (open[i].d < open[k].d) k = i;
      const cur = open.splice(k, 1)[0];
      const u = cur.id, p = cur.prev ? cur.prev.id : '';
      const key = p + '|' + u;
      if (done.has(key)) continue;
      done.add(key);
      if (u === to) {
        const path = [];
        for (let n = cur; n; n = n.prev) path.unshift(n.id);
        return { path, cost: cur.d };
      }
      const U = MAP[u];
      const dir = cur.prev ? [U.x - MAP[p].x, U.y - MAP[p].y] : inDir;
      for (const [v, c] of adj.get(u)) {
        if (blocked && v !== to && blocked(v)) continue;
        if (edgeBlocked && edgeBlocked(u, v)) continue;
        // Pist bağlantısından (C1, B1) A'ya inince iki yöne de dönülebilir
        // Rota ağızda başlıyorsa (uçak bağlantıdan iniyor, burnu güneye) aynı serbestlik geçerli
        const down = !p && dir && dir[1] > 0.3 * Math.hypot(dir[0], dir[1]);
        const mouth = ((u === 'A_C1' && (down || p.includes('TWY_C1'))) || (u === 'A_B1' && (down || p.includes('TWY_B1_S')))) && MAP[v].y === 210;
        const turn = dir && !mouth && sharp(dir[0], dir[1], MAP[v].x - U.x, MAP[v].y - U.y);
        const nd = cur.d + c + (turn ? SHARP_PENALTY : 0);
        const vk = u + '|' + v;
        if (nd < (dist.has(vk) ? dist.get(vk) : Infinity)) { dist.set(vk, nd); open.push({ id: v, d: nd, prev: cur }); }
      }
    }
    return null;
  }

  // Diğer yer trafiği [[x, y], ...] (radar.js günceller): dolu ara yoldan çıkılmaz
  let traffic = [];
  function setTraffic(list) { traffic = list || []; }
  function near(A, B, p) {
    const dx = B.x - A.x, dy = B.y - A.y;
    const t = Math.max(0, Math.min(1, ((p[0] - A.x) * dx + (p[1] - A.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(A.x + dx * t - p[0], A.y + dy * t - p[1]) < 35;
  }

  // Pistteki uçak en kısa yoldan çıkar; backtrack yalnız hedef olarak gerideki ara yol noktası seçilirse
  function runwayExit(x, y, hx, hy, rwyY, destId, noAbAc) {
    const onThis = (id) => Math.abs(MAP[id].y - rwyY) <= 8;
    if (onThis(destId)) return null;
    const f = (id) => (MAP[id].x - x) * hx + (MAP[id].y - y) * hy;
    const nodes = [...adj.keys()].filter(onThis);
    const turnBack = f(destId) < -4 && Math.abs(MAP[destId].y - rwyY) <= 218;
    const others = traffic.filter((p) => Math.hypot(p[0] - x, p[1] - y) > 20);
    const busy = (ids) => {
      // Pistten paralel taksi yoluna (210 m açığa) kadar olan bölüm
      for (let i = 0; i < ids.length - 1; i++) {
        const A = MAP[ids[i]], B = MAP[ids[i + 1]];
        if (others.some((p) => Math.abs(p[1] - rwyY) > 12 && Math.abs(p[1] - rwyY) < 190 && near(A, B, p))) return true;
        if (Math.abs(B.y - rwyY) >= 190) break;
      }
      return false;
    };
    // Puan: pistte gidilen yol 3 kat sayılır (pist meşgul kalmasın) + rota + geri dönüş / keskin çıkış payı
    for (const checkTraffic of [true, false]) {
      let best = null;
      for (const J of nodes) {
        const along = f(J), back = along < -4, dir = back ? -1 : 1;
        if (back && !turnBack) continue;
        // Uçaktan J'ye kadar pist üzerinde geçilen noktalar
        const roll = nodes.filter((id) => (back ? f(id) <= -4 && f(id) >= along : f(id) >= -4 && f(id) <= along))
          .sort((a, b) => dir * (f(a) - f(b)));
        for (const v of adj.get(J).keys()) {
          const dx = MAP[v].x - MAP[J].x, dy = MAP[v].y - MAP[J].y;
          if (onThis(v) || noAbAc(v)) continue;
          // Pist sonradan yalnız karşıya geçilebilir, üzerinde tekrar gidilemez
          const r = dijkstra(v, destId, noAbAc, [dx, dy], (a, b) => onThis(a) && onThis(b));
          if (!r || (checkTraffic && busy([J, ...r.path]))) continue;
          const score = 3 * Math.abs(along) + Math.hypot(dx, dy) + r.cost +
            (back ? 300 : 0) + (sharp(dir * hx, dir * hy, dx, dy) ? 400 : 0);
          if (!best || score < best.score) best = { score, path: roll.concat(r.path) };
        }
      }
      if (best) return best.path;
    }
    return null;
  }

  // Aynı taksi yolunda hemen arkadaki noktaya (≤700 m) doğrudan 180° geri dönülür; pistte geçerli değil
  function backtrack(x, y, hx, hy, destId) {
    const D = MAP[destId];
    const rwyY = [0, -210].find((ry) => Math.abs(y - ry) <= 30);
    if (rwyY !== undefined) {
      // Pistte: burnun gerisindeki pist noktasına doğrudan backtrack
      const dx = D.x - x;
      if (Math.abs(D.y - rwyY) > 8 || Math.abs(hx) <= 0.7 || Math.abs(dx) <= 12 || dx * hx >= 0) return null;
      return { ids: [destId], all: [destId], lengthM: Math.round(Math.abs(dx)) };
    }
    const dx = D.x - x, dy = D.y - y, len = Math.hypot(dx, dy);
    const f = dx * hx + dy * hy;
    if (len <= 12 || len > 700 || f >= 0 || Math.abs(dx * hy - dy * hx) > -f * 0.18) return null;
    const onSeg = (id) => {
      const t = Math.max(0, Math.min(1, ((MAP[id].x - x) * dx + (MAP[id].y - y) * dy) / (len * len)));
      return Math.hypot(x + dx * t - MAP[id].x, y + dy * t - MAP[id].y) <= 12;
    };
    // Arada kesintisiz asfalt olmalı: yalnız bu doğru üzerindeki düğümlerle hedefe varılabilmeli
    const from = nearestNodes(x, y, 250, 1000).find((n) => onSeg(n.id));
    if (!from || !dijkstra(from.id, destId, (id) => !onSeg(id))) return null;
    return { ids: [destId], all: [destId], lengthM: Math.round(len) };
  }

  function nearestNodes(x, y, maxDist, count) {
    const list = [];
    for (const id of adj.keys()) {
      const w = MAP[id];
      const d = Math.hypot(w.x - x, w.y - y);
      if (d <= maxDist) list.push({ id, d });
    }
    list.sort((p, q) => p.d - q.d);
    return list.slice(0, count);
  }

  /**
   * Uçağın (x, y, headingRad) bulunduğu yerden hedef noktaya en kısa taksi rotası.
   * Dönüş: { ids: [...waypointId], lengthM } veya { error: '...' }
   */
  function findRoute(x, y, headingRad, destId, fast) {
    if (!adj.has(destId)) return { error: 'Bu nokta taksi ağına bağlı değil (hedef olarak stand, taksi veya pist noktası seçin).' };
    // Uçak bir stand'ın üzerindeyse (≤30 m) rota o stand'dan (pushback noktası üzerinden) başlasın
    let starts = nearestNodes(x, y, 30, 6).filter((n) => MAP[n.id].category === 'stand').slice(0, 1);
    if (!starts.length) starts = nearestNodes(x, y, 160, 4);
    if (!starts.length) return { error: 'Uçak taksi ağından uzakta; önce bir taksi noktasına ışınlayın.' };
    let best = null;
    const hx = Math.cos(headingRad || 0), hy = Math.sin(headingRad || 0);
    // AB/AC hiçbir takside kullanılmaz (yalnız oradaki bir nokta elle seçilirse); geçilmiş noktalara dönülmez
    const isAbAc = (id) => /K2_MID|B2_MID|AC_DON/.test(id);
    const onAbAc = isAbAc(destId) || (starts[0] && isAbAc(starts[0].id));
    // V ara yolu da yalnız elle seçilirse (ya da uçak zaten üzerindeyse) kullanılır
    const isV = (id) => /TWY_V\d/.test(id);
    const onV = isV(destId) || (starts[0] && starts[0].d <= 30 && isV(starts[0].id));
    // "03L/21R noktalarını gizle" açıkken kuzey pisti ve B-C-D-E-F bağlantıları hiç kullanılmaz (uçak ya da hedef orada değilse)
    let northOff = true;
    try { northOff = localStorage.getItem('baturatc_hide03L21R') !== '0'; } catch (_) { /* yoksay */ }
    const useNorth = !northOff || y < -15 || MAP[destId].y < -15;
    const noAbAc = (id) => (!onAbAc && isAbAc(id)) || (!onV && isV(id)) || (!useNorth && MAP[id].y < -15);
    const back = backtrack(x, y, hx, hy, destId);
    if (back) return back;
    // Çimden kestirme olmasın: rota yalnız uçağın bulunduğu pist / taksi hattındaki bir düğümden başlar
    const atStand = !!(starts[0] && MAP[starts[0].id].category === 'stand');
    const inDir = atStand ? null : [hx, hy];
    if (!atStand) {
      const fwd = (n) => (MAP[n.id].x - x) * hx + (MAP[n.id].y - y) * hy;
      const side = (n) => Math.abs((MAP[n.id].x - x) * hy - (MAP[n.id].y - y) * hx);
      const near = nearestNodes(x, y, 1500, 1000).filter((n) => !noAbAc(n.id));
      const rwyY = [0, -210].find((ry) => Math.abs(y - ry) <= 30);
      let line;
      if (rwyY !== undefined) {
        const onLine = near.filter((n) => Math.abs(MAP[n.id].y - rwyY) <= 8);
        const ahead = onLine.filter((n) => fwd(n) >= -4);
        line = (ahead.length ? ahead : onLine).slice(0, 3);
      } else {
        line = near.filter((n) => n.d <= 12 || (n.d <= 600 && fwd(n) >= -4 && side(n) <= 12)).slice(0, 4);
      }
      if (line.length) starts = line;
    }
    const onRwyY = [0, -210].find((ry) => Math.abs(y - ry) <= 30);
    const exit = !atStand && onRwyY !== undefined && Math.abs(hx) > 0.7 ? runwayExit(x, y, hx, hy, onRwyY, destId, noAbAc) : null;
    if (exit) best = { r: { path: exit } };
    for (const s of exit ? [] : starts) {
      // Taksi yolundaki uçak, başka yol varken piste girip dolaşmaz
      const noRwy = (id) => noAbAc(id) || MAP[id].category === 'runway';
      // Piste giderken aprondan dolaşılmaz (uçak ve hedef apron dışındaysa)
      const isApron = (id) => /apron|pushback|stand/.test(MAP[id].category);
      let direct = null;
      if (onRwyY === undefined && MAP[destId].category === 'runway' && !isApron(s.id)) {
        direct = dijkstra(s.id, destId, (id) => noAbAc(id) || isApron(id), inDir);
        if (direct && direct.cost >= SHARP_PENALTY) direct = null;
      }
      const r = direct || (onRwyY === undefined && MAP[destId].category !== 'runway' && dijkstra(s.id, destId, noRwy, inDir)) ||
        dijkstra(s.id, destId, noAbAc, inDir);
      if (!r) continue;
      const w = MAP[s.id];
      // Uçaktan ilk düğüme ve oradan devama dönüş de sayılır
      const next = r.path[1] && MAP[r.path[1]];
      const back = !atStand && s.d > 12 && (sharp(hx, hy, w.x - x, w.y - y) ||
        (next && sharp(w.x - x, w.y - y, next.x - w.x, next.y - w.y)));
      const viaApron = onRwyY === undefined && MAP[destId].category === 'runway' && !/apron|pushback|stand/.test(MAP[s.id].category) &&
        r.path.some((id) => /apron|pushback/.test(MAP[id].category));
      const score = s.d + r.cost + (back ? SHARP_PENALTY : 0) + (viaApron ? SHARP_PENALTY : 0);
      if (!best || score < best.score) best = { score, r, startId: s.id };
    }
    if (!best) return { error: 'Bu hedefe taksi bağlantısı bulunamadı.' };
    // Doğrusal ara düğümleri ele: yalnız başlangıç, hedef ve dönüş/kavşak noktalarını bırak
    const full = best.r.path;
    const out = full.filter((id, i) => i === 0 || i === full.length - 1 || !MAP[id].isSubNode);
    let len = 0;
    for (let i = 0; i < full.length - 1; i++) len += Math.hypot(MAP[full[i]].x - MAP[full[i + 1]].x, MAP[full[i]].y - MAP[full[i + 1]].y);
    // Uçak zaten başlangıç düğümündeyse (≤12 m) onu rotaya katma
    if (out.length > 1 && Math.hypot(MAP[out[0]].x - x, MAP[out[0]].y - y) <= 12) out.shift();
    if (!out.length || (out.length === 1 && Math.hypot(MAP[out[0]].x - x, MAP[out[0]].y - y) <= 12)) return { error: 'Uçak zaten bu noktada.' };
    return { ids: out, all: full, lengthM: Math.round(len) };
  }

  return { findRoute, setTraffic, _adj: adj, _chains: EXTRA_CHAINS };
});
