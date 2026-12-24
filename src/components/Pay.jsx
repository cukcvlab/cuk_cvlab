import {useState} from 'react';
import {won, total} from '../format';
import {useBack} from '../back';
import Empty from './Empty';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const dayText = d => { const t = new Date(d + 'T00:00:00'); return `${t.getMonth() + 1}월 ${t.getDate()}일 (${DOW[t.getDay()]})`; };
const mins = m => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);

// 납부: 미납·확인 중·완료를 날짜순 목록으로 보여주고, 미납 건만 골라서 한 번에 납부합니다.
export default function Pay({data, picked, setPicked, onSend}) {
  const [form, setForm] = useState(false);
  const done = data.records.filter(r => r.pay === '완료' && !r.waived);
  const items = [
    ...data.unpaid.map(r => ({...r, status: '미납'})),
    ...data.pending.map(r => ({...r, status: '확인 중'})),
    ...done.map(r => ({...r, status: '완료'}))
  ].sort((a, b) => b.day.localeCompare(a.day));
  const late = Object.fromEntries(data.records.map(r => [r.day, r.late]));  // 날짜별 지각 분
  const open = new Set(data.unpaid.map(r => r.day));
  const chosen = data.unpaid.filter(r => picked.has(r.day) && open.has(r.day));
  const every = data.unpaid.length > 0 && chosen.length === data.unpaid.length;
  const toggle = day => {
    const next = new Set(picked);
    next.has(day) ? next.delete(day) : next.add(day);
    setPicked(next);
  };
  const {account} = data.payInfo;
  const sheet = form && chosen.length > 0;
  useBack(sheet, () => setForm(false));
  return (
    <div id="pay">
      <div id="due" className="stats">
        <div>미납<b className="bad">{won(total(data.unpaid))}</b></div>
        <div>확인 중<b>{won(total(data.pending))}</b></div>
        <div>완료<b className="good">{won(total(done))}</b></div>
      </div>
      {!items.length && <Empty>납부할 지각비가 없어요.</Empty>}
      {items.length > 0 && (
        <div className="box paybox">
          {data.unpaid.length > 0 && (
            <div className="payfilter">
              <b>미납 {data.unpaid.length}건</b>
              <button type="button" id="all" className="link" onClick={() => setPicked(every ? new Set() : new Set(data.unpaid.map(r => r.day)))}>{every ? '전체 해제' : '전체 선택'}</button>
            </div>
          )}
          <div id="paylist">
            {items.map(r => {
              const isOpen = r.status === '미납', on = isOpen && picked.has(r.day);
              const tone = r.status === '미납' ? 'tbad' : r.status === '확인 중' ? 'twait' : 'tok';
              return (
                <div key={r.status + r.day} className={'prow ' + tone + (on ? ' on' : '')} role={isOpen ? 'button' : undefined}
                  onClick={isOpen ? () => toggle(r.day) : undefined}>
                  {isOpen
                    ? <input type="checkbox" className="pck" checked={on} aria-label={r.day + ' 선택'} onClick={e => e.stopPropagation()} onChange={() => toggle(r.day)} />
                    : <i className="pck gap" />}
                  <div className="pmain"><b>{dayText(r.day)}</b><span>{late[r.day] ? `${mins(late[r.day])} 지각` : '지각'}</span></div>
                  <div className="pside"><b>{won(r.fee)}</b><em className={'pill ' + tone}>{r.status}</em></div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <button type="button" id="paybtn" className="primary paycta" hidden={!data.unpaid.length} disabled={!chosen.length}
        onClick={() => setForm(true)}>{chosen.length ? `${chosen.length}건 ${won(total(chosen))} 납부하기` : '납부할 날짜를 선택하세요'}</button>
      {sheet && (
        <>
          <div className="scrim" onClick={() => setForm(false)} />
          <div id="payform" className="bsheet" role="dialog" aria-label="납부하기">
            <div className="grab" />
            <p className="paytitle">아래 계좌로 보내 주세요</p>
            <b id="payamount" className="payamount">{won(total(chosen))}</b>
            <div className="acctcard"><span>입금 계좌</span><p id="account">{account}</p></div>
            <button type="button" id="sent" className="primary" onClick={async () => { await onSend([...picked]); setForm(false); }}>송금했어요</button>
            <button type="button" id="cancel" className="link" onClick={() => setForm(false)}>취소</button>
          </div>
        </>
      )}
    </div>
  );
}
