import {useCallback, useEffect, useState} from 'react';
import {call} from '../api';
import {useBack} from '../back';
import {useWait} from '../Wait';

export const KINDS = ['세미나', '학회', '마감', '회의', '회식', '기타'];
export const KIND_COLOR = {세미나: '#2563eb', 학회: '#7c3aed', 마감: '#e5484d', 회의: '#16a34a', 회식: '#f59e0b', 기타: '#94a3b8'};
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
const remindText = e => [...REMIND.filter(([k]) => e.remind.includes(k)).map(([, t]) => t), ...(e.remind_min ? [`${leadText(e.remind_min)} 전`] : [])].join(' · ');

function Chip({on, color, children, ...p}) {
  return (
    <button type="button" className={'chip' + (on ? ' on' : '')} style={on && color ? {background: color, color: '#fff', borderColor: color} : null} aria-pressed={on} {...p}>{children}</button>
  );
}

function EventForm({init, onClose, onSaved}) {
  const wait = useWait();
  const [f, setF] = useState(init);
  const [people, setPeople] = useState([]);
  useEffect(() => { call('event_members', {}).then(setPeople).catch(() => {}); }, []);
  const pick = seq => setF(x => ({...x, all: false, who: x.who.includes(seq) ? x.who.filter(w => w !== seq) : [...x.who, seq]}));
  const set = k => e => setF(x => ({...x, [k]: e.target.value}));
  const toggleRemind = k => setF(x => ({...x, remind: x.remind.includes(k) ? x.remind.filter(r => r !== k) : [...x.remind, k]}));

  const save = async e => {
    e.preventDefault();
    const lead = f.useTime && f.custom ? Math.round(Number(f.num) * (f.unit === '시간' ? 60 : 1)) : null;
    if (f.useTime && f.custom && !(lead >= 1 && lead <= 1440)) { alert('알림 시간은 1분~24시간 사이로 입력해 주세요.'); return; }
    const done = wait('저장 중…');
    try {
      await call('event_save', {id: f.id || null, title: f.title, kind: f.kind, from: f.from, to: f.to || f.from, time: f.useTime ? f.time : '', place: f.place, memo: f.memo,
        remind: f.remind, remind_min: lead, all: f.all || f.who.length === 0 || f.who.length === people.length, attendees: f.all ? [] : f.who});
      onSaved(f.from);
    } catch (er) { alert(er.message); } finally { done(); }
  };
  const del = async () => {
    if (!confirm('이 일정을 삭제할까요?')) return;
    const done = wait('삭제 중…');
    try { await call('event_delete', {id: f.id}); onSaved(f.from); } catch (er) { alert(er.message); } finally { done(); }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <form className="bsheet formsheet" id="eventForm" onSubmit={save}>
        <div className="grab" />
        <h3 style={{margin: '0 0 8px'}}>{f.id ? '일정 수정' : '일정 추가'}</h3>
        <input id="evTitle" placeholder="제목 (예: 랩 세미나)" maxLength={60} required value={f.title} onChange={set('title')} />
        <div className="chips">{KINDS.map(k => <Chip key={k} on={f.kind === k} color={KIND_COLOR[k]} onClick={() => setF(x => ({...x, kind: k}))}>{k}</Chip>)}</div>
        <div className="row">
          <label className="grow"><span className="small">시작일</span><input type="date" required value={f.from} onChange={e => setF(x => ({...x, from: e.target.value, to: x.to < e.target.value ? e.target.value : x.to}))} /></label>
          <label className="grow"><span className="small">종료일</span><input type="date" required min={f.from} value={f.to} onChange={set('to')} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={f.useTime} onChange={e => setF(x => ({...x, useTime: e.target.checked}))} />시간 지정</label>
        {f.useTime && <input type="time" required value={f.time} onChange={set('time')} />}
        <input placeholder="장소 (선택)" maxLength={60} value={f.place} onChange={set('place')} />
        <textarea placeholder="메모 (선택)" rows={3} maxLength={300} value={f.memo} onChange={set('memo')} />
        <div className="small" style={{margin: '6px 2px 2px'}}>참여자</div>
        <div className="chips">
          <Chip on={f.all} color="#2563eb" onClick={() => setF(x => ({...x, all: true, who: []}))}>전체</Chip>
          {people.map(p => <Chip key={p.seq} on={!f.all && f.who.includes(p.seq)} color="#2563eb" onClick={() => pick(p.seq)}>{p.name}{p.me ? ' (나)' : ''}</Chip>)}
        </div>
        <div className="small" style={{margin: '6px 2px 2px'}}>알림 (모든 구성원에게 알려요)</div>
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
        <button type="submit" className="primary" id="evSave">저장</button>
        {f.id && <button type="button" className="danger-btn" onClick={del}>삭제</button>}
      </form>
    </>
  );
}

