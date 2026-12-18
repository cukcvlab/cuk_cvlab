import {useState} from 'react';
import {won, total} from '../format';
import Empty from './Empty';

// 납부: 미납·확인 중·완료를 한 표에 날짜순으로 보여주고, 미납 행만 고를 수 있습니다.
export default function Pay({data, picked, setPicked, onSend}) {
  const [form, setForm] = useState(false);
  const done = data.records.filter(r => r.pay === '완료' && !r.waived);
  const items = [
    ...data.unpaid.map(r => ({...r, status: '미납'})),
    ...data.pending.map(r => ({...r, status: '확인 중'})),
    ...done.map(r => ({...r, status: '완료'}))
  ].sort((a, b) => a.day.localeCompare(b.day));
  const open = new Set(data.unpaid.map(r => r.day));
  const chosen = data.unpaid.filter(r => picked.has(r.day) && open.has(r.day));
  const every = data.unpaid.length > 0 && chosen.length === data.unpaid.length;
  const toggle = day => {
    const next = new Set(picked);
    next.has(day) ? next.delete(day) : next.add(day);
    setPicked(next);
  };
  const {account, link} = data.payInfo;
  return (
    <div id="pay">
      <div id="due" className="stats">
        <div>미납<b className="bad">{won(total(data.unpaid))}</b></div>
        <div>확인 중<b>{won(total(data.pending))}</b></div>
        <div>완료<b className="good">{won(total(done))}</b></div>
      </div>
      {!items.length && <Empty>납부할 지각비가 없어요.</Empty>}
      <table id="paytable" hidden={!items.length}>
        <thead><tr><th>선택</th><th>날짜</th><th>지각비</th><th>상태</th></tr></thead>
        <tbody id="paylist">
          {items.map(r => {
            const isOpen = r.status === '미납', on = isOpen && picked.has(r.day);
            return (
              <tr key={r.status + r.day}
                className={r.status === '완료' ? 'paid' : isOpen ? (on ? 'pick unpaid on' : 'pick unpaid') : undefined}
                onClick={isOpen ? () => toggle(r.day) : undefined}>
                <td><input type="checkbox" disabled={!isOpen} checked={on} aria-label={r.day + ' 선택'}
                  onClick={e => e.stopPropagation()} onChange={() => isOpen && toggle(r.day)} /></td>
                <td>{r.day}</td><td>{won(r.fee)}</td><td>{r.status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button type="button" id="all" hidden={!data.unpaid.length}
        onClick={() => setPicked(every ? new Set() : new Set(data.unpaid.map(r => r.day)))}>{every ? '전체 해제' : '전체 선택'}</button>
      <button type="button" id="paybtn" className="primary" hidden={!data.unpaid.length} disabled={!chosen.length}
        onClick={() => setForm(true)}>{chosen.length ? `${chosen.length}건 ${won(total(chosen))} 납부하기` : '납부할 날짜를 선택하세요'}</button>
      <div id="payform" hidden={!form || !chosen.length}>
        <b id="payamount">{`보낼 금액 ${won(total(chosen))}`}</b>
        <p id="account">{account}</p>
        <a id="paylink" target="_blank" rel="noopener" href={link.startsWith('https://') ? link : undefined}>{link}</a>
        <button type="button" id="sent" className="primary" onClick={async () => { await onSend([...picked]); setForm(false); }}>송금했어요</button>
        <button type="button" id="cancel" className="link" onClick={() => setForm(false)}>취소</button>
      </div>
    </div>
  );
}
