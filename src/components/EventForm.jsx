import {useEffect, useState} from 'react';
import Icon from './Icons';
import {call} from '../api';
import {useBack} from '../back';
import {useWait} from '../Wait';
import {KINDS, KIND_COLOR, PALETTE, REMIND, WD, UNIT_NAME, dayLabel, plus1h, repSummary} from './eventkit';

function Switch({on, onChange, id}) {
  return <button type="button" id={id} role="switch" aria-checked={on} className={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)} />;
}

function Sheet({title, onClose, children}) {
  useBack(true, onClose);
  return (
    <>
      <div className="scrim top" onClick={onClose} />
      <div className="bsheet top subsheet" role="dialog" aria-label={title}>
        <div className="grab" />
        <h3 style={{margin: '0 0 6px'}}>{title}</h3>
        {children}
      </div>
    </>
  );
}

const Check = ({on}) => <i className={'tick' + (on ? ' on' : '')} aria-hidden="true" />;

// 날짜·시간: 글자로 보이고, 누르면 기기의 선택창이 열려요.
function Pick({type, value, onChange, min, id, children}) {
  return (
    <label className="pick">
      <span>{children}</span>
      <input id={id} type={type} value={value} min={min} onChange={onChange} required />
    </label>
  );
}

function Row({icon, children, onClick, id}) {
  const inner = <><span className="ficon"><Icon name={icon} size={22} /></span><span className="fbody">{children}</span></>;
  return onClick
    ? <button type="button" id={id} className="frow tap" onClick={onClick}>{inner}<span className="fchev"><Icon name="chevron" size={18} /></span></button>
    : <div className="frow">{inner}</div>;
}

function KindSheet({f, setF, onClose}) {
  const color = f.color || PALETTE[0][0];
  return (
    <Sheet title="종류와 색" onClose={onClose}>
      <div className="rows">
        {KINDS.map(k => (
          <button key={k} type="button" className="row2" onClick={() => { setF(x => ({...x, kind: k})); if (k !== '기타') onClose(); }}>
            <i className="kdot" style={{background: k === '기타' ? color : KIND_COLOR[k]}} /><span>{k}</span><Check on={f.kind === k} />
          </button>
        ))}
      </div>
      {f.kind === '기타' && (
        <>
          <span className="lab">색상</span>
          <div className="swatches" id="evColors" role="radiogroup" aria-label="색상">
            {PALETTE.map(([c, n]) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={n} className={color === c ? 'on' : ''} style={{'--s': c}} onClick={() => setF(x => ({...x, color: c}))} />
            ))}
          </div>
        </>
      )}
      <button type="button" className="primary" onClick={onClose}>완료</button>
    </Sheet>
  );
}

function WhoSheet({f, setF, people, onClose}) {
  const pick = seq => setF(x => ({...x, all: false, who: x.who.includes(seq) ? x.who.filter(w => w !== seq) : [...x.who, seq]}));
  return (
    <Sheet title="참여자" onClose={onClose}>
      <div className="rows">
        <button type="button" className="row2" onClick={() => setF(x => ({...x, all: true, who: []}))}><span>전체</span><Check on={f.all} /></button>
        {people.map(p => (
          <button key={p.seq} type="button" className="row2" onClick={() => pick(p.seq)}><span>{p.name}{p.me ? ' (나)' : ''}</span><Check on={!f.all && f.who.includes(p.seq)} /></button>
        ))}
      </div>
      <button type="button" className="primary" onClick={onClose}>완료</button>
    </Sheet>
  );
}

