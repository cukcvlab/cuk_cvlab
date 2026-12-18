import {useState} from 'react';
import {call} from '../api';
import {useWait} from '../Wait';

const KINDS = [['attendance', '출석·지각비'], ['supply', '비품 청구'], ['ledger', '연구실 장부'], ['leave', '면제 신청'], ['pay', '납부 요청'], ['members', '구성원']];

// 엑셀에서 한글이 깨지지 않도록 맨 앞에 BOM 을 붙인 CSV 로 내려받습니다.
const csv = ({columns, rows}) => '\ufeff' + [columns, ...rows]
  .map(r => r.map(v => { const t = v == null ? '' : String(v); return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(','))
  .join('\r\n');

function save(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], {type}));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// 관리자용: 월별 또는 전체 기록을 CSV 로, 전체 백업은 한 파일(JSON)로 내려받습니다.
export default function Export({today}) {
  const wait = useWait();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [all, setAll] = useState(false);
  const range = () => {
    if (all) return {};
    const [y, m] = month.split('-').map(Number);
    return {from: `${month}-01`, to: `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`};
  };
  const tag = all ? '전체' : month;

  const one = async (kind, label) => {
    const done = wait('만드는 중…');
    try { save(`CVLab_${label}_${tag}.csv`, csv(await call('admin_export', {kind, ...range()})), 'text/csv;charset=utf-8'); }
    catch (e) { alert(e.message); } finally { done(); }
  };
  const backup = async () => {
    const done = wait('백업 만드는 중…');
    try {
      const out = {exported_at: new Date().toISOString(), tables: {}};
      for (const [kind, label] of KINDS) out.tables[label] = await call('admin_export', {kind});
      save(`CVLab_전체백업_${today}.json`, JSON.stringify(out, null, 1), 'application/json');
    } catch (e) { alert(e.message); } finally { done(); }
  };

  return (
    <div className="box" id="export">
      <label className="small" style={{display: 'block'}}>기간
        <div className="row">
          <input type="month" value={month} disabled={all} max={today.slice(0, 7)} onChange={e => setMonth(e.target.value)} />
          <label className="small" style={{whiteSpace: 'nowrap', margin: 0}}><input type="checkbox" style={{width: 'auto'}} checked={all} onChange={e => setAll(e.target.checked)} /> 전체</label>
        </div>
      </label>
      <div className="dash" style={{margin: '8px 0'}}>
        {KINDS.map(([kind, label]) => <button key={kind} type="button" onClick={() => one(kind, label)}>{label} CSV</button>)}
      </div>
      <button type="button" className="primary" onClick={backup}>전체 백업 (JSON 한 파일)</button>
      <p className="small">CSV는 엑셀에서 바로 열려요. 전체 백업에는 모든 표가 들어가고, 영수증 사진은 포함되지 않아요. 사진은 Supabase의 Storage에 따로 남아 있어요.</p>
    </div>
  );
}
