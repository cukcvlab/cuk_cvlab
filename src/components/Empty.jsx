// 내용이 없을 때 보여주는 안내 카드 (모든 화면 공통)
export default function Empty({children}) {
  return <div className="empty">{children}</div>;
}
