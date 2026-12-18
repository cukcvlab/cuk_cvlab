import {useCallback, useEffect, useState} from 'react';
import Empty from './Empty';
import MonthNav from './MonthNav';
import {call} from '../api';
import {useBack} from '../back';
import {useWait} from '../Wait';

export const KINDS = ['세미나', '학회', '마감', '회의', '회식', '기타'];
export const KIND_COLOR = {세미나: '#2563eb', 학회: '#7c3aed', 마감: '#e5484d', 회의: '#16a34a', 회식: '#f59e0b', 기타: '#94a3b8'};
export const PALETTE = [['#94a3b8', '회색'], ['#ec4899', '핑크'], ['#f97316', '주황'], ['#84cc16', '라임'], ['#14b8a6', '청록'], ['#0ea5e9', '하늘'], ['#6366f1', '남색'], ['#a16207', '갈색']];
export const evColor = e => (e.kind === '기타' && e.color ? e.color : KIND_COLOR[e.kind]);
export const REMIND = [['day_before', '하루 전'], ['same_day', '당일']];
export const leadText = m => (m % 60 === 0 ? `${m / 60}시간` : `${m}분`);
const WD = ['일', '월', '화', '수', '목', '금', '토'];

const pad = n => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const shift = (m, d) => {
  const [y, mo] = m.split('-').map(Number);
  const t = new Date(y, mo - 1 + d, 1);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
};
export const dayLabel = s => {
  const d = new Date(s + 'T00:00:00');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
};
const range = e => (e.from === e.to ? dayLabel(e.from) : `${dayLabel(e.from)} ~ ${dayLabel(e.to)}`);
export const timeText = e => (e.time ? (e.time_end ? `${e.time}~${e.time_end}` : e.time) : '');
const plus1h = t => { const [h, m] = t.split(':').map(Number); return h >= 23 ? '23:59' : `${pad(h + 1)}:${pad(m)}`; };
const remindText = e => [...REMIND.filter(([k]) => e.remind.includes(k)).map(([, t]) => t), ...(e.remind_min ? [`${leadText(e.remind_min)} 전`] : [])].join(' · ');

function Chip({on, color, children, ...p}) {
  return (
    <button type="button" className={'chip' + (on ? ' on' : '')} style={on && color ? {background: color, color: '#fff', borderColor: color} : null} aria-pressed={on} {...p}>{children}</button>
  );
}

function Switch({on, onChange, id, children}) {
  return (
    <div className="togrow"><span>{children}</span><button type="button" id={id} role="switch" aria-checked={on} className={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)} /></div>
  );
}

function Seg({value, opts, onChange, id}) {
  return <div className="seg" id={id}>{opts.map(([k, t]) => <button key={k} type="button" className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>{t}</button>)}</div>;
}

function Stepper({label, value, min, max, onChange, unit, id}) {
  const v = Number(value) || min;
  return (
    <div className="step" id={id}>
      <span>{label}</span>
      <div><button type="button" aria-label="줄이기" disabled={v <= min} onClick={() => onChange(v - 1)}>−</button><b>{v}{unit}</b><button type="button" aria-label="늘리기" disabled={v >= max} onClick={() => onChange(v + 1)}>+</button></div>
    </div>
  );
}

const UNITS = [['day', '일'], ['week', '주'], ['month', '개월'], ['year', '년']];
const everyText = (u, n) => (n === 1 ? {day: '매일', week: '매주', month: '매월', year: '매년'}[u] : `${n}${{day: '일', week: '주', month: '개월', year: '년'}[u]}마다`);
function repSummary(f) {
  const n = Number(f.rEvery) || 1;
  let t = everyText(f.rUnit, n);
  if (f.rUnit === 'week') {
    const ds = f.rDays.length ? [...f.rDays].sort() : [new Date(f.from + 'T00:00:00').getDay()];
    t += ' ' + ds.map(d => WD[d]).join('·') + '요일';
  }
  if (f.rEnd === 'forever') return t + ' 계속 반복';
  return t + (f.rEnd === 'until' ? (f.rUntil ? `, ${dayLabel(f.rUntil)}까지` : ', 끝나는 날을 골라 주세요') : `, 총 ${Number(f.rCount) || 2}번`);
}

