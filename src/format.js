export const won = n => n.toLocaleString('ko-KR') + '원';
export const total = list => list.reduce((sum, r) => sum + r.fee, 0);

// 10시에 야근 인정 시간을 더한 출근 기준 시각
export const deadline = minutes => `${Math.floor((600 + minutes) / 60)}:${String((600 + minutes) % 60).padStart(2, '0')}`;

// 출석 내역에서 고를 수 있는 달과, 지금 보여줄 달
export function monthsOf(s) {
  const now = s.today.slice(0, 7);
  return [...new Set([now, ...s.months, ...s.records.map(x => x.day.slice(0, 7))])].sort().reverse();
}

export function chooseMonth(s, current) {
  const months = monthsOf(s);
  const latest = months.find(m => m.startsWith(s.year)) || s.today.slice(0, 7);
  return months.includes(current) && current.startsWith(s.year) ? current : latest;
}

// 오늘 상태: 지난해를 보는 중에는 바꾸지 않기 위해 따로 보관합니다.
export const homeOf = s => ({
  rec: s.records.find(x => x.day === s.today) || null,
  night: s.night,
  overtime: s.overtime,
  workday: s.workday
});

export function todayText(home) {
  const {rec, night, overtime: ot, workday} = home;
  if (night) {  // 자정 ~ 오전 6시에는 출석 대신 야근시간 적립
    return ot
      ? `${ot.at}까지 ${ot.minutes}분 적립됨 · 오늘은 ${deadline(ot.minutes)}까지 출석하면 됩니다.\n더 일했다면 마칠 때 다시 눌러 주세요.`
      : '자정 넘어 일했다면 일을 마칠 때 눌러 주세요.';
  }
  if (ot && !rec && workday) return `야근 인정 ${ot.minutes}분 · 오늘은 ${deadline(ot.minutes)}까지 출석하면 지각이 아닙니다.`;
  return '';
}
