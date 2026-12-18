import {useState} from 'react';
import {won} from '../format';

const empty = {item: '', qty: '1', price: '', reason: '', link: ''};

// 비품 청구: 요청 → 승인/반려 → 구매완료 → 수령
export default function Supply({data, run}) {
  const [f, setF] = useState(empty);
  const set = key => e => setF({...f, [key]: e.target.value});
  const list = data.supplies || [];
  return (
    <div id="supply">
      <form className="box" onSubmit={async e => {
        e.preventDefault();
        const ok = await run('요청 보내는 중…', 'supply_request', {
          item: f.item, qty: Number(f.qty), price: f.price === '' ? null : Number(f.price), reason: f.reason, link: f.link
        });
        if (ok) setF(empty);
      }}>
        <h3>새 비품 요청</h3>
        <input id="item" placeholder="품목 (예: A4 용지)" required maxLength={100} value={f.item} onChange={set('item')} />
        <div className="row">
          <input id="qty" type="number" min="1" placeholder="수량" required value={f.qty} onChange={set('qty')} />
          <input id="price" type="number" min="0" placeholder="단가(원, 선택)" value={f.price} onChange={set('price')} />
        </div>
        <textarea id="reason" rows="2" placeholder="사유" maxLength={500} value={f.reason} onChange={set('reason')} />
        <input id="link" placeholder="구매 링크 (선택)" maxLength={500} value={f.link} onChange={set('link')} />
        <button className="primary">청구하기</button>
      </form>
      <table id="supplylist">
        <thead><tr><th>품목</th><th>수량</th><th>상태</th></tr></thead>
        <tbody>
          {list.length === 0 && <tr><td colSpan="3">청구한 비품이 없습니다.</td></tr>}
          {list.map(s => (
            <tr key={s.id} className={s.status === '수령' ? 'paid' : s.status === '반려' ? 'late' : undefined}>
              <td style={{textAlign: 'left'}}>
                <b>{s.item}</b>
                <div className="small">{s.at}{s.price != null ? ` · ${won(s.price * s.qty)}` : ''}</div>
                {s.reason && <div className="small">{s.reason}</div>}
                {s.note && <div className="small">처리 메모: {s.note}</div>}
                {s.status === '요청' && <button type="button" className="sm no" onClick={() => run('취소 중…', 'supply_cancel', {id: s.id})}>취소</button>}
                {s.status === '구매완료' && <button type="button" className="sm ok" onClick={() => run('처리 중…', 'supply_receive', {id: s.id})}>수령했어요</button>}
              </td>
              <td>{s.qty}</td>
              <td><span className={'badge b-' + s.status}>{s.status}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
