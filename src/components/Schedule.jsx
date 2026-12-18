import {useCallback, useEffect, useState} from 'react';
import Empty from './Empty';
import MonthNav from './MonthNav';
import EventForm, {ScopeDialog} from './EventForm';
import EventDetail from './EventDetail';
import {call} from '../api';
import {useBack} from '../back';
import {useWait} from '../Wait';
import {KINDS, KIND_COLOR, WD, blankForm, copyForm, dayLabel, evColor, formFrom, range, remindText, timeText, ymd, pad} from './eventkit';

const shift = (m, d) => {
  const [y, mo] = m.split('-').map(Number);
  const t = new Date(y, mo - 1 + d, 1);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
};

function Chip({on, color, children, ...p}) {
  return (
    <button type="button" className={'chip' + (on ? ' on' : '')} style={on && color ? {background: color, color: '#fff', borderColor: color} : null} aria-pressed={on} {...p}>{children}</button>
  );
}

function EventCard({e, onOpen}) {
  return (
    <div className="evcard" role="button" tabIndex={0} style={{'--c': evColor(e)}} onClick={() => onOpen(e)} onKeyDown={k => { if (k.key === 'Enter') onOpen(e); }}>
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
    </div>
  );
}

const LANES = 3;

export default function Schedule({today, go}) {
  const wait = useWait();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [s, setS] = useState(null);
  const [sel, setSel] = useState(today);
  const [form, setForm] = useState(null);
  const [mineOnly, setMineOnly] = useState(false);
  const [view, setView] = useState(null);
  const [delAsk, setDelAsk] = useState(null);
  useBack(!!form, () => setForm(null));

  const load = useCallback(m => {
    const done = wait('불러오는 중…');
    return call('event_month', {month: m}).then(setS).catch(e => alert(e.message)).finally(done);
  }, [wait]);
  useEffect(() => { load(month); }, [month, load]);
  useEffect(() => {  // 알림에서 눌러 들어오면 그 날짜로 이동
    if (go?.day) { setMonth(go.day.slice(0, 7)); setSel(go.day); }
  }, [go]);

  const blank = blankForm;
  const edit = e => setForm(formFrom(e));
  const remove = async (e, scope) => {
    setDelAsk(null); setView(null);
    const done = wait('삭제 중…');
    try { await call('event_delete', {id: e.id, scope}); await load(month); } catch (er) { alert(er.message); } finally { done(); }
  };
  const del = e => { if (e.repeat) setDelAsk(e); else if (confirm('이 일정을 삭제할까요?')) remove(e, 'one'); };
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
        : selEvents.map(e => <EventCard key={e.id} e={e} onOpen={setView} />)}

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
      {view && <EventDetail e={view} today={today} onClose={() => setView(null)} onEdit={e => { setView(null); edit(e); }}
        onCopy={e => { setView(null); setForm(copyForm(e)); }} onDelete={del} />}
      {delAsk && <ScopeDialog mode="delete" onClose={() => setDelAsk(null)} onPick={scope => remove(delAsk, scope)} />}
      {form && <EventForm init={form} onClose={() => setForm(null)} onSaved={saved} />}
    </div>
  );
}
