'use strict';
// 读取 NWS 有效预警，逐条归类并对应到邮编。每条预警只有一个 cat：
// test 测试 / dup 重复或失效 / marine 纯海上 / ok 已对应邮编 / off 地图未覆盖 / bad 对应不上
const NWS_URL = 'https://api.weather.gov/alerts/active';
const MARINE = /^(AM|AN|GM|LC|LE|LH|LM|LO|LS|PH|PK|PM|PS|PZ|SL)/; // 海区编号前缀（含五大湖、圣劳伦斯河）
const R = {
  test: s => [`status 为 ${s}`, `status is ${s}`],
  old: ['已被更新的版本取代', 'Replaced by a newer version'], cancel: ['已取消', 'Cancelled'], expired: ['已过期', 'Expired'], same: ['与另一条重复，保留最新的一条', 'Duplicate; the latest one is kept'],
  marine: ['只涉及海区', 'Marine zones only'],
  noCode: ['预警没有给出地区编号或多边形', 'The alert has no zone code or polygon'],
  offMap: ['地图不包含该地区（美属维尔京群岛、关岛等）', 'Area is not on this map (U.S. Virgin Islands, Guam and others)'],
  noZip: ['该地区内没有邮编（如无人山区、公园或水域）', 'No ZIP codes in this area (e.g. uninhabited land, parks or water)'],
  gone: ['NWS 查不到这个分区编号', 'NWS does not recognize this zone code'],
  noGeo: e => [`分区边界读取失败（${e}），下次更新会重试`, `Could not load the zone boundary (${e}); will retry at the next update`],
  noFile: ['本地邮编边界文件读取失败', 'Could not load local ZIP code boundaries']
};

async function getJson(url, ms) {
  const r = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(ms)});
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return r.json();
}

// ---------- 归类 ----------
const ugcOf = p => [...new Set((p.geocode && p.geocode.UGC) || [])];
const vtecOf = p => ((p.parameters && p.parameters.VTEC) || []).map(v => v.split('.')).filter(v => v.length > 6); // /O.动作.局.现象.等级.编号.时间/
const endOf = p => Date.parse(p.ends || p.expires || ''); // 事件结束时间；没有时用消息到期时间
const isPast = (end, now) => end <= now; // 时间缺失(NaN)时不算过期

function triage(features, now) {
  const items = features.map(f => { const p = f.properties; return {id: p.id || f.id, f, p, codes: ugcOf(p), end: endOf(p), sent: Date.parse(p.sent) || 0, cat: null, reason: null}; });
  const set = (it, cat, reason) => { it.cat = cat; it.reason = reason; };
  const live = () => items.filter(it => !it.cat);
  for (const it of items) if (it.p.status !== 'Actual') set(it, 'test', R.test(it.p.status));
  // 被引用的是旧版本；取消消息引用的预警也随之失效
  const replaced = new Set(live().flatMap(it => (it.p.references || []).map(r => r.identifier || String(r['@id'] || '').split('/').pop())));
  for (const it of live()) {
    const v = vtecOf(it.p);
    if (it.p.messageType === 'Cancel' || (v.length && v.every(x => ['CAN', 'EXP', 'UPG'].includes(x[1])))) set(it, 'dup', R.cancel);
    else if (replaced.has(it.id)) set(it, 'dup', R.old);
    else if (isPast(it.end, now)) set(it, 'dup', R.expired);
  }
  // 同一事件（VTEC 编号相同）且地区完全相同，或内容完全相同：只留最新一条
  const newest = new Map();
  for (const it of live().sort((a, b) => b.sent - a.sent)) {
    const v = vtecOf(it.p).map(x => x.slice(2, 6).join('.')).sort().join('+'), area = [...it.codes].sort().join();
    const key = v ? v + '|' + area : ['T', it.p.senderName, it.p.event, area, it.p.areaDesc, it.p.description].join('|');
    if (newest.has(key)) set(it, 'dup', R.same); else newest.set(key, it);
  }
  for (const it of live()) if (it.codes.length && it.codes.every(c => MARINE.test(c))) set(it, 'marine', R.marine);
  return items;
}

// ---------- 多边形与邮编的重叠（在地图的等积投影上计算） ----------
const conic = (p0, p1, rot, cl, cp, k, tx, ty) => { // 与 tools/BuildData.cs 相同
  const r = Math.PI / 180, s0 = Math.sin(p0 * r), n = (s0 + Math.sin(p1 * r)) / 2, c = 1 + s0 * (2 * n - s0), r0 = Math.sqrt(c) / n;
  const raw = (l, p) => { const q = Math.sqrt(c - 2 * n * Math.sin(p)) / n; return [q * Math.sin(l * n), r0 - q * Math.cos(l * n)]; }, [xc, yc] = raw(cl * r, cp * r);
  return ([lon, lat]) => { let l = lon + rot; if (l > 180) l -= 360; if (l < -180) l += 360; const [x, y] = raw(l * r, lat * r); return [tx + k * (x - xc), ty - k * (y - yc)]; };
};
const PROJ = {US: conic(29.5, 45.5, 96, -.6, 38.7, 1300, 487.5, 305), AK: conic(55, 65, 154, -2, 58.5, 455, 88.4, 566.3), HI: conic(8, 18, 157, -3, 19.9, 1300, 221, 580.6), PR: conic(8, 18, 66, -.57, 18.2, 1900, 918, 575)};
const KM2 = st => (6371 / (st === 'AK' ? 455 : st === 'PR' ? 1900 : 1300)) ** 2; // 每平方像素的平方公里数
const areaOf = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; };
const boxOf = rs => { const b = [1e9, 1e9, -1e9, -1e9]; for (const r of rs) for (const [x, y] of r) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } return b; };
const apart = (a, b) => a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1];