function EventCard({e, onEdit}) {
  return (
    <div className="evcard" style={{'--c': KIND_COLOR[e.kind]}}>
      <div className="evbar" />
      <div className="evbody">
        <div className="evtop"><span className="evkind">{e.kind}</span><span className="evtime">{e.time || '종일'}</span></div>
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

export default function Schedule({today, go}) {
  const wait = useWait();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [s, setS] = useState(null);
  const [sel, setSel] = useState(today);
  const [form, setForm] = useState(null);
  const [mineOnly, setMineOnly] = useState(false);
  useBack(!!form, () => setForm(null));

  const load = useCallback(m => {
    const done = wait('불러오는 중…');
    return call('event_month', {month: m}).then(setS).catch(e => alert(e.message)).finally(done);
  }, [wait]);
  useEffect(() => { load(month); }, [month, load]);
  useEffect(() => {  // 알림에서 눌러 들어오면 그 날짜로 이동
    if (go?.day) { setMonth(go.day.slice(0, 7)); setSel(go.day); }
  }, [go]);

  const blank = day => ({id: null, title: '', kind: '세미나', from: day, to: day, useTime: false, time: '14:00', place: '', memo: '', remind: ['day_before'], custom: false, num: 1, unit: '시간', all: true, who: []});
  const edit = e => setForm({id: e.id, title: e.title, kind: e.kind, from: e.from, to: e.to, useTime: !!e.time, time: e.time || '14:00', place: e.place, memo: e.memo, remind: e.remind, custom: !!e.remind_min, num: e.remind_min ? (e.remind_min % 60 === 0 ? e.remind_min / 60 : e.remind_min) : 1, unit: e.remind_min && e.remind_min % 60 === 0 ? '시간' : e.remind_min ? '분' : '시간', all: e.all, who: (e.who || []).map(w => w.seq)});
  const saved = day => { setForm(null); setSel(day); const m = day.slice(0, 7); if (m === month) load(month); else setMonth(m); };

  const [y, mo] = month.split('-').map(Number);
  const first = new Date(y, mo - 1, 1).getDay();
  const dim = new Date(y, mo, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({length: dim}, (_, i) => i + 1)];
  const events = (s && s.month === month ? s.events : []).filter(e => !mineOnly || e.mine);
  const holi = new Map((s?.holidays || []).map(h => [h.day, h.name]));
  const on = d => events.filter(e => e.from <= d && d <= e.to);
  const selEvents = on(sel);

  return (
    <div id="schedule">
      <div className="row monthnav">
        <button type="button" className="sm" onClick={() => setMonth(shift(month, -1))}>◀</button>
        <b style={{flex: 1, textAlign: 'center'}}>{y}년 {mo}월</b>
        <button type="button" className="sm" onClick={() => setMonth(shift(month, 1))}>▶</button>
      </div>

      <div className="chips" style={{margin: '0 0 8px'}}><Chip on={mineOnly} color="#2563eb" onClick={() => setMineOnly(v => !v)}>내 일정만 보기</Chip></div>
      <div className="box calbox">
        <div className="calgrid head">{WD.map((w, i) => <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}</div>
        <div className="calgrid">
          {cells.map((d, i) => {
            if (!d) return <span key={'b' + i} />;
            const key = ymd(y, mo, d), wd = (first + d - 1) % 7, evs = on(key), kinds = [...new Set(evs.map(e => e.kind))].slice(0, 3);
            return (
              <button key={key} type="button" className={'cal' + (key === sel ? ' sel' : '') + (key === today ? ' today' : '') + (wd === 0 || holi.has(key) ? ' sun' : wd === 6 ? ' sat' : '')}
                onClick={() => setSel(key)} aria-label={`${mo}월 ${d}일${evs.length ? ` 일정 ${evs.length}개` : ''}`}>
                <em>{d}</em>
                <i>{kinds.map(k => <u key={k} style={{background: KIND_COLOR[k]}} />)}</i>
              </button>
            );
          })}
        </div>
        <div className="legend">{KINDS.map(k => <span key={k}><i style={{background: KIND_COLOR[k]}} />{k}</span>)}</div>
      </div>

      <div className="daytitle">
        <b>{dayLabel(sel)}</b>{holi.has(sel) && <span className="small"> · {holi.get(sel)}</span>}
      </div>
      {selEvents.length === 0
        ? <div className="box small" style={{textAlign: 'center'}}>이 날은 일정이 없어요.</div>
        : selEvents.map(e => <EventCard key={e.id} e={e} onEdit={edit} />)}

      {s && s.upcoming.length > 0 && (
        <>
          <div className="daytitle"><b>다가오는 일정</b></div>
          {s.upcoming.map(e => (
            <button key={e.id} type="button" className="upc" style={{'--c': KIND_COLOR[e.kind]}} onClick={() => { setMonth(e.from.slice(0, 7)); setSel(e.from); window.scrollTo(0, 0); }}>
              <i /><span className="small">{dayLabel(e.from)}{e.time ? ' ' + e.time : ''}</span><b>{e.title}</b>
            </button>
          ))}
        </>
      )}

      <button type="button" className="fab" id="evAdd" aria-label="일정 추가" onClick={() => setForm(blank(sel))}>＋</button>
      {form && <EventForm init={form} onClose={() => setForm(null)} onSaved={saved} />}
    </div>
  );
}
