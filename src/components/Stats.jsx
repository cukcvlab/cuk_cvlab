import {useEffect, useState} from 'react';
import {call} from '../api';
import {won} from '../format';
import {useWait} from '../Wait';

// 아주 단순한 막대 그래프(SVG). rows: [{label, value}]
export function Bars({rows, color, unit = '원', hi}) {
  const max = Math.max(1, ...rows.map(r => r.value));
  const W = 320, H = 130, bw = W / rows.length;
  return (
    <svg viewBox={`0 0 ${W} ${H + 34}`} width="100%" role="img">
      {rows.map((r, i) => {
        const h = Math.round((r.value / max) * H * 0.8);
        const on = r.label === hi;
        return (
          <g key={r.label}>
            <rect x={i * bw + bw * 0.18} y={H - h + 14} width={bw * 0.64} height={h} rx="4" fill={color} opacity={on ? 1 : 0.45} />
            <text x={i * bw + bw / 2} y={H - h + 9} textAnchor="middle" fontSize="11" fill="#334155">{r.value ? r.value.toLocaleString('ko-KR') + (unit === '원' ? '' : unit) : ''}</text>
            <text x={i * bw + bw / 2} y={H + 30} textAnchor="middle" fontSize="12" fill={on ? '#1c2430' : '#64748b'} fontWeight={on ? 700 : 400}>{r.label}</text>
          </g>
        );
      })}
      <line x1="0" y1={H + 14} x2={W} y2={H + 14} stroke="#e2e8f0" />
    </svg>
  );
}

// 가로 비율 막대: parts [{label, value, color}]
export function Split({parts}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <p className="small">이 달 지각비가 없어요.</p>;
  return (
    <>
      <div className="split">{parts.filter(p => p.value).map(p => <i key={p.label} style={{width: (p.value / total * 100) + '%', background: p.color}} />)}</div>
      <div className="legend">{parts.map(p => <span key={p.label}><i style={{background: p.color}} />{p.label} {won(p.value)}</span>)}</div>
    </>
  );
}

const shift = (m, d) => {
  const [y, mo] = m.split('-').map(Number);
  const t = new Date(y, mo - 1 + d, 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
};

export default function Stats() {
  const wait = useWait();
  const [month, setMonth] = useState('');
  const [s, setS] = useState(null);

  useEffect(() => {
    const done = wait('불러오는 중…');
    call('admin_stats', {month}).then(setS).catch(e => alert(e.message)).finally(done);
  }, [month, wait]);

  if (!s) return <div id="stats" />;
  const short = m => Number(m.slice(5)) + '월';
  const rate = s.workdays && s.members ? Math.round(s.attend / (s.workdays * s.members) * 100) : 0;
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const st = s.supply.status;

  return (
    <div id="stats">
      <div className="row monthnav">
        <button type="button" className="sm" onClick={() => setMonth(shift(s.month, -1))}>◀</button>
        <b style={{flex: 1, textAlign: 'center'}}>{s.month.replace('-', '년 ')}월</b>
        <button type="button" className="sm" disabled={s.month >= thisMonth} onClick={() => setMonth(shift(s.month, 1))}>▶</button>
      </div>

      <div className="box">
        <h3>오늘 출석</h3>
        {!s.today.workday
          ? <p className="small">오늘은 출석하지 않는 날이에요.</p>
          : <>
              <p><b>{s.today.attended}</b> / {s.today.total}명 출석</p>
              {s.today.absent.length > 0 && <p className="small">아직 안 한 사람: {s.today.absent.join(', ')}</p>}
            </>}
      </div>

      <div className="kpis">
        <div><span className="small">출석률</span><b>{rate}%</b></div>
        <div><span className="small">지각 횟수</span><b>{s.people.reduce((n, p) => n + p.late, 0)}회</b></div>
        <div><span className="small">지각비</span><b>{won(s.pay.total)}</b></div>
        <div><span className="small">비품 지출</span><b>{won(s.supply.spend)}</b></div>
      </div>

      <div className="box">
        <h3>월별 지각비</h3>
        <Bars rows={s.trend.map(t => ({label: short(t.month), value: t.fee}))} color="#1d4ed8" hi={short(s.month)} />
      </div>

      <div className="box">
        <h3>월별 출석</h3>
        <Bars rows={s.trend.map(t => ({label: short(t.month), value: t.attend}))} color="#16a34a" unit="회" hi={short(s.month)} />
        <p className="small">출석 {s.attend}회 / 근무일 {s.workdays}일 × {s.members}명</p>
      </div>

      <div className="box">
        <h3>납부 현황</h3>
        <Split parts={[
          {label: '납부 완료', value: s.pay.paid, color: '#16a34a'},
          {label: '확인중', value: s.pay.confirming, color: '#f59e0b'},
          {label: '미납', value: s.pay.unpaid, color: '#dc2626'}
        ]} />
        {s.pay.waived > 0 && <p className="small">면제된 금액 {won(s.pay.waived)}</p>}
      </div>

      <div className="box">
        <h3>구성원별</h3>
        <table>
          <thead><tr><th>이름</th><th>출석</th><th>지각</th><th>지각비</th><th>미납</th></tr></thead>
          <tbody>
            {s.people.map((p, i) => (
              <tr key={i}>
                <td style={{textAlign: 'left'}}>{p.name}</td><td>{p.days}</td><td>{p.late}</td>
                <td>{won(p.fee)}</td><td style={p.unpaid ? {color: '#b91c1c', fontWeight: 700} : null}>{won(p.unpaid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="box">
        <h3>월별 비품 지출</h3>
        <Bars rows={s.trend.map(t => ({label: short(t.month), value: t.supply}))} color="#d97706" hi={short(s.month)} />
        <p className="small">구매완료·수령된 건의 단가 × 수량 합계예요. 신청한 달 기준이에요.</p>
      </div>

      <div className="box">
        <h3>{short(s.month)} 비품</h3>
        <p className="small">
          {['요청', '승인', '구매완료', '수령', '반려'].map(k => `${k} ${st[k] || 0}건`).join(' · ')}
        </p>
        {s.supply.by_item.length > 0 && <>
          <p className="small"><b>품목별 (상위 5)</b></p>
          {s.supply.by_item.map((x, i) => <div key={i} className="row" style={{justifyContent: 'space-between'}}><span>{x.item} × {x.qty}</span><b>{won(x.amount)}</b></div>)}
        </>}
        {s.supply.by_member.length > 0 && <>
          <p className="small"><b>신청자별</b></p>
          {s.supply.by_member.map((x, i) => <div key={i} className="row" style={{justifyContent: 'space-between'}}><span>{x.name}</span><b>{won(x.amount)}</b></div>)}
        </>}
        {s.supply.by_item.length === 0 && <p className="small">이 달에 구매된 비품이 없어요.</p>}
      </div>
    </div>
  );
}
