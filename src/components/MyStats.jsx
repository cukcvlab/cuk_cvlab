import {useEffect, useState} from 'react';
import MonthNav from './MonthNav';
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
          <MonthNav label={`${s.month.replace('-', '년 ')}월`} onPrev={() => setMonth(shift(s.month, -1))} onNext={() => setMonth(shift(s.month, 1))} nextDisabled={s.month >= thisMonth} />

          <div className="kpis">
            <div><span className="small">출석률</span><b>{rate}%</b></div>
            <div><span className="small">지각</span><b>{s.late}회</b></div>
            <div><span className="small">평균 출석 시각</span><b>{s.avg_min == null ? '-' : clock(s.avg_min)}</b></div>
            <div><span className="small">이달 순위</span><b>{s.rank ? `${s.rank.pos}위 / ${s.rank.of}명` : '-'}</b></div>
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
