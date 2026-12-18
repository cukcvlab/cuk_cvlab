// 일정 화면들이 함께 쓰는 상수와 도우미
export const KINDS = ['세미나', '학회', '마감', '회의', '회식', '기타'];
export const KIND_COLOR = {세미나: '#2563eb', 학회: '#7c3aed', 마감: '#e5484d', 회의: '#16a34a', 회식: '#f59e0b', 기타: '#94a3b8'};
export const PALETTE = [['#94a3b8', '회색'], ['#ec4899', '핑크'], ['#f97316', '주황'], ['#84cc16', '라임'], ['#14b8a6', '청록'], ['#0ea5e9', '하늘'], ['#6366f1', '남색'], ['#a16207', '갈색']];
export const evColor = e => (e.kind === '기타' && e.color ? e.color : KIND_COLOR[e.kind]);
export const REMIND = [['day_before', '하루 전'], ['same_day', '당일']];
export const leadText = m => (m % 60 === 0 ? `${m / 60}시간` : `${m}분`);
export const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const UNIT_NAME = {day: '일', week: '주', month: '개월', year: '년'};

export const pad = n => String(n).padStart(2, '0');
export const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const dayLabel = s => {
  const d = new Date(s + 'T00:00:00');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
};
export const range = e => (e.from === e.to ? dayLabel(e.from) : `${dayLabel(e.from)} ~ ${dayLabel(e.to)}`);
export const timeText = e => (e.time ? (e.time_end ? `${e.time}~${e.time_end}` : e.time) : '');
export const plus1h = t => { const [h, m] = t.split(':').map(Number); return h >= 23 ? '23:59' : `${pad(h + 1)}:${pad(m)}`; };
export const remindText = e => [...REMIND.filter(([k]) => e.remind.includes(k)).map(([, t]) => t), ...(e.remind_min ? [`${leadText(e.remind_min)} 전`] : [])].join(' · ');

const everyText = (u, n) => (n === 1 ? {day: '매일', week: '매주', month: '매월', year: '매년'}[u] : `${n}${UNIT_NAME[u]}마다`);

// 폼에서 고른 반복을 한 줄로
export function repSummary(f) {
  const n = Number(f.rEvery) || 1;
  let t = everyText(f.rUnit, n);
  if (f.rUnit === 'week') {
    const ds = f.rDays.length ? [...f.rDays].sort() : [new Date(f.from + 'T00:00:00').getDay()];
    t += ' ' + ds.map(d => WD[d]).join('·') + '요일';
  }
  if (f.rEnd === 'forever') return t + ' 계속 반복';
  return t + (f.rEnd === 'until' ? (f.rUntil ? `, ${dayLabel(f.rUntil)}까지` : ', 끝나는 날을 골라 주세요') : `, 총 ${Number(f.rCount) || 2}번`);
}

// 상세 화면용: "매주 목요일 (12월 16일까지)"
export function ruleText(e) {
  if (!e.repeat) return '';
  const r = e.rule;
  if (!r) return '반복 일정';
  let t = everyText(r.unit, r.every || 1);
  if (r.unit === 'week') t += ' ' + (r.weekdays || []).map(d => WD[d]).join('·') + '요일';
  if (r.until) { const d = new Date(r.until + 'T00:00:00'); t += ` (${d.getMonth() + 1}월 ${d.getDate()}일까지)`; }
  else if (!r.forever && r.count) t += ` (총 ${r.count}번)`;
  return t;
}

// 등록·수정 폼의 처음 값
export const blankForm = day => ({
  id: null, title: '', kind: '세미나', color: null, from: day, to: day, useTime: false, time: '14:00', timeEnd: '15:00', place: '', memo: '',
  remind: ['day_before'], custom: false, num: 1, unit: '시간', all: true, who: [],
  rep: false, rDirty: false, rUnit: 'week', rEvery: 1, rDays: [], rEnd: 'forever', rUntil: '', rCount: 10, series: false
});

function ruleInit(e) {
  const r = e.rule;
  if (!e.repeat) return {rep: false, rDirty: false, rUnit: 'week', rEvery: 1, rDays: [], rEnd: 'forever', rUntil: '', rCount: 10};
  if (!r) return {rep: true, rDirty: false, rUnit: 'week', rEvery: 1, rDays: [], rEnd: 'count', rUntil: '', rCount: Math.min(100, Math.max(2, e.n || 2))};
  return {rep: true, rDirty: false, rUnit: r.unit, rEvery: r.every || 1, rDays: r.unit === 'week' ? (r.weekdays || []) : [], rEnd: r.forever ? 'forever' : r.until ? 'until' : 'count', rUntil: r.until || '', rCount: r.count || 10};
}

export const formFrom = e => ({
  id: e.id, title: e.title, kind: e.kind, color: e.color || null, from: e.from, to: e.to,
  useTime: !!e.time, time: e.time || '14:00', timeEnd: e.time_end || plus1h(e.time || '14:00'),
  place: e.place, memo: e.memo, remind: e.remind, series: !!e.repeat,
  custom: !!e.remind_min, num: e.remind_min ? (e.remind_min % 60 === 0 ? e.remind_min / 60 : e.remind_min) : 1,
  unit: e.remind_min && e.remind_min % 60 === 0 ? '시간' : e.remind_min ? '분' : '시간',
  all: e.all, who: (e.who || []).map(w => w.seq), ...ruleInit(e)
});

// 복사: 같은 내용으로 새 일정 폼을 엽니다. (반복은 복사하지 않아요)
export const copyForm = e => ({...formFrom(e), id: null, series: false, ...ruleInit({repeat: false})});
