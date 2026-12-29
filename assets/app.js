'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---------- 灾害图层与严重程度 ----------
// 颜色由浅到深对应 1-4 级。re 按顺序匹配预警名称。
const HAZ = [
  {id:'all', name:'全部灾害', en:'All hazards', c:['#e6bfa8','#cf8a68','#ab5535','#6d2b17']},
  {id:'winter', name:'冰雪严寒', en:'Winter', c:['#b9cfe0','#84abc9','#4a7da6','#1f4a70'], re:/blizzard|winter|snow|\bice\b|icy|freez|frost|cold|chill|sleet|avalanche|雪|冰|冻|寒/i},
  {id:'flood', name:'洪水', en:'Flood', c:['#b0d6cf','#74b3a9','#35857b','#12524b'], re:/flood|hydrologic|洪|内涝|暴雨/i},
  {id:'fire', name:'山火', en:'Fire', c:['#f3c3a0','#e8905a','#cc5420','#852a08'], re:/fire|red flag|smoke|火/i},
  {id:'tropical', name:'飓风', en:'Hurricane', c:['#e6bdd0','#cf85a6','#a94a76','#6b2045'], re:/hurricane(?! force)|tropical|storm surge|typhoon|飓风|台风|热带/i},
  {id:'wind', name:'大风', en:'Wind', c:['#cfc4e0','#a692c8','#7759a3','#472f70'], re:/wind|gale|dust|hurricane force|大风|强风/i},
  {id:'heat', name:'高温', en:'Heat', c:['#f0d28a','#dfab3c','#b07c12','#6e4a05'], re:/heat|高温|热浪/i},
  {id:'storm', name:'雷暴龙卷', en:'Storm/tornado', c:['#c5c8e6','#969bd0','#5e64ad','#30357a'], re:/tornado|thunderstorm|龙卷|雷/i},
  {id:'other', name:'其他', en:'Other', c:['#cfcdc4','#a5a398','#74736a','#42423c']}
];
const ORDER = ['fire','tropical','flood','winter','heat','storm','wind'];
const H = Object.fromEntries(HAZ.map(h => [h.id, h]));
const hazardOf = e => ORDER.find(id => H[id].re.test(e)) || 'other';
const LEVELS = ['', ['提示 Advisory', 'Advisory'], ['监视 Watch', 'Watch'], ['警告 Warning', 'Warning'], ['极端警告', 'Extreme warning']];
const levelName = l => L(...LEVELS[l]);
const hazName = id => L(H[id].name, H[id].en);
const stateName = st => L(STATES[st].cn, STATES[st].en);
const num = n => n.toLocaleString('en-US');
// NWS 产品等级：Advisory < Watch < Warning。暴风雪、飓风、龙卷等警告在 NWS 预警数据里多标为 Extreme，单列为第 4 级。
function levelOf(e) {
  if (/(blizzard|hurricane|typhoon|tornado|extreme wind|storm surge|tsunami)[a-z ]*warning|(flood|tornado) emergency|evacuation|(暴风雪|飓风|龙卷)[^,，]*警告/i.test(e)) return 4;
  if (/warning|警告/i.test(e)) return 3;
  if (/watch|监视|观察/i.test(e)) return 2;
  return 1;
}

// ---------- 州界（us-atlas TopoJSON） ----------
const FIPS = {'01':'AL','02':'AK','04':'AZ','05':'AR','06':'CA','08':'CO','09':'CT','10':'DE','11':'DC','12':'FL','13':'GA','15':'HI','16':'ID','17':'IL','18':'IN','19':'IA','20':'KS','21':'KY','22':'LA','23':'ME','24':'MD','25':'MA','26':'MI','27':'MN','28':'MS','29':'MO','30':'MT','31':'NE','32':'NV','33':'NH','34':'NJ','35':'NM','36':'NY','37':'NC','38':'ND','39':'OH','40':'OK','41':'OR','42':'PA','44':'RI','45':'SC','46':'SD','47':'TN','48':'TX','49':'UT','50':'VT','51':'VA','53':'WA','54':'WV','55':'WI','56':'WY'};
const CN = {AL:'亚拉巴马州',AK:'阿拉斯加州',AZ:'亚利桑那州',AR:'阿肯色州',CA:'加利福尼亚州',CO:'科罗拉多州',CT:'康涅狄格州',DE:'特拉华州',DC:'华盛顿特区',FL:'佛罗里达州',GA:'佐治亚州',HI:'夏威夷州',ID:'爱达荷州',IL:'伊利诺伊州',IN:'印第安纳州',IA:'艾奥瓦州',KS:'堪萨斯州',KY:'肯塔基州',LA:'路易斯安那州',ME:'缅因州',MD:'马里兰州',MA:'马萨诸塞州',MI:'密歇根州',MN:'明尼苏达州',MS:'密西西比州',MO:'密苏里州',MT:'蒙大拿州',NE:'内布拉斯加州',NV:'内华达州',NH:'新罕布什尔州',NJ:'新泽西州',NM:'新墨西哥州',NY:'纽约州',NC:'北卡罗来纳州',ND:'北达科他州',OH:'俄亥俄州',OK:'俄克拉何马州',OR:'俄勒冈州',PA:'宾夕法尼亚州',RI:'罗得岛州',SC:'南卡罗来纳州',SD:'南达科他州',TN:'田纳西州',TX:'得克萨斯州',UT:'犹他州',VT:'佛蒙特州',VA:'弗吉尼亚州',WA:'华盛顿州',WV:'西弗吉尼亚州',WI:'威斯康星州',WY:'怀俄明州'};
const STATES = {};
(() => {
  const {scale, translate} = US_TOPO.transform;
  const arcs = US_TOPO.arcs.map(a => { let x = 0, y = 0; return a.map(p => [(x += p[0]) * scale[0] + translate[0], (y += p[1]) * scale[1] + translate[1]]); });
  for (const g of US_TOPO.objects.states.geometries) {
    const st = FIPS[g.id]; if (!st) continue;
    const box = [1e9, 1e9, -1e9, -1e9]; let d = '';
    for (const poly of g.type === 'Polygon' ? [g.arcs] : g.arcs) for (const ring of poly) {
      let pts = [];
      for (const i of ring) { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts = pts.concat(pts.length ? a.slice(1) : a); }
      for (const [x, y] of pts) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
      d += 'M' + pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join('L') + 'Z';
    }
    STATES[st] = {st, en: g.properties.name, cn: CN[st], d, box};
  }
  const pr = projectShape(PR_SHAPE, 'PR'); // us-atlas 的投影版不含波多黎各，单独加入
  STATES.PR = {st: 'PR', en: 'Puerto Rico', cn: '波多黎各', box: boxOf(pr), d: pr.map(r => 'M' + r.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join('L') + 'Z').join('')};
})();