function projectShape(g, st) { // 外环统一为正、内环为负
  const polys = !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : g.type === 'GeometryCollection' ? null : [];
  if (!polys) return g.geometries.flatMap(x => projectShape(x, st));
  const out = [];
  for (const poly of polys) poly.forEach((ring, i) => {
    const pts = []; for (const c of ring) { const p = (PROJ[st] || PROJ.US)(c), q = pts[pts.length - 1]; if (!q || Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > .015) pts.push(p); }
    if (pts.length < 3) return; if ((areaOf(pts) > 0) !== (i === 0)) pts.reverse(); out.push(pts);
  });
  return out;
}
function clip(r, a, b) { // 保留 a->b 一侧
  const o = [], side = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const p = r[j], q = r[i], u = side(p), v = side(q);
    if ((u >= 0) !== (v >= 0)) { const t = u / (u - v); o.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    if (v >= 0) o.push(q);
  }
  return o;
}
// 把预警多边形拆成带正负号的三角形，逐个求交后相加，凹多边形和带洞的也准确
function overlap(zip, tris) {
  let s = 0;
  for (const t of tris) { if (apart(zip.box, t.box)) continue; for (const r of zip.rings) { let c = r; for (let i = 0; i < 3 && c.length > 2; i++) c = clip(c, t.p[i], t.p[(i + 1) % 3]); if (c.length > 2) s += t.sign * areaOf(c); } }
  return Math.abs(s);
}
const inside = ([x, y], rings) => { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

const shapes = {}; // 州 -> 解码后的邮编边界
async function zipShapes(st) {
  if (shapes[st]) return shapes[st]; const d = await loadState(st);
  return shapes[st] = d.zips.map(z => {
    if (!z[4]) return {zip: z[0], at: z[5] == null ? null : [z[5], z[6]]};
    const rings = z[4].map(r => { let x = r[0], y = r[1]; const o = [[x / 200, y / 200]]; for (let i = 2; i < r.length; i += 2) o.push([(x += r[i]) / 200, (y += r[i + 1]) / 200]); return o; });
    return {zip: z[0], rings, box: boxOf(rings), area: Math.abs(rings.reduce((s, r) => s + areaOf(r), 0))};
  });
}
// 取法与预报区一致：重叠达到邮编面积 5% 或 10 平方公里；多边形很小时，占多边形 20% 也算
async function zipsInShape(geometry, states) {
  const out = [];
  for (const st of states) {
    const rings = projectShape(geometry, st); if (!rings.length) continue; const box = boxOf(rings), total = Math.abs(rings.reduce((s, r) => s + areaOf(r), 0)), tris = [], some = [];
    for (const r of rings) for (let i = 1; i < r.length - 1; i++) { const a = areaOf([r[0], r[i], r[i + 1]]); if (a) { const p = a > 0 ? [r[0], r[i], r[i + 1]] : [r[0], r[i + 1], r[i]]; tris.push({p, sign: Math.sign(a), box: boxOf([p])}); } }
    let n = 0;
    for (const z of await zipShapes(st)) {
      if (!z.rings) { if (z.at && !apart([...z.at, ...z.at], box) && inside(z.at, rings)) out.push(z.zip); continue; }
      if (apart(z.box, box)) continue; const a = overlap(z, tris); if (a < 1e-6) continue; some.push([a, z.zip]);
      if (a >= .05 * z.area || a * KM2(st) >= 10 || a >= .2 * total) { out.push(z.zip); n++; }
    }
    if (!n && some.length) out.push(some.sort((a, b) => b[0] - a[0])[0][1]);
  }
  return out;
}

// ---------- 对应邮编 ----------
const near = b => Object.values(STATES).filter(s => { const r = projectShape(b, s.st); return r.length && !apart(boxOf(r), s.box); }).map(s => s.st);
const zoneMemo = new Map();
// 本地对照表没有的分区（火险分区、NWS 新改的分区）：向 NWS 读取边界再计算
function remoteZone(type, code) {
  const key = type + '/' + code; if (zoneMemo.has(key)) return zoneMemo.get(key);
  const job = (async () => {
    let g; try { g = (await getJson(`https://api.weather.gov/zones/${key}`, 15000)).geometry; } catch (e) { throw e.status === 404 ? R.gone : R.noGeo(e.message); }
    if (!g) throw R.noGeo(L('没有边界', 'no boundary'));
    try { return await zipsInShape(g, near(g)); } catch (e) { throw R.noFile; }
  })();
  zoneMemo.set(key, job); job.catch(r => { if (r !== R.gone) zoneMemo.delete(key); }); return job;
}
async function matchItem(it) {
  const land = it.codes.filter(c => !MARINE.test(c)), onMap = land.filter(c => STATES[c.slice(0, 2)]), zips = new Set(); it.fails = [];
  const fail = (code, reason) => it.fails.push({code, reason});
  if (land.length && !onMap.length) { it.cat = 'off'; it.reason = R.offMap; return; }
  land.filter(c => !onMap.includes(c)).forEach(c => fail(c, R.offMap));
  const homes = [...new Set(onMap.map(c => c.slice(0, 2)))];
  if (it.f.geometry) { // 有多边形时以多边形为准，比整个县更精确
    it.how = 'poly';
    try { const near_ = near(it.f.geometry); (await zipsInShape(it.f.geometry, [...new Set([...homes, ...near_])])).forEach(z => zips.add(z)); if (!zips.size) fail('', R.noZip); } catch (e) { fail('', R.noFile); }
  } else {
    it.how = 'code'; const types = {}; for (const u of it.p.affectedZones || []) { const m = /\/zones\/([a-z]+)\/([A-Z]{2}[CZ]\d{3})$/.exec(u); if (m) types[m[2]] = m[1]; }
    for (const c of onMap) {
      const county = c[2] === 'C', type = types[c] || (county ? 'county' : 'forecast'), table = county ? COUNTY_ZIPS : type === 'fire' ? {} : ZONE_ZIPS;
      try {
        const list = c.endsWith('000') ? Object.keys(COUNTY_ZIPS).filter(k => k.startsWith(c.slice(0, 2) + 'C')).flatMap(k => COUNTY_ZIPS[k].split(' ')) : table[c] != null ? table[c].split(' ').filter(Boolean) : await remoteZone(type, c);
        if (list.length) list.forEach(z => zips.add(z)); else fail(c, R.noZip);
      } catch (r) { fail(c, Array.isArray(r) ? r : R.noGeo(r.message)); }
    }
    if (!onMap.length) fail('', R.noCode);
  }
  if (!zips.size) { it.cat = 'bad'; const seen = new Set(); it.reason = [0, 1].map(i => it.fails.map(f => f.reason[i]).filter(x => !seen.has(x) && seen.add(x)).join(i ? '; ' : '；')); return; }
  it.cat = 'ok'; it.zips = {}; for (const z of zips) { const st = stateOfZip(z); if (STATES[st]) (it.zips[st] = it.zips[st] || new Set()).add(z); }
  it.homes = homes.length ? homes : Object.keys(it.zips);
}

const fmtTime = s => { const m = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)/.exec(s || ''); return m ? `${m[1]} ${m[2]} (UTC${m[3] === 'Z' || /^.00:00$/.test(m[3]) ? '' : m[3].replace(/^(.)0?(\d+):00$/, '$1$2')})` : ''; };
function entriesOf(it) { // 每个涉及的州一条；edge 表示只是边界邮编被带到，不给整个州上色
  const p = it.p, par = p.parameters || {}, extreme = /CATASTROPHIC/.test([].concat(par.flashFloodDamageThreat || [], par.tornadoDamageThreat || []).join());
  return Object.entries(it.zips).map(([st, zips]) => ({origin: 'nws', st, edge: !it.homes.includes(st), zips, it, event: p.event, haz: hazardOf(p.event), lv: extreme ? 4 : levelOf(p.event), issuer: p.senderName, url: NWS_URL.replace('/active', '/') + encodeURIComponent(it.id),
    area: p.areaDesc, start: p.onset || p.effective, stop: p.ends || p.expires, sent: p.sent}));
}

// 读取并处理一次。失败时抛出错误，由调用方保留旧数据
async function fetchNws(progress) {
  const d = await getJson(NWS_URL, 30000);
  if (!d || !Array.isArray(d.features)) throw new Error(L('返回内容不是预警列表', 'the response is not an alert list'));
  if (d.pagination && d.pagination.next) throw new Error(L('返回内容不完整（有分页）', 'the response is incomplete (paged)'));
  if (!d.features.length) throw new Error(L('接口返回 0 条预警，全国没有任何预警几乎不可能，按异常处理', 'the service returned 0 alerts, which is almost never true nationwide'));
  const items = triage(d.features, Date.now()), todo = items.filter(it => !it.cat); let i = 0, done = 0;
  await Promise.all(Array.from({length: 6}, async () => {
    while (i < todo.length) { const it = todo[i++]; await matchItem(it); if (++done % 10 === 0) { progress && progress(done, todo.length); await new Promise(r => setTimeout(r)); } }
  }));
  for (const it of items) if (it.cat === 'ok') it.entries = entriesOf(it);
  return {items, at: new Date(), updated: d.updated};
}
