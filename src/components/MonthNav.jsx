import Icon from './Icons';

// 달 이동 줄: ‹ 2026년 12월 › (달력·장부·통계 공통)
export default function MonthNav({label, onPrev, onNext, nextDisabled}) {
  return (
    <div className="monthnav">
      <button type="button" className="iconbtn" aria-label="이전 달" onClick={onPrev}><Icon name="chevron" size={20} /></button>
      <b>{label}</b>
      <button type="button" className="iconbtn" aria-label="다음 달" disabled={nextDisabled} onClick={onNext}><Icon name="chevron" size={20} /></button>
    </div>
  );
}
