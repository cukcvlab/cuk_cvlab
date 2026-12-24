import {useEffect, useRef, useState} from 'react';
import QRCode from 'qrcode';
import {won, total} from '../format';
import {useBack} from '../back';
import Empty from './Empty';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const dayText = d => { const t = new Date(d + 'T00:00:00'); return `${t.getMonth() + 1}월 ${t.getDate()}일 (${DOW[t.getDay()]})`; };
// 계좌 안내 문구에서 계좌번호만 뽑아 복사합니다. (찾지 못하면 문구 전체)
const acctNumber = t => (t.match(/\d[\d-]{5,}\d/) || [t])[0];
const copyText = async t => {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try {  // 예전 브라우저용
    const a = document.createElement('textarea');
    a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select();
    const ok = document.execCommand('copy'); a.remove(); return ok;
  } catch { return false; }
};
const mins = m => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);

// 납부: 미납·확인 중·완료를 날짜순 목록으로 보여주고, 미납 건만 골라서 한 번에 납부합니다.
export default function Pay({data, picked, setPicked, onSend}) {
  const [form, setForm] = useState(false);
  const [copied, setCopied] = useState('');  // '' | 'ok' | 'fail'
  const [ask, setAsk] = useState(false);  // '송금을 완료했나요?' 확인 창
  const [qr, setQr] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const went = useRef(false);  // 송금하러 앱 밖으로 나갔는지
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
  const {account, link} = data.payInfo;
  const bankLink = /^https:\/\//.test(link || '') && !/example\.com/.test(link) ? link : '';  // 설정에 실제 송금 링크가 있을 때만
  const sheet = form && chosen.length > 0;
  useBack(sheet, () => setForm(false));
  useBack(ask, () => setAsk(false));
  // 송금하러 다른 앱으로 갔다가 돌아오면 '송금을 완료했나요?'를 묻습니다.
  useEffect(() => {
    if (!sheet) { went.current = false; setAsk(false); setQr(false); return; }
    let away = false;
    const h = () => {
      if (document.visibilityState === 'hidden') away = true;
      else if (away && went.current) { away = false; went.current = false; setAsk(true); }
    };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, [sheet]);
  useEffect(() => {
    if (qr && bankLink) QRCode.toDataURL(bankLink, {margin: 1, width: 400, errorCorrectionLevel: 'M'}).then(setQrUrl).catch(() => setQrUrl(''));
  }, [qr, bankLink]);
  const confirmSent = async () => { setAsk(false); await onSend([...picked]); setForm(false); };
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
            <button type="button" id="copyacct" className="acctcard" aria-label="계좌번호 복사"
              onClick={async () => { went.current = true; setCopied((await copyText(acctNumber(account))) ? 'ok' : 'fail'); setTimeout(() => setCopied(''), 2000); }}>
              <div className="acctinfo"><p id="account">{account}</p></div>
              <svg className="copyic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="3" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
            </button>
            {copied && <div className="copytoast" role="status">{copied === 'ok' ? '계좌번호가 복사됐어요' : '복사하지 못했어요. 계좌번호를 길게 눌러 복사해 주세요'}</div>}
            {bankLink && <a id="banklink" className="gobtn primary" href={bankLink} target="_blank" rel="noopener noreferrer" onClick={() => { went.current = true; }}>송금하기</a>}
            {bankLink && (
              <button type="button" id="qrtoggle" className="link" onClick={() => setQr(q => !q)}>{qr ? 'QR 닫기' : 'QR 코드로 보기'}</button>
            )}
            {qr && qrUrl && (
              <div className="qrcard">
                <img src={qrUrl} alt="송금 QR 코드" width="180" height="180" />
                <span>다른 기기의 카메라나 은행 앱으로 찍으면 송금 화면으로 이동해요</span>
              </div>
            )}
            <button type="button" id="cancel" className="link" onClick={() => setForm(false)}>취소</button>
          </div>
        </>
      )}
      {ask && (
        <>
          <div className="scrim top" />
          <div id="asksent" className="askbox" role="alertdialog" aria-label="송금 확인">
            <b>송금을 완료했나요?</b>
            <p>네를 누르면 납부 확인 요청이 들어가고 장부에 기록돼요.</p>
            <div className="askbtns">
              <button type="button" id="askno" onClick={() => setAsk(false)}>아니오</button>
              <button type="button" id="askyes" className="primary" onClick={confirmSent}>네</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