// ---------- 预警数据：NWS 实时（live）+ 手动导入（report） ----------
let report = null, manual = [], alerts = [], hazard = 'all', cur = null, seq = 0;
let live = null, busy = false, failure = ''; // live：最后一次成功的结果；failure：最近一次失败的原因
const zipSet = {}; // 手动导入：州 -> 邮编 Set
function rebuild() { alerts = [...(live ? live.items.flatMap(it => it.cat === 'ok' ? it.entries : []) : []), ...manual]; }
const stateOfZip = z => ZIP_EXC[z] || ZIP3[z.slice(0, 3)];

function setReport(r) {
  report = r; manual = [];
  for (const k in zipSet) delete zipSet[k];
  if (!r) return rebuild();
  for (const st in r.zips) zipSet[st] = new Set(r.zips[st].split(' '));
  (r.sources || []).forEach(s => {
    const [issuer, event, issued, effective, area, places, note, url] = s;
    const states = [...new Set((places.match(/\b[A-Z]{2}\b/g) || []).filter(x => zipSet[x]))];
    const events = event.replace(/^新闻[:：]\s*/, '').split(/[、\/;；]/).map(x => x.trim()).filter(Boolean);
    for (const st of states) for (const ev of events)
      manual.push({st, event: ev, haz: hazardOf(ev), lv: levelOf(ev), issuer, issued, effective, area, note, url,
        mixed: events.length > 1, vague: events.length > 1 && states.length > 1});
  });
  (r.rows || []).forEach(a => manual.push({...a, haz: hazardOf(a.event), lv: levelOf(a.event), zips: new Set(a.zips.split(' '))}));
  rebuild();
}
const manualName = () => report.sources.length ? L('旧版整州数据', 'Old statewide data') : L('手动导入数据', 'Manually imported data');
const p2 = n => String(n).padStart(2, '0');
const clock = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}${L('（本机时间）', ' (your local time)')}`;
const STALE = 25 * 60e3;
function drawStatus() {
  $('asof').textContent = L('NWS 实时预警', 'Live NWS alerts') + ' · ' + (live ? L('最后成功更新：', 'Last successful update: ') + clock(live.at) : L('尚未成功获取', 'Not loaded yet')) + ' · ' + (busy ? L('正在更新…', 'Updating…') : L('每 10 分钟自动更新', 'Updates every 10 minutes'));
  $('refresh').textContent = L('刷新', 'Refresh'); $('refresh').disabled = busy;
  $('manual').hidden = !report;
  if (report) $('manual').textContent = `${manualName()} · ${L('数据日期：', 'Data date: ')}${report.date || L('未注明', 'not stated')} · ${L('手动导入，非 NWS 官方实时数据，在地图上以斜纹显示', 'Imported by hand, not live NWS data; shown as stripes on the map')}`;
  const old = live && (failure || Date.now() - live.at > STALE), none = !live && failure;
  $('warn').hidden = !(old || none);
  $('warn').textContent = none ? L(`未能获取预警（${failure}）。地图没有实时数据，不代表没有预警。请点“刷新”重试。`, `Could not load alerts (${failure}). The map has no live data; this does not mean there are no alerts. Click Refresh to try again.`)
    : old ? L(`数据可能已过期。${failure ? `最近一次更新失败（${failure}），` : ''}现在显示的是 ${clock(live.at)} 的数据。`, `Data may be out of date. ${failure ? `The latest update failed (${failure}). ` : ''}Showing data from ${clock(live.at)}.`) : '';
  $('cover').hidden = !!live || !!report;
  $('cover').innerHTML = none ? `<b>${L('未能获取预警', 'Could not load alerts')}</b><span>${L('这不代表没有预警', 'This does not mean there are no alerts')}</span>` : `<b>${L('正在获取 NWS 预警…', 'Loading NWS alerts…')}</b>`;
}
function drawChrome() { // 页头等固定文字
  const title = L('美国天气影响地图', 'U.S. Weather Impact Map');
  document.documentElement.lang = L('zh-CN', 'en'); document.title = $('title').textContent = title; svg.setAttribute('aria-label', title);
  drawStatus();
  $('q').placeholder = L('输入 5 位邮编', '5-digit ZIP'); $('q').setAttribute('aria-label', L('搜索邮编', 'Search ZIP code')); $('go').textContent = L('查找', 'Search');
  $('imp').textContent = L('导入 Excel', 'Import Excel'); $('reset').textContent = L('移除导入数据', 'Remove imported data'); $('back').textContent = L('← 返回全美', '← Back to U.S.');
  $('wh').innerHTML = `<i></i>${L('仓库', 'Warehouses')}`;
  $('tabs').setAttribute('aria-label', L('灾害图层', 'Hazard layers')); $('lang').textContent = L('English', '中文'); $('lang').lang = L('en', 'zh-CN');
}
const inLayer = a => hazard === 'all' || a.haz === hazard;
const isNws = a => a.origin === 'nws';
const of = st => alerts.filter(a => a.st === st && inLayer(a)).sort((a, b) => isNws(b) - isNws(a) || b.lv - a.lv);
const core = st => of(st).filter(a => !a.edge); // 全美视图用：不含只碰到边界邮编的预警
const maxLv = l => l.reduce((m, a) => Math.max(m, a.lv), 0);
const base = () => live ? 'var(--land)' : 'var(--unknown)'; // 没有实时数据时不用“无预警”的颜色
const color = lv => H[hazard].c[lv - 1];
const fillOf = (nws, man) => nws ? color(nws) : man ? `url(#m${man})` : base(); // NWS 实色，手动导入斜纹
const swatch = l => { const n = maxLv(l.filter(isNws)), m = maxLv(l); return n ? color(n) : `repeating-linear-gradient(135deg,#fff 0 2px,${color(m)} 2px 5px)`; };

// 从来源的“原文所列区域”找出点名的预报区、县、城市。返回 'all'、Set 或 null（只说了州内一部分）
const norm = s => s.toLowerCase().replace(/[.'’]/g, '').replace(/-/g, ' ').replace(/\bsaint\b/g, 'st').replace(/\s+/g, ' ').trim();
const wordRe = w => new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '(?=$|[^a-z])');
function coverage(a, data) {
  if (a.zips) return a.zips;
  if (a.vague) return null;
  const S = STATES[a.st], sep = '[,;，；()（）、/]';
  const names = S.st === 'DC' ? 'Washington,? D\\.?C\\.?|District of Columbia' : S.en;
  if (new RegExp(`(^|${sep}|另含|\\band)\\s*(${names})\\s*($|${sep}|and\\b)`).test(a.area)) return 'all';
  const zones = new Set(), counties = new Set(), cities = new Set();
  const zs = data.zones.map(([c, n], i) => [i, norm(n)]).sort((x, y) => y[1].length - x[1].length);
  const cs = [...new Set(data.zips.map(z => z[2]).filter(Boolean))];
  const base = c => norm(c.replace(/ (County|Parish|Borough|Census Area|Municipality|city)$/i, '')), plain = new Set(cs.map(base)); // 与县同名的预报区按县取，避免带进邻县
  for (const seg of a.area.split(/[()（）;；]/)) {
    let t = norm(seg); const hasCounty = /count(y|ies)|县|parish|borough|municipality/i.test(seg);
    for (const [i, n] of zs) if (!plain.has(n) && (hasCounty || n.includes(' ')) && wordRe(n).test(t)) { zones.add(i); t = t.replace(wordRe(n), '$1 #'); }
    if (hasCounty) for (const c of cs) if (wordRe(norm(c.replace(/ (County|Parish|Borough|Census Area|Municipality|city)$/i, ''))).test(t)) counties.add(c);
    const m = seg.match(/^\s*([A-Za-z .'-]+),\s*([A-Z]{2})\s*$/);
    if (m && m[2] === a.st && !hasCounty) cities.add(norm(m[1]));
  }
  const out = new Set(data.zips.filter(z => z[3].some(i => zones.has(i)) || counties.has(z[2]) || cities.has(norm(z[1]))).map(z => z[0]));
  return out.size ? out : null;
}

// ---------- 州数据按需加载 ----------
const cache = {}, waiting = {};
window.ZIPDATA = (st, d) => { cache[st] = d; };
function loadState(st) {
  if (cache[st]) return Promise.resolve(cache[st]);
  return waiting[st] = waiting[st] || new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = `data/zips/${st}.js`;
    s.onload = () => cache[st] ? ok(cache[st]) : no(new Error(st)); s.onerror = () => { delete waiting[st]; s.remove(); no(new Error(st)); };
    document.head.append(s);
  });
}

// ---------- 视图 ----------
const svg = $('map'), view = {k: 1, x: 0, y: 0}; let anim = 0;
function place(k, x, y) {
  view.k = k; view.x = x; view.y = y;
  $('view').setAttribute('transform', `translate(${x},${y}) scale(${k})`);
  document.querySelectorAll('#map pattern:not(#logo)').forEach(p => p.setAttribute('patternTransform', `scale(${1 / k})`));
  document.querySelectorAll('#dots circle').forEach(c => c.setAttribute('r', (c.classList.contains('hit') ? 7 : 3) / k));
  document.querySelectorAll('#sites circle').forEach(c => c.setAttribute('r', SITE_R / k)); placeSite();
}
function fly(k, x, y) {
  const n = ++anim, a = {...view}, t0 = performance.now();
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return place(k, x, y);
  const step = t => {
    if (n !== anim) return; const p = Math.min(1, Math.max(0, (t - t0) / 420)), e = 1 - (1 - p) ** 3, kk = a.k * (k / a.k) ** e;
    // 按缩放比例插值平移，画面不会甩开
    const w = Math.abs(k - a.k) < 1e-6 ? e : (kk - a.k) / (k - a.k);
    place(kk, a.x + (x - a.x) * w, a.y + (y - a.y) * w); if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function fit(b) { const k = Math.min(900 / (b[2] - b[0]), 550 / (b[3] - b[1])); fly(k, 487.5 - k * (b[0] + b[2]) / 2, 305 - k * (b[1] + b[3]) / 2); }

function drawTabs() {
  $('tabs').innerHTML = HAZ.filter(h => h.id !== 'other' || alerts.some(a => a.haz === 'other')).map(h => {
    const n = live || report ? new Set(alerts.filter(a => !a.edge && (h.id === 'all' || a.haz === h.id)).map(a => a.st)).size : '–';
    return `<button data-h="${h.id}" aria-pressed="${h.id === hazard}"><i style="background:${h.c[2]}"></i>${hazName(h.id)}<span>${n === '–' ? n : L(n + ' 州', n)}</span></button>`;
  }).join('');
}
function drawLegend() {
  $('legend').innerHTML = [1, 2, 3, 4].map(l => `<span><i style="background:${color(l)}"></i>${levelName(l)}</span>`).join('') +
    (report ? `<span><i style="background:repeating-linear-gradient(135deg,#fff 0 2px,${color(3)} 2px 5px)"></i>${L('手动导入', 'Imported')}</span>` : '') +
    (cur && report ? `<span><i style="background:repeating-linear-gradient(135deg,var(--land) 0 2px,${H[hazard].c[1]} 2px 4px)"></i>${L('导入：按全州通报，原文未点名', 'Imported: statewide notice, not named')}</span>` : '') +
    `<span><i style="background:${base()};outline:1px solid var(--line)"></i>${live ? L('无有效预警', 'No active alert') : L('未获取到数据', 'No data')}</span>` + (cur ? `<span><i style="background:#f3efe4;outline:1px solid var(--line)"></i>${L('无邮编覆盖', 'No ZIP code area')}</span>` : '');
  $('mpat').innerHTML = [1, 2, 3, 4].map(l => `<pattern id="m${l}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="scale(${1 / view.k})"><rect width="6" height="6" fill="#fff"/><path d="M-1,1 l2,-2 M0,6 l6,-6 M5,7 l2,-2" style="stroke:${color(l)};stroke-width:2.6"/></pattern>`).join('');
  svg.querySelector('.h0').style.fill = '#e4e1d5';
  svg.querySelector('.h1').style.cssText = `stroke:${H[hazard].c[1]};stroke-width:1.3`;
}
function drawStates() {
  $('states').innerHTML = Object.values(STATES).sort((a, b) => (a.st === 'DC') - (b.st === 'DC')).map(s => `<path data-st="${s.st}" class="${s.st === cur ? 'cur' : ''}" d="${s.d}" style="fill:${fillOf(maxLv(core(s.st).filter(isNws)), maxLv(core(s.st)))}"/>`).join('');
}
// 每个邮编的等级：lv>0 原文点名；lv=0 且 wide 表示仅按全州通报
let zinfo = new Map(), found = null; // found：搜索到的邮编
function drawZips() {
  const d = cache[cur], list = of(cur).map(a => ({a, cov: coverage(a, d)})), set = zipSet[cur] || new Set();
  let html = ''; zinfo = new Map(); const cnt = {nws: 0, named: 0, wide: 0, noGeo: 0};
  for (const z of d.zips) {
    const hit = set.has(z[0]), own = list.filter(l => isNws(l.a) ? l.cov.has(z[0]) : hit && (l.cov === 'all' || (l.cov && l.cov.has(z[0])))).map(l => l.a);
    // 四列格式的预警只作用于列出的邮编
    const wide = hit && !own.some(a => !isNws(a)) && list.some(l => !l.a.zips);
    const nws = maxLv(own.filter(isNws)), man = maxLv(own); zinfo.set(z[0], {z, own, wide});
    if (nws) cnt.nws++; if (own.some(a => !isNws(a))) cnt.named++; else if (wide) cnt.wide++;
    if (z[4]) {
      const p = z[4].map(r => { let x = r[0], y = r[1], s = `M${x / 200},${y / 200}L`; for (let i = 2; i < r.length; i += 2) s += `${(x += r[i]) / 200},${(y += r[i + 1]) / 200} `; return s + 'Z'; }).join('');
      html += `<path data-z="${z[0]}" d="${p}" style="fill:${!man && wide ? 'url(#hatch)' : fillOf(nws, man)}"/>`;
    } else if (own.length || wide) cnt.noGeo++;
  }
  $('zips').innerHTML = html;
  const f = found && zinfo.get(found); // 没有边界的邮编平时不画，搜索到时才打点
  $('dots').innerHTML = f && !f.z[4] && f.z[5] != null ? `<circle class="hit" data-z="${found}" cx="${f.z[5]}" cy="${f.z[6]}" r="${7 / view.k}"/>` : '';
  return {list, cnt};
}
const line = (zh, en, html, cls) => `<div${cls ? ` class="${cls}"` : ''}>${L(zh + '：', en + ': ')}${html}</div>`;
function nwsHtml(a) {
  const it = a.it, f = it.fails;
  return `<div class="al"><b>${esc(a.event)}</b><div class="mute"><span class="tag">${L('NWS 官方', 'NWS official')}</span> ${hazName(a.haz)} · ${levelName(a.lv)}</div>` +
    line('有效时间', 'In effect', `${fmtTime(a.start)} ${L('至', 'to')} ${fmtTime(a.stop)}`) + line('发布', 'Issued', fmtTime(a.sent)) + line('地区', 'Area', esc(a.area)) +
    line('本州对应', 'Matched in this state', L(`${num(a.zips.size)} 个邮编（${it.how === 'poly' ? '按预警多边形' : '按预报区或县'}）`, `${num(a.zips.size)} ZIP codes (by ${it.how === 'poly' ? 'alert polygon' : 'forecast zone or county'})`)) +
    (a.edge ? `<div class="mute">${L('预警发布在邻州，本州只有边界处的邮编被涉及', 'Issued for a neighboring state; only border ZIP codes here are involved')}</div>` : '') +
    (f.length ? `<div class="mute">${L('有部分地区未能对应，见下方核对表', 'Some areas could not be matched; see the check table below')}</div>` : '') +
    line('来源', 'Source', `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.issuer)}</a>`, 'mute') + '</div>';
}
function alertHtml({a, cov}) {
  if (isNws(a)) return nwsHtml(a);
  const who = esc(dataText(a.issuer || '')), note = dataText(a.note || '');
  const scope = a.vague ? L('来源同时列了多个州和多种预警，未说明各州对应哪种', 'the source lists several states and several alerts without saying which applies where')
    : cov === 'all' ? L('全州', 'whole state') : cov ? L(cov.size + ' 个邮编', num(cov.size) + ' ZIP codes') : L('只说到州内一部分，未能对应到县', 'part of the state only; could not be matched to counties');
  return `<div class="al"><b>${esc(dataText(a.event))}</b><div class="mute"><span class="tag man">${manualName()} ${esc(report.date)}</span> ${hazName(a.haz)} · ${levelName(a.lv)}</div>` +
    (a.effective ? line('有效时间', 'In effect', esc(dataText(a.effective))) : '') + (a.issued ? line('发布', 'Issued', esc(dataText(a.issued))) : '') +
    (a.area ? line('原文区域', 'Area in source', esc(dataText(a.area))) : '') + line('点名范围', 'Named area', scope) +
    (a.mixed && !a.vague ? `<div class="mute">${L('来源同时列了多种预警，未说明各县对应哪种', 'The source lists several alerts without saying which county each applies to')}</div>` : '') +
    (note ? `<div class="mute">${lang === 'en' && HAN.test(note) ? 'Note (Chinese only): ' : ''}${esc(note)}</div>` : '') +
    (who ? line('来源', 'Source', /^https?:\/\//.test(a.url) ? `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${who}</a>` : who, 'mute') : '') + '</div>';
}

// ---------- 核对表 ----------
const CATS = [['marine', '海上预警', 'Marine alerts'], ['test', '测试消息', 'Test messages'], ['dup', '重复或失效', 'Duplicate or no longer valid'], ['ok', '成功对应邮编', 'Matched to ZIP codes'], ['bad', '对应不上', 'Not matched'], ['off', '地图未覆盖', 'Not on this map']];
function drawAudit() {
  const box = $('audit'), open_ = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.k)); box.hidden = !live; if (!live) return;
  const by = Object.fromEntries(CATS.map(([k]) => [k, live.items.filter(it => it.cat === k)])), sum = CATS.reduce((n, [k]) => n + by[k].length, 0), total = live.items.length;
  const count = (list, f) => Object.entries(list.reduce((o, it) => { const k = f(it); o[k] = (o[k] || 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join(L('，', ', '));
  const fold = (k, title, html) => `<details data-k="${k}"${open_.has(k) ? ' open' : ''}><summary>${title}</summary>${html}</details>`;
  const item = (it, why) => `<li><b>${esc(it.p.event)}</b> · ${esc(it.p.senderName)}<br>${esc(it.p.areaDesc)}<br><span class="mute">${why}</span></li>`;
  const part = by.ok.filter(it => it.fails.length), bad = by.bad;
  box.innerHTML = `<h2>${L('核对数字', 'Check')}</h2><table><tr><th>${L('读取总数', 'Total received')}</th><td>${total}</td></tr>` + CATS.map(([k, zh, en]) => `<tr><th>${L(zh, en)}</th><td>${by[k].length}</td></tr>`).join('') +
    `<tr><th>${L('各类合计', 'Sum of all categories')}</th><td>${sum} ${sum === total ? L('✓ 与总数一致', '✓ matches total') : L('✗ 与总数不符', '✗ does not match')}</td></tr></table>` +
    fold('bad', L(`对应不上的预警（${bad.length}）`, `Alerts not matched (${bad.length})`), bad.length ? `<ul>${bad.map(it => item(it, L('原因：', 'Reason: ') + esc(L(...it.reason)) + (it.codes.length ? ` · ${esc(it.codes.join(' '))}` : ''))).join('')}</ul>` : `<p class="mute">${L('没有', 'None')}</p>`) +
    fold('off', L(`地图未覆盖（${by.off.length}）`, `Not on this map (${by.off.length})`), by.off.length ? `<ul>${by.off.map(it => item(it, `${esc(L(...it.reason))} · ${esc(it.codes.join(' '))}`)).join('')}</ul>` : `<p class="mute">${L('没有', 'None')}</p>`) +
    fold('part', L(`已对应，但有部分地区对应不上（${part.length}，已计入“成功对应邮编”）`, `Matched, but some areas were not (${part.length}, counted as matched)`), part.length ? `<ul>${part.map(it => item(it, it.fails.map(f => `${esc(f.code)} ${esc(L(...f.reason))}`).join(L('；', '; ')))).join('')}</ul>` : `<p class="mute">${L('没有', 'None')}</p>`) +
    fold('marine', L(`海上预警（${by.marine.length}）`, `Marine alerts (${by.marine.length})`), `<p>${count(by.marine, it => it.p.event)}</p>`) +
    fold('dup', L(`重复或失效、测试消息（${by.dup.length + by.test.length}）`, `Duplicate, no longer valid, or test (${by.dup.length + by.test.length})`), `<p>${count([...by.dup, ...by.test], it => L(...it.reason)) || L('没有', 'None')}</p>`);
}

function render() {
  drawAudit(); drawChrome(); drawTabs(); drawLegend(); drawStates(); drawSite(); hideTip();
  svg.classList.toggle('in', !!cur); $('back').hidden = !cur;
  $('outline').innerHTML = cur ? `<path d="${STATES[cur].d}"/>` : ['AK', 'HI', 'PR'].map(s => { const b = STATES[s].box; return `<path class="inset" d="M${b[0] - 6},${b[1] - 6}H${b[2] + 6}V${Math.min(609, b[3] + 6)}H${b[0] - 6}Z"/><text x="${b[2] + 4}" y="${b[1] - 10}" text-anchor="end">${stateName(s)}</text>`; }).join('');
  if (!cur) {
    $('zips').innerHTML = $('dots').innerHTML = ''; $('where').textContent = L('全美', 'United States') + ' · ' + hazName(hazard);
    $('hint').textContent = L('点击一个州，放大查看受影响邮编。州的颜色取该州等级最高的一条预警，不代表全州都受影响。', 'Click a state to zoom in and see affected ZIP codes. Each state is colored by its highest-level alert, which may cover only part of the state.');
    if (!live && !report) { $('side').innerHTML = `<p class="mute">${failure ? L('未能获取预警，请点“刷新”重试。', 'Could not load alerts. Click Refresh to try again.') : L('正在获取 NWS 预警…', 'Loading NWS alerts…')}</p>`; return; }
    const rows = Object.values(STATES).map(s => [s, core(s.st)]).filter(r => r[1].length).map(([s, l]) => [s, l, maxLv(l.filter(isNws))]).sort((a, b) => b[2] - a[2] || maxLv(b[1]) - maxLv(a[1]) || a[0].st.localeCompare(b[0].st)); // 先按 NWS 等级，只有导入数据的州排在最后
    $('side').innerHTML = `<h2>${L(`受影响的州（${rows.length}）`, `Affected states (${rows.length})`)}</h2>` + (rows.map(([s, l, n]) => `<button class="row" data-st="${s.st}"><i style="background:${swatch(l)}"></i>${stateName(s.st)} ${s.st}<span>${levelName(n || maxLv(l))}${l.some(a => !isNws(a)) ? (n ? L(' + 导入', ' + imported') : L('（导入）', ' (imported)')) : ''}</span></button>`).join('') || `<p class="mute">${live ? L(`目前没有${hazard === 'all' ? '' : hazName(hazard)}预警。`, `No active alerts in this layer (${hazName(hazard)}).`) : L('没有实时数据，无法判断。', 'No live data, so this is unknown.')}</p>`);
    return;
  }
  const S = STATES[cur]; $('where').textContent = `${L(S.cn + ' ', '')}${S.en} · ${hazName(hazard)}`;
  if (!cache[cur]) { $('zips').innerHTML = $('dots').innerHTML = ''; $('side').innerHTML = `<p class="mute">${L('正在加载邮编边界…', 'Loading ZIP code boundaries…')}</p>`; $('hint').textContent = ''; return; }
  const {list, cnt} = drawZips();
  $('hint').textContent = L('滚轮缩放，拖动平移。PO Box 等没有边界的邮编不在图上显示，搜索该邮编可查看。', 'Scroll to zoom, drag to pan. ZIP codes without a boundary, such as PO boxes, are not shown on the map; search for one to see it.');
  const lost = live ? live.items.filter(it => it.cat === 'bad' && it.codes.some(c => c.startsWith(cur))).length : 0;
  $('side').innerHTML = `<h2>${stateName(cur)}</h2>` + (live ? '' : `<p><b>${failure ? L('未能获取 NWS 预警，不代表没有预警。', 'NWS alerts could not be loaded. This does not mean there are none.') : L('正在获取 NWS 预警…', 'Loading NWS alerts…')}</b></p>`) +
    (live ? `<p>${L(`NWS 预警涉及 <b>${num(cnt.nws)}</b> 个邮编`, `ZIP codes under NWS alerts: <b>${num(cnt.nws)}</b>`)}</p>` : '') +
    (report ? `<p>${L(`导入数据：点名 <b>${num(cnt.named)}</b> 个，按全州通报未点名 <b>${num(cnt.wide)}</b> 个`, `Imported data: <b>${num(cnt.named)}</b> named, <b>${num(cnt.wide)}</b> statewide notice only`)}</p>` : '') +
    (cnt.noGeo ? `<p class="mute">${L(`其中 ${num(cnt.noGeo)} 个没有边界，图上不显示，可搜索查看`, `Of these, ${num(cnt.noGeo)} have no boundary and are not shown on the map; search to see them`)}</p>` : '') +
    (lost ? `<p class="lost">${L(`另有 ${lost} 条该州的预警对应不上邮编，见下方核对表。`, `${lost} more alert(s) for this state could not be matched; see the check table below.`)}</p>` : '') +
    (live && !list.length ? `<p class="mute">${L(`该州目前没有${hazard === 'all' ? '' : hazName(hazard)}预警。`, `No active alerts for this state in this layer (${hazName(hazard)}).`)}</p>` : '') + list.map(alertHtml).join('');
}
function say(t) { $('msg').textContent = t || ''; }
async function open(st, zip) {
  const n = ++seq; cur = st; found = zip || null; say(); render(); fit(STATES[st].box);
  try { await loadState(st); } catch (e) { if (n === seq) { $('side').innerHTML = ''; say(L(`${CN[st]}的邮编边界没有加载成功。请确认 data 文件夹和 index.html 放在一起，再点一次。`, `Could not load ZIP code boundaries for ${STATES[st].en}. Make sure the data folder is next to index.html, then try again.`)); } return; }
  if (n !== seq) return; render(); if (zip) mark(zip);
}
function home() { seq++; cur = null; found = null; sites = []; say(); render(); fly(1, 0, 0); }
function mark(zip) {
  const i = zinfo.get(zip); if (!i) return say(notFound(zip));
  const el = i.z[4] ? $('zips').querySelector(`[data-z="${zip}"]`) : $('dots').firstElementChild;
  if (el) {
    el.classList.add('hit'); el.parentNode.append(el);
    const b = el.getBBox(), pad = Math.max(b.width, b.height, 4) * 1.2; fit([b.x - pad, b.y - pad, b.x + b.width + pad, b.y + b.height + pad]);
  }
  say(zipText(i).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'") + (i.z[4] ? '' : ' · ' + (el ? L('该邮编没有边界，圆点是所在城市的大致位置', 'This ZIP code has no boundary; the dot is the approximate location of its city') : L('该邮编没有边界和位置信息，无法在图上显示', 'This ZIP code has no boundary or location, so it cannot be shown on the map'))));
}
const notFound = z => L(`没有找到邮编 ${z}。`, `ZIP code ${z} not found.`);
const zipText = i => `<b>${i.z[0]} ${esc(i.z[1])}</b> ${esc(i.z[2])} · ` + ([...i.own.map(brief), ...(i.wide ? [`[${manualName()}] ` + L('按全州通报，原文未点名该地', 'statewide notice; this area is not named')] : [])].join(L('；', '; '))
  || (!live ? L('未获取到 NWS 数据，无法判断', 'NWS data not loaded; unknown') : hazard === 'all' ? L('没有有效预警', 'No active alert') : L(`没有${hazName(hazard)}预警`, `No active alert in this layer (${hazName(hazard)})`)));
const brief = a => (isNws(a) ? '' : `[${manualName()}] `) + esc(dataText(a.event)) + L(`（${levelName(a.lv)}）`, ` (${levelName(a.lv)})`) + (isNws(a) ? L('，至 ', ', until ') + fmtTime(a.stop) : a.effective ? L('，', ', ') + esc(dataText(a.effective)) : '');

// ---------- 仓库打点：图上只有点，点击后才显示地址 ----------
const SITE_R = 11; // 图标半径
let sites = []; // 弹窗里正在显示的仓库
$('sites').innerHTML = WAREHOUSES.map((w, i) => `<circle data-w="${i}" cx="${w.x}" cy="${w.y}" r="${SITE_R}" fill="url(#logo)" tabindex="0" role="button" aria-label="${esc(w.name)}"/>`).join('');
function openSite(i) { // 离得太近、点会叠在一起的仓库一并列出
  const s = WAREHOUSES[i]; sites = [s, ...WAREHOUSES.filter(w => w !== s && Math.hypot(w.x - s.x, w.y - s.y) * view.k < SITE_R * 2)]; drawSite();
  if (cur !== s.st) open(s.st); // 打开仓库所在的州；已在该州时保持当前缩放
}
function closeSite() { sites = []; drawSite(); }
function drawSite() {
  $('site').hidden = !sites.length; if (!sites.length) return;
  $('site').setAttribute('aria-label', L('仓库', 'Warehouse'));
  $('site').innerHTML = `<button id="sx" aria-label="${L('关闭', 'Close')}">×</button>` + sites.map(w => {
    const l = alerts.filter(a => isNws(a) && a.zips.has(w.zip)).sort((a, b) => b.lv - a.lv); // 不受所选灾害图层影响
    return `<div class="wh"><b>${esc(w.name)} ${L('仓库', 'warehouse')}</b><div>${esc(w.addr)}</div>` + (l.length ? l.map(a => `<div class="lost">${brief(a)}</div>`).join('')
      : `<div class="mute">${live ? L('该邮编目前没有 NWS 预警', 'No active NWS alert for this ZIP code') : L('未获取到 NWS 数据，无法判断', 'NWS data not loaded; unknown')}</div>`) + '</div>';
  }).join('');
  placeSite();
}
function placeSite() { // 弹窗跟着点移动；点移出画面时关闭
  if (!sites.length) return; const box = $('site'), m = svg.getScreenCTM(), o = box.parentNode.getBoundingClientRect(), r = svg.getBoundingClientRect();
  const p = new DOMPoint(view.x + sites[0].x * view.k, view.y + sites[0].y * view.k).matrixTransform(m);
  if (p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom) return closeSite();
  const x = p.x - o.left, y = p.y - o.top, below = y + 12 + box.offsetHeight <= o.height || y < box.offsetHeight + 12;
  box.style.left = Math.max(0, Math.min(x + 12, o.width - box.offsetWidth)) + 'px'; box.style.top = (below ? y + 12 : y - box.offsetHeight - 12) + 'px';
}

// ---------- 交互 ----------
const tip = $('tip'); const hideTip = () => { tip.hidden = true; };
function showTip(e) {
  const t = e.target; let h = '';
  if (t.dataset.z) h = zipText(zinfo.get(t.dataset.z));
  else if (t.dataset.st) {
    const s = STATES[t.dataset.st], l = core(s.st), n = new Set(l.filter(isNws).flatMap(a => [...a.zips])).size;
    h = `<b>${L(s.cn + ' ', '')}${s.en}</b>` + (live ? L(`NWS 预警涉及 ${num(n)} 个邮编`, `${num(n)} ZIP codes under NWS alerts`) : L('未获取到 NWS 数据', 'NWS data not loaded')) + l.slice(0, 4).map(a => '<br>' + brief(a)).join('') + (l.length > 4 ? `<br>${L(`另有 ${l.length - 4} 条`, `${l.length - 4} more`)}` : '');
  }
  if (!h) return hideTip();
  tip.innerHTML = h; tip.hidden = false;
  tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = (e.clientY + 18 + tip.offsetHeight > innerHeight ? Math.max(8, e.clientY - tip.offsetHeight - 12) : e.clientY + 18) + 'px';
}
const pt = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
let drag = null, moved = false;
svg.addEventListener('pointerdown', e => { moved = false; if (cur) { anim++; const p = pt(e); drag = {p, x: view.x, y: view.y}; } });
addEventListener('pointermove', e => {
  if (!drag) return; const p = pt(e), dx = p.x - drag.p.x, dy = p.y - drag.p.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; if (moved) { hideTip(); place(view.k, drag.x + dx, drag.y + dy); }
});
addEventListener('pointerup', () => { drag = null; }); addEventListener('pointercancel', () => { drag = null; });
svg.addEventListener('pointermove', e => { if (!(drag && moved)) showTip(e); });
svg.addEventListener('pointerleave', hideTip);
svg.addEventListener('wheel', e => {
  if (!cur) return; e.preventDefault(); anim++; const p = pt(e), k = Math.min(600, Math.max(1, view.k * Math.exp(-e.deltaY * .0015))), r = k / view.k;
  place(k, p.x - (p.x - view.x) * r, p.y - (p.y - view.y) * r);
}, {passive: false});
svg.addEventListener('click', e => {
  if (moved) return; if (e.target.dataset.w) return openSite(+e.target.dataset.w); if (sites.length) closeSite();
  const st = e.target.dataset.st; if (st && st !== cur) open(st);
});
$('sites').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSite(+e.target.dataset.w); } });
$('site').addEventListener('click', e => { if (e.target.id === 'sx') closeSite(); }); addEventListener('resize', placeSite);
$('wh').onclick = () => { const on = $('wh').getAttribute('aria-pressed') !== 'true'; $('wh').setAttribute('aria-pressed', on); $('sites').style.display = on ? '' : 'none'; if (!on) closeSite(); };
$('side').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) open(b.dataset.st); });
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { hazard = b.dataset.h; say(); render(); $('tabs').querySelector(`[data-h=${hazard}]`).focus(); } });
$('back').onclick = home; addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (sites.length) closeSite(); else if (cur) home(); });
$('search').onsubmit = e => {
  e.preventDefault(); const z = $('q').value.trim(), st = /^\d{5}$/.test(z) && stateOfZip(z);
  if (!st || !STATES[st]) return say(/^\d{5}$/.test(z) ? notFound(z) : L('请输入 5 位数字邮编。', 'Enter a 5-digit ZIP code.')); open(st, z);
};
$('lang').onclick = () => { lang = L('en', 'zh'); try { localStorage.setItem('lang', lang); } catch (_) {} say(); render(); }; // 保持当前州和缩放位置

