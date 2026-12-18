import {won, monthsOf} from '../format';

// 출석 내역: 면제된 날은 출석에는 포함하고, 지각과 지각비에서는 뺍니다.
export default function Records({data, month, onMonth}) {
  const mine = data.records.filter(r => r.day.startsWith(month));
  const late = mine.filter(r => r.late > 0 && !r.waived);
  const fee = mine.reduce((sum, r) => sum + (r.waived ? 0 : r.fee), 0);
  const minutes = late.reduce((sum, r) => sum + r.late, 0);
  return (
    <div id="records">
      <p><select id="month" aria-label="월 선택" value={month} onChange={e => onMonth(e.target.value)}>
        {monthsOf(data).map(m => <option key={m} value={m}>{m}</option>)}
      </select></p>
      <div className="stats">
        <div>출석<b id="days">{mine.length}일</b></div>
        <div>지각<b id="lates">{late.length}회 / {minutes >= 60 ? Math.floor(minutes / 60) + '시간 ' : ''}{minutes % 60}분</b></div>
        <div>지각비<b id="fee">{won(fee)}</b></div>
      </div>
      <table>
        <thead><tr><th>날짜</th><th>출석</th><th>지각</th><th>지각비</th></tr></thead>
        <tbody id="list">
          {mine.map(r => (
            <tr key={r.day} className={r.late > 0 && !r.waived ? 'late' : undefined}>
              <td>{r.day.slice(5)}</td><td>{r.at}</td><td>{r.late ? r.late + '분' : '-'}</td><td>{r.waived ? '면제' : won(r.fee)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
