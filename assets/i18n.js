'use strict';
// 中英文切换。界面文字用 L('中文', 'English')，Excel 里的中文内容用 dataText()。
let lang = 'zh';
try { lang = localStorage.getItem('lang') || 'zh'; } catch (_) {}
const L = (zh, en) => lang === 'en' ? en : zh;
const HAN = /[\u3400-\u9fff]/;

// 来源表的常用说法。新说法加一行即可；没收录的会在英文版里显示中文原文并注明。
const PHRASES = [
  ['部分州仅点名州内一部分', 'For some states the source names only part of the state'],
  ['通报按全州（特区）列出，故取全州（特区）', 'The notice lists the whole state (or district), so all of its ZIP codes are included'],
  ['通报按全州列出，故取全州', 'The notice lists the whole state, so all of its ZIP codes are included'],
  ['来文未列、按 NWS 现有预警补充，取全州', 'Not in the original notice; added from a current NWS alert, with the whole state included'],
  ['海拔限制无法按邮编拆分', 'The elevation limit cannot be applied by ZIP code'],
  ['仅点名一个县，且水位正在回落', 'Only one county is named, and water levels are falling'],
  ['未查到12月28日之后仍有效的预警，待确认', 'No alert found that is still in effect after Dec 28; to be confirmed'],
  ['NWS 仅点名州东南部', 'NWS names only the southeast of the state'],
  ['NWS 仅点名州内部分县', 'NWS names only some counties in the state'],
  ['仅点名部分河流沿岸', 'Only some riverside areas are named'],
  ['原文称回落到洪水位以下需数周至数月', 'The alert says it will take weeks to months to fall below flood stage'],
  ['仅点名州最东部山区', 'Only the mountains in the far east of the state are named'],
  ['仅点名州西南部山区', 'Only the mountains in the southwest of the state are named'],
  ['仅点名州东南部', 'Only the southeast of the state is named'],
  ['仅点名州中北部', 'Only the north-central part of the state is named'],
  ['预警在通报当天傍晚到期，待确认是否保留', 'The alert expires on the evening of the notice date; whether to keep it is to be confirmed'],
  ['同一公告称后续升级为 Blizzard Warning', 'The same bulletin says it will be upgraded to a Blizzard Warning'],
  ['链接为 NWS 预警转载页', 'The link is a repost of the NWS alert'],
  ['链接为蒙大拿州交通厅转载的 NWS 预警', 'The link is the NWS alert as reposted by the Montana Department of Transportation'],
  ['另含 North Carolina，列入东南部', 'also North Carolina, listed under Southeast'],
  ['海拔1,500英尺以上', 'above 1,500 feet'],
  [' 等县高海拔地区', ' and other counties, high elevations'],
  [' 等, ', ' and others, '],
  ['引述 NWS', 'citing NWS'], ['汇总 NWS 预警', 'NWS alert roundup'], ['NWS 发布时间', 'NWS issue time'], ['报道时间', 'time reported'],
  ['直至另行通知', 'Until further notice'], ['标题截止', 'headline end time'], ['更新', 'updated'], [' 报道', ' report'], ['未注明', 'Not stated'],
  ['暴风雪', 'Blizzard'], ['暴雪', 'Heavy snow'], ['冰冻', 'Freeze'], ['洪水', 'Flood'], ['山火', 'Wildfire'], ['火灾', 'Fire'], ['飓风', 'Hurricane'], ['高温', 'Heat'], ['大风', 'High wind'], ['龙卷风', 'Tornado'], ['雷暴', 'Thunderstorm'],
  ['警告', ' Warning'], ['监视', ' Watch']
].sort((a, b) => b[0].length - a[0].length);
const MON = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PART = {晚: 'evening', 晚上: 'evening', 上午: 'morning', 下午: 'afternoon', 夜间: 'night', 凌晨: 'early morning', 傍晚: 'early evening', 中午: 'noon'};
const PARTS = '晚上|上午|下午|夜间|凌晨|傍晚|中午|晚';

// 有没译出的中文时返回原文，避免中英混杂
function dataText(s) {
  if (lang !== 'en' || !HAN.test(s)) return s;
  let t = s; for (const [zh, en] of PHRASES) t = t.split(zh).join(en);
  t = t.replace(new RegExp(`(\\d+)月(\\d+)日(${PARTS})?`, 'g'), (_, m, d, p) => `${MON[+m]} ${+d}${p ? ' ' + PART[p] : ''}`)
    .replace(new RegExp(`(\\d) ?(${PARTS})`, 'g'), (_, d, p) => `${d} ${PART[p]}`)
    .replace(/^\s*至\s*/, 'Until ').replace(/\s*至\s*/g, ' to ')
    .replace(/（/g, ' (').replace(/）/g, ')').replace(/[；;]\s*/g, '; ').replace(/。\s*/g, '. ').replace(/[，、]\s*/g, ', ').replace(/：\s*/g, ': ').replace(/ {2,}/g, ' ').trim();
  return HAN.test(t) ? s : t;
}