function EventForm({init, onClose, onSaved}) {
  const wait = useWait();
  const [f, setF] = useState(init);
  const [people, setPeople] = useState([]);
  useEffect(() => { call('event_members', {}).then(setPeople).catch(() => {}); }, []);
  const pick = seq => setF(x => ({...x, all: false, who: x.who.includes(seq) ? x.who.filter(w => w !== seq) : [...x.who, seq]}));
  const set = k => e => setF(x => ({...x, [k]: e.target.value}));
  const setR = patch => setF(x => ({...x, ...patch, rDirty: true}));
  const fromDate = new Date((f.from || '2026-01-01') + 'T00:00:00');
  const [more, setMore] = useState(!!(init.place || init.memo || !init.all || init.custom || (init.id && (init.remind.length !== 1 || init.remind[0] !== 'day_before'))));
  const onPreset = v => setF(x => ({...x, rPreset: v, rep: v !== 'none', rDirty: true, ...(v === 'custom' || v === 'none' ? {} : {rUnit: v, rEvery: 1, rDays: [], rEnd: 'forever'})}));
  const toggleRemind = k => setF(x => ({...x, remind: x.remind.includes(k) ? x.remind.filter(r => r !== k) : [...x.remind, k]}));

  const [ask, setAsk] = useState(null);  // 반복 일정의 적용 범위를 묻는 창: 'save' | 'delete'

  const send = async scope => {
    setAsk(null);
    const lead = f.useTime && f.custom ? Math.round(Number(f.num) * (f.unit === '시간' ? 60 : 1)) : null;
    const body = {id: f.id || null, title: f.title, kind: f.kind, from: f.from, to: f.to || f.from, time: f.useTime ? f.time : '', time_end: f.useTime && f.useEnd ? f.timeEnd : null, place: f.place, memo: f.memo,
      remind: f.remind, remind_min: lead, color: f.kind === '기타' ? f.color : null, all: f.all || f.who.length === 0 || f.who.length === people.length, attendees: f.all ? [] : f.who, scope};
    if (f.rep && (!f.id || f.rDirty)) {
      body.repeat = {unit: f.rUnit, every: Number(f.rEvery) || 1, ...(f.rUnit === 'week' ? {weekdays: f.rDays.length ? f.rDays : [new Date(f.from + 'T00:00:00').getDay()]} : {}),
        ...(f.rEnd === 'forever' ? {forever: true} : f.rEnd === 'until' ? {until: f.rUntil} : {count: Number(f.rCount)})};
    }
    const done = wait('저장 중…');
    try { await call('event_save', body); onSaved(f.from); } catch (er) { alert(er.message); } finally { done(); }
  };
  const save = e => {
    e.preventDefault();
    const lead = f.useTime && f.custom ? Math.round(Number(f.num) * (f.unit === '시간' ? 60 : 1)) : null;
    if (f.useTime && f.custom && !(lead >= 1 && lead <= 1440)) { alert('알림 시간은 1분~24시간 사이로 입력해 주세요.'); return; }
    if (f.useTime && f.useEnd && f.from === (f.to || f.from) && f.timeEnd <= f.time) { alert('종료 시간은 시작 시간보다 늦어야 해요.'); return; }
    if (f.rep && (!f.id || f.rDirty) && f.rEnd === 'until' && !f.rUntil) { alert('반복이 끝나는 날을 골라 주세요.'); return; }
    if (f.id && f.series) setAsk('save'); else send('one');
  };
  const del = () => {
    if (f.id && f.series) { setAsk('delete'); return; }
    if (confirm('이 일정을 삭제할까요?')) remove('one');
  };
  const remove = async scope => {
    setAsk(null);
    const done = wait('삭제 중…');
    try { await call('event_delete', {id: f.id, scope}); onSaved(f.from); } catch (er) { alert(er.message); } finally { done(); }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <form className="bsheet formsheet" id="eventForm" onSubmit={save}>
        <div className="grab" />
        <h3 style={{margin: '0 0 8px'}}>{f.id ? '일정 수정' : '일정 추가'}</h3>
        <input id="evTitle" placeholder="제목 (예: 랩 세미나)" maxLength={60} required value={f.title} onChange={set('title')} />
        <div className="chips">{KINDS.map(k => <Chip key={k} on={f.kind === k} color={f.kind === '기타' && k === '기타' ? (f.color || KIND_COLOR[k]) : KIND_COLOR[k]} onClick={() => setF(x => ({...x, kind: k}))}>{k}</Chip>)}</div>
        {f.kind === '기타' && (
          <>
            <span className="lab">색상</span>
            <div className="swatches" id="evColors" role="radiogroup" aria-label="색상">
              {PALETTE.map(([c, n]) => (
                <button key={c} type="button" role="radio" aria-checked={(f.color || PALETTE[0][0]) === c} aria-label={n} className={(f.color || PALETTE[0][0]) === c ? 'on' : ''} style={{'--s': c}} onClick={() => setF(x => ({...x, color: c}))} />
              ))}
            </div>
          </>
        )}
        <div className="row">
          <label className="grow"><span className="lab">시작일</span><input type="date" required value={f.from} onChange={e => setF(x => ({...x, from: e.target.value, to: x.to < e.target.value ? e.target.value : x.to}))} /></label>
          <label className="grow"><span className="lab">종료일</span><input type="date" required min={f.from} value={f.to} onChange={set('to')} /></label>
        </div>
        <Switch id="evUseTime" on={f.useTime} onChange={v => setF(x => ({...x, useTime: v, useEnd: v ? x.useEnd : false}))}>시간 지정</Switch>
        {f.useTime && (
          <div className="row timerow">
            <label className="grow"><span className="lab">시작 시간</span>
              <input type="time" required value={f.time} onChange={e => { const v = e.target.value; setF(x => ({...x, time: v, timeEnd: x.useEnd && v && x.timeEnd <= v && x.from === (x.to || x.from) ? plus1h(v) : x.timeEnd})); }} /></label>
            {f.useEnd
              ? <label className="grow"><span className="lab">종료 시간</span><span className="endwrap"><input id="evTimeEnd" type="time" required value={f.timeEnd} onChange={set('timeEnd')} /><button type="button" className="x" aria-label="종료 시간 지우기" onClick={() => setF(x => ({...x, useEnd: false}))}>✕</button></span></label>
              : <div className="grow"><span className="lab">&nbsp;</span><button type="button" id="evAddEnd" className="addend" onClick={() => setF(x => ({...x, useEnd: true, timeEnd: plus1h(x.time)}))}>＋ 종료 시간</button></div>}
          </div>
        )}
        <label className="field"><span className="lab">반복</span>
          <select id="evRepSel" value={f.rPreset} onChange={e => onPreset(e.target.value)}>
            {!f.series && <option value="none">반복 안 함</option>}
            <option value="day">매일</option>
            <option value="week">매주 {WD[fromDate.getDay()]}요일</option>
            <option value="month">매월 {fromDate.getDate()}일</option>
            <option value="year">매년 {fromDate.getMonth() + 1}월 {fromDate.getDate()}일</option>
            <option value="custom">맞춤…</option>
          </select>
        </label>
        {f.rPreset === 'custom' && (
          <div className="repbox">
            <div className="repsum">🔁 {repSummary(f)}</div>
            <Seg id="evRUnit" value={f.rUnit} opts={UNITS} onChange={v => setR({rUnit: v})} />
            <Stepper id="evEvery" label="반복 간격" value={f.rEvery} min={1} max={99} unit={{day: '일', week: '주', month: '개월', year: '년'}[f.rUnit] + '마다'} onChange={v => setR({rEvery: v})} />
            {f.rUnit === 'week' && (
              <>
                <span className="lab">요일</span>
                <div className="chips days">
                  {WD.map((w, i) => <Chip key={w} on={f.rDays.includes(i)} color="#2563eb" onClick={() => setR({rDays: f.rDays.includes(i) ? f.rDays.filter(d => d !== i) : [...f.rDays, i]})}>{w}</Chip>)}
                </div>
                {f.rDays.length === 0 && <p className="small" style={{margin: '0 2px'}}>고르지 않으면 시작일의 요일로 반복해요.</p>}
              </>
            )}
            <span className="lab">끝나는 시점</span>
            <Seg id="evREnd" value={f.rEnd} opts={[['forever', '계속'], ['count', '횟수'], ['until', '날짜까지']]} onChange={v => setR({rEnd: v})} />
            {f.rEnd === 'until' && <input id="evUntil" type="date" required min={f.from} value={f.rUntil} onChange={e => setR({rUntil: e.target.value})} />}
            {f.rEnd === 'count' && <Stepper id="evCount" label={f.id ? '이 일정부터 반복 횟수' : '반복 횟수'} value={f.rCount} min={2} max={100} unit="번" onChange={v => setR({rCount: v})} />}
            <p className="small" style={{margin: '2px 2px 0'}}>{f.rEnd === 'forever' ? '끝나는 날 없이 계속 이어져요. 달력은 필요할 때 자동으로 채워져요.' : '처음 일정을 포함해 최대 100번까지 한 번에 등록돼요.'}</p>
          </div>
        )}
        <button type="button" id="evMore" className="morebtn" aria-expanded={more} onClick={() => setMore(v => !v)}>{more ? '접기' : '장소 · 메모 · 참여자 · 알림'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{transform: more ? 'rotate(180deg)' : 'none'}}><path d="m6 9 6 6 6-6" /></svg></button>
        {more && (
          <div className="morebox">
          <input placeholder="장소 (선택)" maxLength={60} value={f.place} onChange={set('place')} />
          <textarea placeholder="메모 (선택)" rows={3} maxLength={300} value={f.memo} onChange={set('memo')} />
          <span className="lab">참여자</span>
          <div className="chips">
            <Chip on={f.all} color="#2563eb" onClick={() => setF(x => ({...x, all: true, who: []}))}>전체</Chip>
            {people.map(p => <Chip key={p.seq} on={!f.all && f.who.includes(p.seq)} color="#2563eb" onClick={() => pick(p.seq)}>{p.name}{p.me ? ' (나)' : ''}</Chip>)}
          </div>
          <span className="lab">알림 (모든 구성원에게 알려요)</span>
          <div className="chips">
            {REMIND.map(([k, t]) => <Chip key={k} on={f.remind.includes(k)} color="#2563eb" onClick={() => toggleRemind(k)}>{t}</Chip>)}
            <Chip on={f.custom && f.useTime} color="#2563eb" disabled={!f.useTime} id="evCustom" onClick={() => setF(x => ({...x, custom: !x.custom}))}>직접 입력</Chip>
          </div>
          {f.custom && f.useTime && (
            <div className="row">
              <input id="evLead" type="number" inputMode="numeric" min="1" max="1440" required value={f.num} onChange={set('num')} />
              <select id="evUnit" value={f.unit} onChange={set('unit')} style={{maxWidth: 110}}><option>분</option><option>시간</option></select>
              <span style={{whiteSpace: 'nowrap', fontWeight: 600}}>전에 알림</span>
            </div>
          )}
          {!f.useTime && <p className="small" style={{margin: '4px 2px'}}>직접 입력은 시간을 지정하면 쓸 수 있어요. (예: 30분 전, 2시간 전)</p>}
          </div>
        )}
        <button type="submit" className="primary" id="evSave">저장</button>
        {f.id && <button type="button" className="danger-btn" onClick={del}>삭제</button>}
      </form>
      {ask && <ScopeDialog mode={ask} noOne={ask === 'save' && f.rDirty} onClose={() => setAsk(null)} onPick={scope => (ask === 'save' ? send(scope) : remove(scope))} />}
    </>
  );
}