// ---------- 导入 Excel（不联网，文件只在本机读取） ----------
async function readXlsx(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = {}; let p = buf.byteLength - 22;
  while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--; if (p < 0) throw new Error(L('这不是有效的 .xlsx 文件', 'this is not a valid .xlsx file'));
  const n = v.getUint16(p + 10, true); p = v.getUint32(p + 16, true);
  for (let i = 0; i < n; i++) {
    const nl = v.getUint16(p + 28, true); files[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = [v.getUint16(p + 10, true), v.getUint32(p + 20, true), v.getUint32(p + 42, true)];
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const xml = async name => {
    const f = files[name]; if (!f) return null; const s = f[2] + 30 + v.getUint16(f[2] + 26, true) + v.getUint16(f[2] + 28, true), raw = u8.subarray(s, s + f[1]);
    const txt = f[0] ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(raw);
    return new DOMParser().parseFromString(txt, 'application/xml');
  };
  const ss = await xml('xl/sharedStrings.xml'), shared = ss ? [...ss.getElementsByTagNameNS('*', 'si')].map(x => [...x.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('')) : [];
  const rel = Object.fromEntries([...(await xml('xl/_rels/workbook.xml.rels')).documentElement.children].map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const out = {};
  for (const s of (await xml('xl/workbook.xml')).getElementsByTagNameNS('*', 'sheet')) {
    const name = s.getAttribute('name'); if (Object.keys(out).length && name !== '信息来源') continue; // 只读第一张表和信息来源表
    const t = rel[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')];
    out[name] = [...(await xml(t[0] === '/' ? t.slice(1) : 'xl/' + t)).getElementsByTagNameNS('*', 'row')].map(r => {
      const row = []; for (const c of r.children) { const col = [...c.getAttribute('r').replace(/\d/g, '')].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1, tx = c.textContent; row[col] = (c.getAttribute('t') === 's' ? shared[+tx] : tx).trim(); }
      return Array.from(row, x => x || '');
    });
  }
  return out;
}
function toReport(sheets, fileName) {
  const all = Object.values(sheets), [head, ...rows] = all[0], col = re => head.findIndex(h => re.test(h));
  const iz = col(/邮编|zip/i), ty = col(/天气类型|灾害|类型/), ti = col(/时间/), no = col(/要点|备注/), m = fileName.match(/(20\d\d)-?(\d\d)-?(\d\d)/);
  if (iz < 0) throw new Error(L('第一张表里没有“邮编”列', 'the first sheet has no “邮编” (ZIP) column')); if (ty < 0 && !sheets['信息来源']) throw new Error(L('没有“天气类型”列，也没有“信息来源”表，无法判断灾害类型', 'there is no “天气类型” (weather type) column and no “信息来源” (sources) sheet, so the hazard type is unknown'));
  const byState = {}, groups = {}; let bad = 0;
  for (const r of rows) {
    if (!r[iz]) continue; const z = r[iz].replace(/-\d{4}$/, '').padStart(5, '0'), st = stateOfZip(z);
    if (!/^\d{5}$/.test(z) || !st) { bad++; continue; } (byState[st] = byState[st] || new Set()).add(z);
    if (ty >= 0 && r[ty]) { const g = [st, r[ty], ti < 0 ? '' : r[ti], no < 0 ? '' : r[no]], k = g.join('\t'); (groups[k] = groups[k] || {st: g[0], event: g[1], issued: g[2], note: g[3], z: []}).z.push(z); }
  }
  if (!Object.keys(byState).length) throw new Error(L('没有读到有效的邮编', 'no valid ZIP codes were found'));
  return {bad, r: {date: m ? m.slice(1).join('-') : '', zips: Object.fromEntries(Object.entries(byState).map(([k, s]) => [k, [...s].join(' ')])),
    sources: (sheets['信息来源'] || []).slice(1).map(r => Array.from({length: 8}, (_, i) => r[i] || '')), rows: Object.values(groups).map(({z, ...g}) => ({...g, zips: z.join(' ')}))}};
}
$('impbox').hidden = location.protocol !== 'file:'; // 只在本机双击打开时显示导入，对外网址上隐藏
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; say(L('正在读取…', 'Reading…'));
  try {
    const {r, bad} = toReport(await readXlsx(await f.arrayBuffer()), f.name); setReport(r); $('reset').hidden = false; home();
    say(L(`已导入 ${f.name}。重新打开页面后需要再次导入。`, `Imported ${f.name}. Import it again after reopening the page. `) + (bad ? L(`${bad} 行邮编无法识别，已跳过。`, `Skipped ${bad} row(s) with unrecognized ZIP codes. `) : ''));
  } catch (err) { say(L('导入失败：', 'Import failed: ') + err.message); }
};
$('reset').onclick = () => { $('reset').hidden = true; setReport(null); say(); render(); };

// ---------- 自动更新 ----------
const EVERY = 10 * 60e3; let lastTry = 0;
async function refresh() {
  if (busy) return; busy = true; lastTry = Date.now(); drawStatus();
  try { live = await fetchNws((n, all) => { if (!live) $('cover').innerHTML = `<b>${L('正在对应邮编…', 'Matching ZIP codes…')} ${n}/${all}</b>`; }); failure = ''; }
  catch (e) { failure = e.name === 'TimeoutError' ? L('连接超时', 'timed out') : e.name === 'TypeError' ? L('网络连接失败', 'network error') : e.message; console.warn(e); }
  busy = false; rebuild(); render();
}
function tick() { // 每分钟检查：到点更新，并移除刚过期的预警
  let gone = 0; if (live) for (const it of live.items) if (it.cat !== 'dup' && it.cat !== 'test' && isPast(it.end, Date.now())) { it.cat = 'dup'; it.reason = R.expired; gone++; }
  if (gone) { rebuild(); render(); } else drawStatus();
  if (Date.now() - lastTry >= EVERY) refresh();
}
setInterval(tick, 60e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
$('refresh').onclick = refresh;
try { localStorage.removeItem('report'); } catch (_) {} // 旧版本保存过的导入数据，不再自动显示
const hash = new URLSearchParams(location.hash.slice(1)); // 例：index.html#layer=flood&state=NC
if (['zh', 'en'].includes(hash.get('lang'))) lang = hash.get('lang');
if (H[hash.get('layer')]) hazard = hash.get('layer');
place(1, 0, 0); if (STATES[hash.get('state')]) open(hash.get('state')); else home();
refresh();
