import Icon from './Icons';
import {useBack} from '../back';
import {evColor, range, remindText, ruleText} from './eventkit';

const dayDiff = (a, b) => Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 86400000);

// 일정 상세: 삼성·구글 캘린더처럼 읽기 화면 + 아래 복사/편집/삭제 바
export default function EventDetail({e, today, onClose, onEdit, onCopy, onDelete}) {
  useBack(true, onClose);
  const past = e.to < today ? `${dayDiff(today, e.to)}일 지남` : e.from > today ? `${dayDiff(e.from, today)}일 남음` : '진행 중';
  const when = e.time ? `${e.time}${e.time_end ? ' ~ ' + e.time_end : ''}` : '하루 종일';
  const rule = ruleText(e);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="bsheet evsheet" role="dialog" aria-label="일정 상세" style={{'--c': evColor(e)}}>
        <div className="grab" />
        <div className="dhead"><h3>{e.title}</h3><span className="kindpill" style={{'--c': evColor(e)}}><i />{e.kind}</span></div>
        <div className="drows">
          <div><span className="ficon"><Icon name="clock" size={20} /></span><span><b>{range(e)}</b><br />{when}</span></div>
          {e.place && (
            <div><span className="ficon"><Icon name="pin" size={20} /></span>
              <span>{e.place}<br /><a className="maplink" href={`https://map.naver.com/p/search/${encodeURIComponent(e.place)}`} target="_blank" rel="noreferrer">지도에서 찾기</a></span></div>
          )}
          <div><span className="ficon"><Icon name="users" size={20} /></span><span>{e.all ? '전체 참여' : e.who.map(w => w.name).join(', ')}</span></div>
          {(e.remind.length > 0 || e.remind_min) && <div><span className="ficon"><Icon name="bell" size={20} /></span><span>{remindText(e)}</span></div>}
          {rule && <div><span className="ficon"><Icon name="repeat" size={20} /></span><span>{rule}</span></div>}
          {e.memo && <div><span className="ficon"><Icon name="note" size={20} /></span><span className="evmemo">{e.memo}</span></div>}
        </div>
        <div className="small dfoot"><span>{e.by} 님이 등록</span><span>{past}</span></div>
        <div className="actbar">
          <button type="button" id="evCopy" onClick={() => onCopy(e)}><Icon name="copy" size={22} />복사</button>
          {e.can && <button type="button" id="evSheetEdit" onClick={() => onEdit(e)}><Icon name="edit" size={22} />편집</button>}
          {e.can && <button type="button" id="evDelete" className="dangerx" onClick={() => onDelete(e)}><Icon name="trash" size={22} />삭제</button>}
        </div>
      </div>
    </>
  );
}