// 반복 일정: 이 일정만 / 이 일정과 이후 / 모든 일정 중에서 적용 범위를 고릅니다. (구글 캘린더와 같은 방식)
function ScopeDialog({mode, noOne, onClose, onPick}) {
  const [v, setV] = useState(noOne ? 'following' : 'one');
  useBack(true, onClose);
  const word = mode === 'delete' ? '삭제' : '수정';
  const opts = [['one', '이 일정만'], ['following', '이 일정과 이후 일정'], ['all', '모든 일정']].filter(([k]) => !(noOne && k === 'one'));
  return (
    <>
      <div className="scrim top" onClick={onClose} />
      <div className="bsheet top" role="dialog" aria-label={`반복 일정 ${word}`}>
        <div className="grab" />
        <h3 style={{margin: '0 0 6px'}}>반복 일정 {word}</h3>
        <div className="rows">
          {opts.map(([k, t]) => (
            <label key={k} className="row2 radio"><input type="radio" name="scope" checked={v === k} onChange={() => setV(k)} /><span>{t}</span></label>
          ))}
        </div>
        <div className="row" style={{marginTop: 10}}>
          <button type="button" onClick={onClose}>취소</button>
          <button type="button" id="scopeOk" className={mode === 'delete' ? 'danger-btn' : 'primary'} style={{margin: '6px 0'}} onClick={() => onPick(v)}>{word}</button>
        </div>
      </div>
    </>
  );
}

