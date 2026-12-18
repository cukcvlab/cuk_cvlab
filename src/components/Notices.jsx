// 우상단 종 아이콘 + 눌렀을 때 펼쳐지는 알림 목록. items: {key, text, onOpen, onDismiss?}
export default function Notices({items, open, onToggle}) {
  return (
    <>
      <button id="bell" type="button" aria-label="알림" onClick={onToggle}>
        🔔{items.length > 0 && <span className="cnt">{items.length}</span>}
      </button>
      {open && (
        <div id="notices">
          {items.length === 0 && <p className="small" style={{margin: 8}}>새 알림이 없어요.</p>}
          {items.map(n => (
            <div key={n.key} className="notice">
              <button type="button" className="msg" onClick={() => { n.onOpen(); onToggle(); }}>{n.text}</button>
              {n.onDismiss && <button type="button" className="sm" onClick={n.onDismiss}>확인</button>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
