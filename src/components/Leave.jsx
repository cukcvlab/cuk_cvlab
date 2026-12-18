import {useState} from 'react';

const KINDS = ['외근', '학회', '수업', '병원', '휴가', '기타'];
const STATUS_CLASS = {승인: 'paid', 반려: 'late'};

// 지각비 면제·외근 신청: 신청 → 관리자가 승인하면 그 기간 지각비가 면제됩니다.
export default function Leave({data, run}) {
  const today = data.today;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({kind: '외근', from: today, to: today, reason: ''});
  const set = key => e => setF({...f, [key]: e.target.value});
  const list = data.leaves || [];
  return (
    <div id="leave" className="box">
      <div className="row" style={{justifyContent: 'space-between', alignItems: 'center'}}>
        <h3 style={{margin: 0}}>신청 내역</h3>
        <button type="button" className="sm" onClick={() => setOpen(o => !o)}>{open ? '닫기' : '+ 새 신청'}</button>
      </div>
      {open && (
        <form onSubmit={async e => {
          e.preventDefault();
          const ok = await run('신청 보내는 중…', 'leave_request', {from: f.from, to: f.to < f.from ? f.from : f.to, kind: f.kind, reason: f.reason});
          if (ok) { setOpen(false); setF({kind: '외근', from: today, to: today, reason: ''}); }
        }}>
          <select id="leaveKind" value={f.kind} onChange={set('kind')}>{KINDS.map(k => <option key={k}>{k}</option>)}</select>
          <div className="row">
            <input id="leaveFrom" type="date" required value={f.from} onChange={e => setF({...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to})} />
            <input id="leaveTo" type="date" required min={f.from} value={f.to} onChange={set('to')} />
          </div>
          <input id="leaveReason" placeholder="사유 (예: ○○ 학회 발표)" maxLength={200} value={f.reason} onChange={set('reason')} />
          <button className="primary">신청하기</button>
          <p className="small">관리자가 승인하면 그 기간의 지각비가 면제돼요. 2주 이내 과거 날짜부터 신청할 수 있어요.</p>
        </form>
      )}
      {list.length === 0 && !open && <p className="small" style={{textAlign: 'center'}}>신청 내역이 없어요.</p>}
      {list.map(l => (
        <div key={l.id} className={'leaverow ' + (STATUS_CLASS[l.status] || '')}>
          <div>
            <b>{l.kind}</b> · {l.from === l.to ? l.from : `${l.from} ~ ${l.to}`}
            {l.reason && <div className="small">{l.reason}</div>}
            {l.note && <div className="small">관리자 메모: {l.note}</div>}
          </div>
          <div style={{textAlign: 'right'}}>
            <span className="badge">{l.status}</span>
            {l.status === '요청' && <button type="button" className="sm" onClick={() => run('취소 중…', 'leave_cancel', {id: l.id})}>취소</button>}
          </div>
        </div>
      ))}
    </div>
  );
}