// 수정 화면에서 반복 규칙을 채워 넣기
function ruleInit(e) {
  const base = {rep: !!e.repeat, rDirty: false};
  const r = e.rule;
  if (!e.repeat) return {...base, rPreset: 'none', rUnit: 'week', rEvery: 1, rDays: [], rEnd: 'forever', rUntil: '', rCount: 10};
  if (!r) return {...base, rPreset: 'custom', rUnit: 'week', rEvery: 1, rDays: [], rEnd: 'count', rUntil: '', rCount: Math.min(100, Math.max(2, e.n || 2))};
  const dow = new Date(e.from + 'T00:00:00').getDay();
  const simple = r.forever && (r.every || 1) === 1 && (r.unit !== 'week' || !r.weekdays || r.weekdays.length === 0 || (r.weekdays.length === 1 && r.weekdays[0] === dow));
  return {...base, rPreset: simple ? r.unit : 'custom', rUnit: r.unit, rEvery: r.every || 1, rDays: r.unit === 'week' ? (r.weekdays || []) : [], rEnd: r.forever ? 'forever' : r.until ? 'until' : 'count', rUntil: r.until || '', rCount: r.count || 10};
}

function EventCard({e, onEdit}) {
  return (
    <div className="evcard" style={{'--c': evColor(e)}}>
      <div className="evbar" />
      <div className="evbody">
        <div className="evtop"><span className="evkind">{e.kind}</span>{e.repeat && <span className="evrep" title="반복 일정">🔁</span>}<span className="evtime">{timeText(e) || '종일'}</span></div>
        <b className="evtitle">{e.title}</b>
        {e.from !== e.to && <div className="small">{range(e)}</div>}
        {e.place && <div className="small">📍 {e.place}</div>}
        {e.memo && <div className="small evmemo">{e.memo}</div>}
        <div className="small">👥 {e.all ? '전체 참여' : e.who.map(w => w.name).join(', ')}{!e.all && e.mine && <span className="minetag">내 일정</span>}</div>
        <div className="small">{e.by} 님이 등록{(e.remind.length > 0 || e.remind_min) && ` · 알림 ${remindText(e)}`}</div>
      </div>
      {e.can && <button type="button" className="sm evedit" onClick={() => onEdit(e)}>수정</button>}
    </div>
  );
}

