// 화면 맨 위 제목. onBack 이 있으면 왼쪽에 ← 아이콘이 붙습니다. (납부·신청·관리 세부 화면 공통)
export default function PageTitle({children, onBack}) {
  return (
    <h1 className="pagetitle">
      {onBack && <button type="button" id="pageBack" className="iconbtn" aria-label="뒤로" onClick={onBack}>←</button>}
      <span className="ptext">{children}</span>
      <span id="titleAction" className="titleact" />
    </h1>
  );
}