function RemindSheet({f, setF, onClose}) {
  const toggle = k => setF(x => ({...x, remind: x.remind.includes(k) ? x.remind.filter(r => r !== k) : [...x.remind, k]}));
  return (
    <Sheet title="알림" onClose={onClose}>
      <p className="small" style={{margin: '0 2px 4px'}}>모든 구성원에게 알려요.</p>
      <div className="rows">
        {REMIND.map(([k, t]) => <button key={k} type="button" className="row2" onClick={() => toggle(k)}><span>{t}</span><Check on={f.remind.includes(k)} /></button>)}
        <div className={'row2' + (f.useTime ? '' : ' off')}>
          <button type="button" id="evCustom" className="plain" disabled={!f.useTime} onClick={() => setF(x => ({...x, custom: !x.custom}))}><span>직접 입력</span></button>
          <Check on={f.custom && f.useTime} />
        </div>
      </div>
      {f.custom && f.useTime && (
        <div className="row" style={{margin: '4px 0'}}>
          <input id="evLead" type="number" inputMode="numeric" min="1" max="1440" required value={f.num} onChange={e => setF(x => ({...x, num: e.target.value}))} />
          <select id="evUnit" value={f.unit} onChange={e => setF(x => ({...x, unit: e.target.value}))} style={{maxWidth: 110}}><option>분</option><option>시간</option></select>
          <span style={{whiteSpace: 'nowrap', fontWeight: 600}}>전에</span>
        </div>
      )}
      {!f.useTime && <p className="small" style={{margin: '4px 2px'}}>직접 입력은 시간을 정하면 쓸 수 있어요. (예: 30분 전)</p>}
      <button type="button" className="primary" onClick={onClose}>완료</button>
    </Sheet>
  );
}

