import {useEffect, useState} from 'react';
import {call} from '../api';
import {won} from '../format';
import {useWait} from '../Wait';
import {Bars, Split} from './Stats';

const shift = (m, d) => {
  const [y, mo] = m.split('-').map(Number);
  const t = new Date(y, mo - 1 + d, 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
};
const clock = min => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

// 원 그래프(SVG). parts: [{label, value, color}]
function Donut({parts, center, sub}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label="출석 구성 원 그래프">
        <circle cx="70" cy="70" r={R} fill="none" stroke="#e5e9f0" strokeWidth="18" />
        {total > 0 && parts.filter(p => p.value).map(p => {
          const len = p.value / total * C;
          const el = <circle key={p.label} cx="70" cy="70" r={R} fill="none" stroke={p.color} strokeWidth="18"
            strokeDasharray={`${Math.max(len - 2, 0.5)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />;
          acc += len;
          return el;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="24" fontWeight="800" fill="#1c2430">{center}</text>
        <text x="70" y="88" textAnchor="middle" fontSize="11" fill="#64748b">{sub}</text>
      </svg>
      <ul className="legend2">
        {parts.map(p => <li key={p.label}><i style={{background: p.color}} />{p.label}<b>{p.value}일</b></li>)}
      </ul>
    </div>
  );
}

export default function MyStats({onClose}) {
  const wait = useWait();
  const [month, setMonth] = useState('');
  const [s, setS] = useState(null);

  useEffect(() => {
    const done = wait('불러오는 중…');
    call('my_stats', {month}).then(setS).catch(e => alert(e.message)).finally(done);
  }, [month, wait]);

  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const short = m => Number(m.slice(5)) + '월';
  const rate = s && s.workdays ? Math.round((s.attend + s.leave) / s.workdays * 100) : 0;

  return (
    <div className="sheet" id="mystats">
      <header className="sheethead">
        <button type="button" className="iconbtn" id="mystatsBack" aria-label="닫기" onClick={onClose}>←</button>
        <b>출석 통계</b>
      </header>
      {s && (
        <div className="sheetbody">
          <div className="row monthnav">
            <button type="button" className="sm" onClick={() => setMonth(shift(s.month, -1))}>◀</button>
            <b style={{flex: 1, textAlign: 'center'}}>{s.month.replace('-', '년 ')}월</b>
            <button type="button" className="sm" disabled={s.month >= thisMonth} onClick={() => setMonth(shift(s.month, 1))}>▶</button>
          </div>

          <div className="kpis">
            <div><span className="small">출석률</span><b>{rate}%</b></div>
            <div><span className="small">지각</span><b>{s.late}회</b></div>
            <div><span className="small">평균 출석 시각</span><b>{s.avg_min == null ? '-' : clock(s.avg_min)}</b></div>
            <div><span className="small">이달 순위</span><b>{s.rank ? `${s.rank.pos}위 / ${s.rank.of}명` : '-'}</b></div>
          </div>

          <div className="box">
            <h3>출석 구성</h3>
            {s.workdays === 0
              ? <p className="small">아직 집계할 근무일이 없어요.</p>
              : <Donut center={`${s.attend}일`} sub={`근무일 ${s.workdays}일 중`} parts={[
                  {label: '정시 출석', value: s.on_time, color: '#16a34a'},
                  {label: '지각', value: s.late, color: '#f59e0b'},
                  {label: '결근', value: s.absent, color: '#dc2626'},
                  {label: '승인된 외근·휴가', value: s.leave, color: '#94a3b8'}
                ]} />}
            {s.late_min > 0 && <p className="small" style={{marginTop: 8}}>이달 지각 시간 합계 {s.late_min}분</p>}
          </div>

          <div className="box">
            <h3>월별 지각비</h3>
            <Bars rows={s.trend.map(t => ({label: short(t.month), value: t.fee}))} color="#2563eb" hi={short(s.month)} />
          </div>

          <div className="box">
            <h3>월별 출석 · 지각</h3>
            <Bars rows={s.trend.map(t => ({label: short(t.month), value: t.attend}))} color="#16a34a" unit="회" hi={short(s.month)} />
            <p className="small">월별 지각 횟수: {s.trend.map(t => `${short(t.month)} ${t.late}회`).join(' · ')}</p>
          </div>

          <div className="box">
            <h3>지각비 납부</h3>
            <Split parts={[
              {label: '납부 완료', value: s.pay.paid, color: '#16a34a'},
              {label: '확인중', value: s.pay.confirming, color: '#f59e0b'},
              {label: '미납', value: s.pay.unpaid, color: '#dc2626'}
            ]} />
            {s.pay.waived > 0 && <p className="small">면제된 금액 {won(s.pay.waived)}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
