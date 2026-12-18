import {useEffect, useState} from 'react';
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
  const blank = {day: data.today, account: '', kind: '지출', category: '', amount: '', memo: ''};
  const [f, setF] = useState(blank);
  const [file, setFile] = useState(null);

  const load = async m => {
    const done = wait('불러오는 중…');
    try { setS(await call('ledger_state', {month: m})); } catch (e) { alert(e.message); } finally { done(); }
  };
  useEffect(() => { load(month); }, [month]);  // eslint-disable-line react-hooks/exhaustive-deps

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
  const max = Math.max(1, ...s.by_category.map(x => x.amount));

  return (
    <div id="ledger">
      <div className="row monthnav">
        <button type="button" className="sm" onClick={() => setMonth(shift(s.month, -1))}>◀</button>
        <b style={{flex: 1, textAlign: 'center'}}>{s.month.replace('-', '년 ')}월</b>
        <button type="button" className="sm" disabled={s.month >= now} onClick={() => setMonth(shift(s.month, 1))}>▶</button>
      </div>

      <div className="kpis">
        {s.balances.map(b => (
          <div key={b.account}>
            <span className="small">{b.account} 잔액</span>
            <b style={b.balance < 0 ? {color: '#b91c1c'} : null}>{won(b.balance)}</b>
            <span className="small">수입 {sign(b.income)}</span><span className="small">지출 {sign(b.expense)}</span>
          </div>
        ))}
      </div>
      {s.fee_paid > 0 && <p className="small">납부가 확인된 지각비 누계: {won(s.fee_paid)} (장부의 지각비 수입과 맞는지 확인해 보세요)</p>}

      <div className="box">
        <h3>{Number(s.month.slice(5))}월 요약</h3>
        {s.month_sum.map(x => (
          <div key={x.account} className="row" style={{justifyContent: 'space-between'}}>
            <b>{x.account}</b><span>수입 {won(x.income)} · 지출 {won(x.expense)}</span>
          </div>
        ))}
        {s.by_category.length > 0 && <p className="small" style={{marginBottom: 2}}><b>지출 항목별</b></p>}
        {s.by_category.map(x => (
          <div key={x.account + x.category} className="catbar">
            <div className="row" style={{justifyContent: 'space-between'}}><span className="small">{x.account} · {x.category}</span><b>{won(x.amount)}</b></div>
            <div className="bar"><i style={{width: Math.max(4, x.amount / max * 100) + '%'}} /></div>
          </div>
        ))}
      </div>

      {data.admin && (
        <div className="box">
          <div className="row" style={{justifyContent: 'space-between', alignItems: 'center'}}>
            <h3 style={{margin: 0}}>기록 추가</h3>
            <button type="button" className="sm" onClick={() => setOpen(o => !o)}>{open ? '닫기' : '열기'}</button>
          </div>
          {open && (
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
          )}
        </div>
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
                <div className="small">입력 {x.by}
                  {x.receipt && <> · <button type="button" className="sm linkbtn" onClick={() => show(x.receipt)}>영수증</button></>}
                  {data.admin && !x.voided && <> · <button type="button" className="sm linkbtn" onClick={() => voidIt(x)}>무효</button></>}
                </div>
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
