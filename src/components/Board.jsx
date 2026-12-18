import {useState} from 'react';

const tabs = [['subToday', '오늘 출석'], ['subMonth', '월 출석 현황']];

// 출석현황: 오늘 출석(가입한 사람 전원) / 월 출석 현황(월 선택)
export default function Board({data, month, list, onMonth}) {
  const [sub, setSub] = useState(0);
  const board = data.board;
  const year = data.today.slice(0, 4);
  return (
    <div id="board">
      <div className="tabs" role="tablist">
        {tabs.map(([id, text], i) => (
          <button key={id} type="button" role="tab" id={id} aria-selected={sub === i} onClick={() => setSub(i)}>{text}</button>
        ))}
      </div>
      <div id="todaybox" hidden={sub !== 0}>
        <table><thead><tr><th>이름</th><th>도착시간</th></tr></thead>
          <tbody id="todaylist">
            {board.today.map(r => <tr key={r.name} className={r.at ? 'paid' : undefined}><td>{r.name}</td><td>{r.at || '-'}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div id="monthbox" hidden={sub !== 1}>
        <p><select id="boardmonth" aria-label="월 선택" value={month} onChange={e => onMonth(e.target.value)}>
          {board.months.map(m => <option key={m} value={m}>{+m.slice(5) + '월' + (m.slice(0, 4) === year ? '' : ` (${m.slice(0, 4)})`)}</option>)}
        </select></p>
        <table><thead><tr><th>이름</th><th>출석 일수</th></tr></thead>
          <tbody id="monthlist">
            {list.map(r => <tr key={r.name} className={r.name === data.name ? 'paid' : undefined}><td>{r.name}</td><td>{r.days}일</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