// 반복: 삼성·구글 캘린더처럼 "n 일/주/개월/년마다" 목록에서 고릅니다.
function RepeatSheet({f, onClose, onDone}) {
  const [d, setD] = useState({sel: f.rep ? f.rUnit : 'none', rEvery: f.rEvery, rDays: f.rDays, rEnd: f.rEnd, rUntil: f.rUntil, rCount: f.rCount});
  const up = p => setD(x => ({...x, ...p}));
  const none = d.sel === 'none';
  const ok = () => {
    if (!none && d.rEnd === 'until' && !d.rUntil) { alert('반복이 끝나는 날을 골라 주세요.'); return; }
    onDone(d);
  };
  const ends = [['forever', '계속'], ['until', '날짜'], ['count', '횟수']];
  return (
    <Sheet title="반복" onClose={onClose}>
      <p className="small" style={{margin: '0 2px 6px'}}>{none ? '반복되지 않는 일정입니다.' : repSummary({...f, rUnit: d.sel, rEvery: d.rEvery, rDays: d.rDays, rEnd: d.rEnd, rUntil: d.rUntil, rCount: d.rCount})}</p>
      <div className="rows">
        {!f.series && <label className="row2 radio"><input type="radio" name="runit" checked={none} onChange={() => up({sel: 'none'})} /><span>반복 안 함</span></label>}
        {Object.entries(UNIT_NAME).map(([u, name]) => (
          <div key={u}>
            <label className="row2 radio">
              <input type="radio" name="runit" aria-label={name + '마다'} checked={d.sel === u} onChange={() => up({sel: u})} />
              <input className="nbox" type="number" inputMode="numeric" min="1" max="99" value={d.sel === u ? d.rEvery : 1}
                onFocus={() => up({sel: u})} onChange={e => up({sel: u, rEvery: e.target.value === '' ? '' : Math.max(1, Math.min(99, Number(e.target.value)))})} />
              <span>{name}마다</span>
            </label>
            {u === 'week' && d.sel === 'week' && (
              <div className="chips days" style={{margin: '0 8px 8px'}}>
                {WD.map((w, i) => (
                  <button key={w} type="button" className={'chip' + (d.rDays.includes(i) ? ' on' : '')} style={d.rDays.includes(i) ? {background: '#2563eb', color: '#fff', borderColor: '#2563eb'} : null} aria-pressed={d.rDays.includes(i)}
                    onClick={() => up({rDays: d.rDays.includes(i) ? d.rDays.filter(x => x !== i) : [...d.rDays, i]})}>{w}</button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {!none && (
        <>
          <span className="lab">종료</span>
          <div className="rows">
            {ends.map(([k, t]) => (
              <label key={k} className="row2 radio">
                <input type="radio" name="rend" checked={d.rEnd === k} onChange={() => up({rEnd: k})} /><span>{t}</span>
                {k === 'until' && d.rEnd === 'until' && <input id="evUntil" className="dbox" type="date" min={f.from} value={d.rUntil} onChange={e => up({rUntil: e.target.value})} />}
                {k === 'count' && d.rEnd === 'count' && (
                  <span className="cnt">
                    <button type="button" aria-label="줄이기" onClick={() => up({rCount: Math.max(2, Number(d.rCount) - 1)})}>−</button>
                    <b id="evCount">{d.rCount}번</b>
                    <button type="button" aria-label="늘리기" onClick={() => up({rCount: Math.min(100, Number(d.rCount) + 1)})}>+</button>
                  </span>
                )}
              </label>
            ))}
          </div>
        </>
      )}
      <div className="row" style={{marginTop: 8}}>
        <button type="button" onClick={onClose}>취소</button>
        <button type="button" id="repOk" className="primary" style={{margin: '6px 0'}} onClick={ok}>완료</button>
      </div>
    </Sheet>
  );
}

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
export {ScopeDialog};

export default function EventForm({init, onClose, onSaved}) {
  const wait = useWait();
  const [f, setF] = useState(init);
  const [people, setPeople] = useState([]);
  const [sub, setSub] = useState(null);   // 'kind' | 'who' | 'remind' | 'repeat'
  const [ask, setAsk] = useState(null);   // 반복 일정 저장 범위
  useEffect(() => { call('event_members', {}).then(setPeople).catch(() => {}); }, []);
  const set = k => e => setF(x => ({...x, [k]: e.target.value}));
  const color = f.kind === '기타' ? (f.color || PALETTE[0][0]) : KIND_COLOR[f.kind];

  const leadOf = () => (f.useTime && f.custom ? Math.round(Number(f.num) * (f.unit === '시간' ? 60 : 1)) : null);
  const send = async scope => {
    setAsk(null);
    const body = {id: f.id || null, title: f.title, kind: f.kind, from: f.from, to: f.to || f.from, time: f.useTime ? f.time : '', time_end: f.useTime ? f.timeEnd : null, place: f.place, memo: f.memo,
      remind: f.remind, remind_min: leadOf(), color: f.kind === '기타' ? f.color : null, all: f.all || f.who.length === 0 || f.who.length === people.length, attendees: f.all ? [] : f.who, scope};
    if (f.rep && (!f.id || f.rDirty)) {
      body.repeat = {unit: f.rUnit, every: Number(f.rEvery) || 1, ...(f.rUnit === 'week' ? {weekdays: f.rDays.length ? f.rDays : [new Date(f.from + 'T00:00:00').getDay()]} : {}),
        ...(f.rEnd === 'forever' ? {forever: true} : f.rEnd === 'until' ? {until: f.rUntil} : {count: Number(f.rCount)})};
    }
    const done = wait('저장 중…');
    try { await call('event_save', body); onSaved(f.from); } catch (er) { alert(er.message); } finally { done(); }
  };
  const save = e => {
    e.preventDefault();
    const lead = leadOf();
    if (f.useTime && f.custom && !(lead >= 1 && lead <= 1440)) { alert('알림 시간은 1분~24시간 사이로 입력해 주세요.'); return; }
    if (f.useTime && f.from === (f.to || f.from) && f.timeEnd <= f.time) { alert('종료 시간은 시작 시간보다 늦어야 해요.'); return; }
    if (f.id && f.series) setAsk('save'); else send('one');
  };

  const onStart = e => { const v = e.target.value; setF(x => ({...x, from: v, to: x.to < v ? v : x.to})); };
  const onTime = e => { const v = e.target.value; setF(x => ({...x, time: v, timeEnd: v && x.timeEnd <= v && x.from === (x.to || x.from) ? plus1h(v) : x.timeEnd})); };
  const whoText = f.all ? '전체' : people.filter(p => f.who.includes(p.seq)).map(p => p.name).join(', ') || '전체';
  const remindLabel = [...REMIND.filter(([k]) => f.remind.includes(k)).map(([, t]) => t), ...(f.custom && f.useTime ? [`${f.num}${f.unit} 전`] : [])].join(' · ') || '없음';

  return (
    <div className="formpage" role="dialog" aria-label={f.id ? '일정 수정' : '일정 추가'}>
      <form id="eventForm" onSubmit={save}>
        <div className="fhead">
          <button type="button" className="ico" id="evClose" aria-label="닫기" onClick={onClose}><Icon name="close" size={22} /></button>
          <b>{f.id ? '일정 수정' : '일정 추가'}</b>
          <button type="submit" id="evSave" className="fsave">저장</button>
        </div>

        <div className="fcard">
          <div className="ftitle">
            <input id="evTitle" placeholder="제목" maxLength={60} required value={f.title} onChange={set('title')} />
            <button type="button" id="evKind" className="kindpill" style={{'--c': color}} onClick={() => setSub('kind')}><i />{f.kind}</button>
          </div>

          <div className="frow">
            <span className="ficon"><Icon name="clock" size={22} /></span>
            <span className="fbody"><b>하루 종일</b></span>
            <Switch id="evAllDay" on={!f.useTime} onChange={v => setF(x => ({...x, useTime: !v}))} />
          </div>
          <div className="dtrow">
            <div className="dtcell">
              <Pick id="evFrom" type="date" value={f.from} onChange={onStart}>{dayLabel(f.from)}</Pick>
              {f.useTime && <Pick id="evTime" type="time" value={f.time} onChange={onTime}>{f.time}</Pick>}
            </div>
            <span className="dtarrow" aria-hidden="true">→</span>
            <div className="dtcell">
              <Pick id="evTo" type="date" min={f.from} value={f.to} onChange={set('to')}>{dayLabel(f.to)}</Pick>
              {f.useTime && <Pick id="evTimeEnd" type="time" value={f.timeEnd} onChange={set('timeEnd')}>{f.timeEnd}</Pick>}
            </div>
          </div>

          <Row icon="pin"><input id="evPlace" placeholder="장소" maxLength={60} value={f.place} onChange={set('place')} /></Row>
          <Row icon="users" id="evWho" onClick={() => setSub('who')}><span>{whoText}</span></Row>
          <Row icon="bell" id="evRemind" onClick={() => setSub('remind')}><span>{remindLabel}</span></Row>
          <Row icon="repeat" id="evRepeat" onClick={() => setSub('repeat')}><span className={f.rep ? '' : 'dim'}>{f.rep ? repSummary(f) : '반복 안 함'}</span></Row>
          <Row icon="note"><textarea id="evMemo" placeholder="메모" rows={2} maxLength={300} value={f.memo} onChange={set('memo')} /></Row>
        </div>
      </form>

      {sub === 'kind' && <KindSheet f={f} setF={setF} onClose={() => setSub(null)} />}
      {sub === 'who' && <WhoSheet f={f} setF={setF} people={people} onClose={() => setSub(null)} />}
      {sub === 'remind' && <RemindSheet f={f} setF={setF} onClose={() => setSub(null)} />}
      {sub === 'repeat' && <RepeatSheet f={f} onClose={() => setSub(null)}
        onDone={d => { setSub(null); setF(x => {
          const changed = d.sel !== (x.rep ? x.rUnit : 'none') || String(d.rEvery) !== String(x.rEvery) || d.rEnd !== x.rEnd || d.rUntil !== x.rUntil || String(d.rCount) !== String(x.rCount) || JSON.stringify([...d.rDays].sort()) !== JSON.stringify([...x.rDays].sort());
          return {...x, rep: d.sel !== 'none', rUnit: d.sel === 'none' ? x.rUnit : d.sel, rEvery: d.rEvery || 1, rDays: d.rDays, rEnd: d.rEnd, rUntil: d.rUntil, rCount: d.rCount, rDirty: x.rDirty || changed};
        }); }} />}
      {ask && <ScopeDialog mode="save" noOne={f.rDirty} onClose={() => setAsk(null)} onPick={send} />}
    </div>
  );
}