const LANES = 3;

function EventSheet({e, onClose, onEdit}) {
  useBack(true, onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="bsheet evsheet" role="dialog" aria-label="일정 상세" style={{'--c': evColor(e)}}>
        <div className="grab" />
        <div className="evtop"><span className="evkind">{e.kind}</span>{e.repeat && <span className="evrep">🔁 반복</span>}</div>
        <h3 style={{margin: '6px 0 10px'}}>{e.title}</h3>
        <div className="evinfo">
          <div><span>📅</span>{range(e)}{e.time ? ` · ${timeText(e)}` : ' · 종일'}</div>
          {e.place && <div><span>📍</span>{e.place}</div>}
          {e.memo && <div><span>📝</span>{e.memo}</div>}
          <div><span>👥</span>{e.all ? '전체 참여' : e.who.map(w => w.name).join(', ')}</div>
          {(e.remind.length > 0 || e.remind_min) && <div><span>🔔</span>{remindText(e)}</div>}
          <div className="small">{e.by} 님이 등록</div>
        </div>
        <div className="row" style={{marginTop: 10}}>
          <button type="button" onClick={onClose}>닫기</button>
          {e.can && <button type="button" id="evSheetEdit" className="primary" style={{margin: '6px 0'}} onClick={() => onEdit(e)}>수정</button>}
        </div>
      </div>
    </>
  );
}

