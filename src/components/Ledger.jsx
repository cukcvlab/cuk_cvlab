import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import MonthNav from './MonthNav';
import {call, receiptUrl, uploadReceipt} from '../api';
import {useBack} from '../back';
import {won} from '../format';
import {useWait} from '../Wait';

const shift = (m, d) => {
  const [y, mo] = m.split('-').map(Number);
  const t = new Date(y, mo - 1 + d, 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
};
const sign = n => n.toLocaleString('ko-KR');

// 연구실 장부: 모든 구성원이 볼 수 있고, 입력과 무효 처리는 관리자만 합니다.
export default function Ledger({data}) {
  const wait = useWait();
  const [month, setMonth] = useState('');
  const [s, setS] = useState(null);
  const [view, setView] = useState('');       // 영수증 보기(이미지 주소)
  const [open, setOpen] = useState(false);    // 기록 추가 폼
  const [slot, setSlot] = useState(null);     // 제목 오른쪽 버튼 자리
  useEffect(() => { setSlot(document.getElementById('titleAction')); }, []);
  const [acc, setAcc] = useState('');          // 월 요약에서 펼친 계정
  const blank = {day: data.today, account: '', kind: '지출', category: '', amount: '', memo: ''};
  const [f, setF] = useState(blank);
  const [file, setFile] = useState(null);

  const load = async m => {
    const done = wait('불러오는 중…');
    try { setS(await call('ledger_state', {month: m})); } catch (e) { alert(e.message); } finally { done(); }
  };
  useEffect(() => { load(month); }, [month]);  // eslint-disable-line react-hooks/exhaustive-deps

  useBack(open, () => setOpen(false));
  useBack(!!view, () => setView(v => { if (v) URL.revokeObjectURL(v); return ''; }));

  if (!s) return <div id="ledger" />;
  const now = data.today.slice(0, 7);
  const account = f.account || s.accounts[0];
  const close = () => { if (view) URL.revokeObjectURL(view); setView(''); };
  const show = async path => {
    const done = wait('영수증 불러오는 중…');
    try { setView(await receiptUrl(path)); } catch (e) { alert(e.message); } finally { done(); }
  };
  const add = async e => {
    e.preventDefault();
    const done = wait(file ? '영수증 올리는 중…' : '기록 중…');
    try {
      const receipt = file ? await uploadReceipt(file) : '';
      await call('admin_ledger_add', {day: f.day, account, kind: f.kind, category: f.category, amount: Number(f.amount), memo: f.memo, receipt});
      setF({...blank, account}); setFile(null); setOpen(false);
      setS(await call('ledger_state', {month}));
    } catch (er) { alert(er.message); } finally { done(); }
  };
  const voidIt = async x => {
    const reason = window.prompt(`'${x.memo || x.category || x.account} ${won(x.amount)}' 기록을 무효로 합니다.\n무효로 하는 이유를 적어 주세요. (기록은 지워지지 않고 이유와 함께 남아요)`);
    if (reason === null) return;
    const done = wait('처리 중…');
    try { await call('admin_ledger_void', {id: x.id, reason}); setS(await call('ledger_state', {month})); } catch (er) { alert(er.message); } finally { done(); }
  };

  return (
    <div id="ledger">
      <MonthNav label={`${s.month.replace('-', '년 ')}월`} onPrev={() => setMonth(shift(s.month, -1))} onNext={() => setMonth(shift(s.month, 1))} nextDisabled={s.month >= now} />

      <div className="box">
        <h3>{Number(s.month.slice(5))}월 요약</h3>
        {s.month_sum.map(x => {
          const on = acc === x.account;
          const items = s.entries.filter(e => e.account === x.account && !e.voided);
          return (
            <div key={x.account} className="sumrow">
              <button type="button" className="sumbtn" aria-expanded={on} onClick={() => setAcc(on ? '' : x.account)}>
                <b>{x.account}</b>
                <span><b style={{color: '#15803d'}}>+{sign(x.income)}</b> <b style={{color: '#b91c1c'}}>-{sign(x.expense)}</b></span>
                <svg className={'chev' + (on ? ' up' : '')} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
              {on && (
                <div className="sumdetail">
                  {items.length === 0 && <span>이번 달 내역이 없어요</span>}
                  {items.map(e => (
                    <div key={e.id}>
                      <i>{e.day.slice(5).replace('-', '.')}</i>
                      <span>{e.memo || e.category || e.kind}</span>
                      <b style={{color: e.kind === '수입' ? '#15803d' : '#b91c1c'}}>{e.kind === '수입' ? '+' : '-'}{sign(e.amount)}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="kpis">
        {s.balances.map(b => (
          <div key={b.account}>
            <span className="small">{b.account} 잔액</span>
            <b style={b.balance < 0 ? {color: '#b91c1c'} : null}>{won(b.balance)}</b>
          </div>
        ))}
      </div>

      {data.admin && slot && createPortal(
        <button type="button" id="ledgerAdd" className="addbtn" onClick={() => setOpen(true)}>기록 추가</button>, slot)}
      {data.admin && open && (
        <>
          <div className="scrim" onClick={() => setOpen(false)} />
          <div id="ledgerForm" className="bsheet formsheet" role="dialog" aria-label="기록 추가">
            <div className="grab" />
            <p className="paytitle">기록 추가</p>
            <form onSubmit={add}>
            <div className="row">
              <select id="lgAccount" value={account} onChange={e => setF({...f, account: e.target.value})}>{s.accounts.map(a => <option key={a}>{a}</option>)}</select>
              <select id="lgKind" value={f.kind} onChange={e => setF({...f, kind: e.target.value})}><option>지출</option><option>수입</option></select>
            </div>
            <input id="lgDay" type="date" required max={data.today} value={f.day} onChange={e => setF({...f, day: e.target.value})} />
            <select id="lgCategory" required={f.kind === '지출'} value={f.category} onChange={e => setF({...f, category: e.target.value})}>
              <option value="">{f.kind === '지출' ? '항목 선택' : '항목 (선택)'}</option>
              {s.categories.map(c => <option key={c}>{c}</option>)}
            </select>
            <input id="lgAmount" type="number" min="1" required placeholder="금액(원)" value={f.amount} onChange={e => setF({...f, amount: e.target.value})} />
            <input id="lgMemo" placeholder="메모 (예: A4 용지 5박스)" maxLength={200} value={f.memo} onChange={e => setF({...f, memo: e.target.value})} />
            <label className="small" style={{display: 'block'}}>영수증 사진 (선택)
              <input id="lgFile" className="file" type="file" accept="image/*" onChange={e => setFile(e.target.files?.[0] || null)} />
            </label>
            <button className="primary">기록하기</button>
          </form>
          </div>
        </>
      )}

      <table id="ledgerlist">
        <thead><tr><th>날짜</th><th>내용</th><th>금액</th></tr></thead>
        <tbody>
          {s.entries.length === 0 && <tr><td colSpan="3">이 달에는 기록이 없어요.</td></tr>}
          {s.entries.map(x => (
            <tr key={x.id} style={x.voided ? {opacity: .55} : null}>
              <td className="small" style={{whiteSpace: 'nowrap'}}>{x.day.slice(5)}</td>
              <td style={{textAlign: 'left'}}>
                <span className="badge">{x.account}</span> {x.category && <span className="badge">{x.category}</span>}
                <div style={x.voided ? {textDecoration: 'line-through'} : null}>{x.memo || '\u00a0'}</div>
                {x.voided && <div className="small">무효: {x.void_reason}</div>}
                {(x.receipt || (data.admin && !x.voided)) && (
                  <div className="small">
                    {x.receipt && <button type="button" className="sm linkbtn" onClick={() => show(x.receipt)}>영수증</button>}
                    {x.receipt && data.admin && !x.voided && ' · '}
                    {data.admin && !x.voided && <button type="button" className="sm linkbtn" onClick={() => voidIt(x)}>무효</button>}
                  </div>
                )}
              </td>
              <td style={{whiteSpace: 'nowrap', fontWeight: 700, color: x.kind === '수입' ? '#15803d' : '#b91c1c', textDecoration: x.voided ? 'line-through' : 'none'}}>
                {x.kind === '수입' ? '+' : '-'}{sign(x.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {view && (
        <div className="viewer" onClick={close}>
          <img src={view} alt="영수증" />
          <button type="button" className="primary" onClick={close}>닫기</button>
        </div>
      )}
    </div>
  );
}
