import {createPortal} from 'react-dom';
import Icon from './Icons';

// 상단 종 아이콘 + 알림 화면(전체 화면). items: {key, text, icon, fresh, todo, onOpen}
export default function Notices({items, count, dot, open, onToggle}) {
  const todo = items.filter(n => n.todo);
  const fresh = items.filter(n => !n.todo && n.fresh);
  const old = items.filter(n => !n.todo && !n.fresh);
  const row = n => (
    <button key={n.key} type="button" className={'nrow' + (n.todo ? ' todo' : n.fresh ? ' fresh' : ' old')} onClick={() => { n.onOpen(); onToggle(); }}>
      <i className="nic"><Icon name={n.icon || 'bell'} size={20} /></i>
      <span className="ntx">{n.text}</span>
      {n.fresh ? <b className="ndot" aria-label="새 알림" /> : <Icon name="chevron" size={18} />}
    </button>
  );
  return (
    <>
      <button id="bell" type="button" className="iconbtn" aria-label="알림" onClick={onToggle}>
        <Icon name="bell" size={22} />
        {count > 0 ? <span className="cnt">{count}</span> : dot ? <span className="cnt dot" /> : null}
      </button>
      {open && createPortal(
        <div id="notices" className="sheet">
          <header className="sheethead">
            <button type="button" className="iconbtn" id="noticesBack" aria-label="닫기" onClick={onToggle}>←</button>
            <b>알림</b>
          </header>
          <div className="sheetbody">
            {items.length === 0 && (
              <div className="nempty"><i className="nic big"><Icon name="bell" size={30} /></i><b>알림이 없어요</b></div>
            )}
            {todo.length > 0 && <><h4 className="nsub">처리할 일</h4><div className="box nlist">{todo.map(row)}</div></>}
            {fresh.length > 0 && <><h4 className="nsub">새 알림</h4><div className="box nlist">{fresh.map(row)}</div></>}
            {old.length > 0 && <><h4 className="nsub">이전 알림</h4><div className="box nlist">{old.map(row)}</div></>}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