export default function Schedule({today, go}) {
  const wait = useWait();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [s, setS] = useState(null);
  const [sel, setSel] = useState(today);
  const [form, setForm] = useState(null);
  const [mineOnly, setMineOnly] = useState(false);
  const [view, setView] = useState(null);
  useBack(!!form, () => setForm(null));

  const load = useCallback(m => {
    const done = wait('불러오는 중…');
    return call('event_month', {month: m}).then(setS).catch(e => alert(e.message)).finally(done);
  }, [wait]);
  useEffect(() => { load(month); }, [month, load]);
  useEffect(() => {  // 알림에서 눌러 들어오면 그 날짜로 이동
    if (go?.day) { setMonth(go.day.slice(0, 7)); setSel(go.day); }
  }, [go]);

  const blank = day => ({id: null, title: '', kind: '세미나', color: null, from: day, to: day, useTime: false, time: '14:00', place: '', memo: '', remind: ['day_before'], rep: false, rPreset: 'none', rDirty: false, useEnd: false, timeEnd: '15:00', rUnit: 'week', rEvery: 1, rDays: [], rEnd: 'forever', rUntil: '', rCount: 10, series: false, custom: false, num: 1, unit: '시간', all: true, who: []});
  const edit = e => setForm({id: e.id, title: e.title, kind: e.kind, color: e.color || null, from: e.from, to: e.to, useTime: !!e.time, time: e.time || '14:00', useEnd: !!e.time_end, timeEnd: e.time_end || plus1h(e.time || '14:00'), ...ruleInit(e), place: e.place, memo: e.memo, remind: e.remind, series: !!e.repeat, custom: !!e.remind_min, num: e.remind_min ? (e.remind_min % 60 === 0 ? e.remind_min / 60 : e.remind_min) : 1, unit: e.remind_min && e.remind_min % 60 === 0 ? '시간' : e.remind_min ? '분' : '시간', all: e.all, who: (e.who || []).map(w => w.seq)});
  const saved = day => { setForm(null); setSel(day); const m = day.slice(0, 7); if (m === month) load(month); else setMonth(m); };

  const [y, mo] = month.split('-').map(Number);
  const first = new Date(y, mo - 1, 1).getDay();
  const dim = new Date(y, mo, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({length: dim}, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({length: cells.length / 7}, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const events = (s && s.month === month ? s.events : []).filter(e => !mineOnly || e.mine);
  const holi = new Map((s?.holidays || []).map(h => [h.day, h.name]));
  const on = d => events.filter(e => e.from <= d && d <= e.to);
  const selEvents = on(sel);

  return (
    <div id="schedule">
      <MonthNav label={`${y}년 ${mo}월`} onPrev={() => setMonth(shift(month, -1))} onNext={() => setMonth(shift(month, 1))} />

      <div className="chips" style={{margin: '0 0 8px'}}><Chip on={mineOnly} color="#2563eb" onClick={() => setMineOnly(v => !v)}>내 일정만 보기</Chip></div>
      <div className="box calbox">
        <div className="calgrid head">{WD.map((w, i) => <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}</div>
        {weeks.map((wk, wi) => {
          const keys = wk.map(d => d ? ymd(y, mo, d) : null);
          const real = keys.map((k, c) => k ? c : -1).filter(c => c >= 0);
          const c0 = real[0], c1 = real[real.length - 1];
          const segs = events.filter(e => e.from !== e.to && e.from <= keys[c1] && e.to >= keys[c0])
            .sort((p, q) => (p.from < q.from ? -1 : p.from > q.from ? 1 : (q.to > p.to ? 1 : q.to < p.to ? -1 : p.id - q.id)))
            .map(e => {
              const a = real.find(c => keys[c] >= e.from), z = [...real].reverse().find(c => keys[c] <= e.to);
              return {e, a, z, cl: e.from < keys[a], cr: e.to > keys[z]};
            });
          const lanes = [], hidden = Array(7).fill(0), placed = [];
          segs.forEach(sg => {
            let l = lanes.findIndex(r => r.every(([a, z]) => sg.z < a || sg.a > z));
            if (l < 0 && lanes.length < LANES) { lanes.push([]); l = lanes.length - 1; }
            if (l < 0) { for (let c = sg.a; c <= sg.z; c++) hidden[c]++; return; }
            lanes[l].push([sg.a, sg.z]); placed.push({...sg, l});
          });
          return (
            <div key={wi} className="week" style={{gridTemplateRows: `34px repeat(${lanes.length}, 16px) 14px`}}>
              {wk.map((d, c) => {
                if (!d) return null;
                const key = keys[c], wd = c, evs = on(key), kinds = [...new Set(evs.filter(e => e.from === e.to).map(evColor))].slice(0, 3);
                return (
                  <button key={key} type="button" style={{gridColumn: c + 1, gridRow: '1 / -1'}}
                    className={'cal' + (key === sel ? ' sel' : '') + (key === today ? ' today' : '') + (wd === 0 || holi.has(key) ? ' sun' : wd === 6 ? ' sat' : '')}
                    onClick={() => setSel(key)} aria-label={`${mo}월 ${d}일${evs.length ? ` 일정 ${evs.length}개` : ''}`}>
                    <em>{d}</em>
                    <i>{kinds.map(k => <u key={k} style={{background: k}} />)}{hidden[c] > 0 && <b>+{hidden[c]}</b>}</i>
                  </button>
                );
              })}
              {placed.map(sg => (
                <button type="button" key={sg.e.id} className={'bar' + (sg.cl ? ' cl' : '') + (sg.cr ? ' cr' : '')} onClick={() => { setSel(sg.e.from >= keys[c0] && sg.e.from <= keys[c1] ? sg.e.from : keys[sg.a]); setView(sg.e); }}
                  style={{gridColumn: `${sg.a + 1} / ${sg.z + 2}`, gridRow: sg.l + 2, '--c': evColor(sg.e)}}>{sg.e.title}</button>
              ))}
            </div>
          );
        })}
        <div className="legend">{KINDS.map(k => <span key={k}><i style={{background: KIND_COLOR[k]}} />{k}</span>)}</div>
      </div>

      <div className="daytitle">
        <b>{dayLabel(sel)}</b>{holi.has(sel) && <span className="small"> · {holi.get(sel)}</span>}
      </div>
      {selEvents.length === 0
        ? <Empty>이 날은 일정이 없어요.</Empty>
        : selEvents.map(e => <EventCard key={e.id} e={e} onEdit={edit} />)}

      {s && s.upcoming.length > 0 && (
        <>
          <div className="daytitle"><b>다가오는 일정</b></div>
          {s.upcoming.map(e => (
            <button key={e.id} type="button" className="upc" style={{'--c': evColor(e)}} onClick={() => { setMonth(e.from.slice(0, 7)); setSel(e.from); window.scrollTo(0, 0); }}>
              <i /><span className="small">{dayLabel(e.from)}{e.time ? ' ' + e.time : ''}</span><b>{e.title}</b>
            </button>
          ))}
        </>
      )}

      <button type="button" className="fab" id="evAdd" aria-label="일정 추가" onClick={() => setForm(blank(sel))}>＋</button>
      {view && <EventSheet e={view} onClose={() => setView(null)} onEdit={e => { setView(null); edit(e); }} />}
      {form && <EventForm init={form} onClose={() => setForm(null)} onSaved={saved} />}
    </div>
  );
}
