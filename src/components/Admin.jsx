import {useCallback, useEffect, useState} from 'react';
import {RANKS, rankName} from './Auth';
import {useBack} from '../back';
import Icon from './Icons';
import PageTitle from './PageTitle';
import Empty from './Empty';
import {call} from '../api';
import {position} from '../geo';
import {won} from '../format';
import {useWait} from '../Wait';
import Stats from './Stats';
import Export from './Export';

const SETTINGS = [
  ['pay_account', '납부 계좌 안내'], ['pay_link', '송금 링크 (QR 주소)'], ['fee_per_min', '분당 지각비(원)'],
  ['ledger_accounts', '장부 계정 (쉼표로 구분)'], ['ledger_categories', '장부 항목 (쉼표로 구분)'],
  ['signup_domain', '가입 허용 이메일 도메인 (비우면 제한 없음)'], ['lab_lat', '연구실 위도'], ['lab_lng', '연구실 경도'], ['lab_radius', '출석 인정 반경(m)']
];

// 비품 한 건 처리: 상태에 따라 누를 수 있는 버튼이 다릅니다.
function SupplyRow({s, act}) {
  const [note, setNote] = useState('');
  const next = {요청: ['승인', '반려'], 승인: ['구매완료', '반려'], 구매완료: ['수령']}[s.status] || [];
  return (
    <div className="box">
      <b>{s.item}</b> × {s.qty} <span className={'badge b-' + s.status}>{s.status}</span>
      <p className="small">{s.name} · {s.at}{s.price != null ? ` · 단가 ${won(s.price)}` : ''}<br />{s.reason}{s.link && <><br /><a href={s.link} target="_blank" rel="noopener">{s.link}</a></>}{s.note && <><br />메모: {s.note}</>}</p>
      {next.length > 0 && (
        <div className="row">
          <input placeholder="메모(선택)" value={note} onChange={e => setNote(e.target.value)} />
          {next.map(to => (
            <button key={to} type="button" className={'sm ' + (to === '반려' ? 'no' : 'ok')}
              onClick={() => act('처리 중…', 'admin_supply', {id: s.id, status: to, note})}>{to}</button>
          ))}
        </div>
      )}
    </div>
  );
}


// 면제 신청 한 건 처리
function LeaveRow({l, act}) {
  const [note, setNote] = useState('');
  return (
    <div className="box">
      <div className="row" style={{justifyContent: 'space-between'}}>
        <b>{l.name}</b><span className="badge">{l.status}</span>
      </div>
      <div className="small">{l.kind} · {l.from === l.to ? l.from : `${l.from} ~ ${l.to}`}</div>
      {l.reason && <div className="small">{l.reason}</div>}
      {l.note && <div className="small">메모: {l.note}</div>}
      {l.status === '요청' && (
        <>
          <input placeholder="메모 (선택)" maxLength={200} value={note} onChange={e => setNote(e.target.value)} />
          <div className="row">
            <button type="button" className="sm ok" onClick={() => act('승인 중…', 'admin_leave', {id: l.id, status: '승인', note})}>승인</button>
            <button type="button" className="sm no" onClick={() => act('반려 중…', 'admin_leave', {id: l.id, status: '반려', note})}>반려</button>
          </div>
        </>
      )}
    </div>
  );
}

export default function Admin({onChanged, go, today}) {
  const wait = useWait();
  const [leaves, setLeaves] = useState([]);
  const [a, setA] = useState(null);
  const [form, setForm] = useState({});
  const [fix, setFix] = useState({uid: '', day: '', action: 'waive'});
  const [sec, setSec] = useState(go?.sec || '');
  useBack(!!sec, () => setSec(''));  // 뒤로가기 → 대시보드
  useEffect(() => { if (go?.sec) setSec(go.sec); }, [go]);  // 알림에서 눌러 들어온 항목을 바로 엽니다.

  const [ranks, setRanks] = useState({});
  const [openM, setOpenM] = useState('');
  const refresh = useCallback(async () => {
    const [s, lv, rk] = await Promise.all([call('admin_state'), call('admin_leaves'), call('admin_ranks', {}).catch(() => ({}))]);
    setLeaves(lv);
    setRanks(rk);
    setA(s);
    setForm(f => (Object.keys(f).length ? f : s.settings));
    setFix(f => ({...f, uid: f.uid || s.members[0]?.uid || ''}));
  }, []);

  useEffect(() => {
    const done = wait('불러오는 중…');
    refresh().catch(e => alert(e.message)).finally(done);
  }, [refresh, wait]);

  // 작업을 실행하고 관리 화면을 새로 불러옵니다. 성공하면 true.
  const act = async (text, op, body, changed) => {
    const done = wait(text);
    try {
      await call(op, body);
      await refresh();
      onChanged?.();  // 상단 알림 숫자도 새로 고침
      return true;
    } catch (e) {
      alert(e.message);
      return false;
    } finally {
      done();
    }
  };

  if (!a) return <div id="admin" />;
  const saveSettings = async () => {
    for (const [key] of SETTINGS) {
      if ((form[key] ?? '') !== (a.settings[key] ?? '') && !(await act('저장 중…', 'admin_set_setting', {key, value: String(form[key] ?? '')}, true))) return;
    }
  };
  const here = async () => {
    const done = wait('위치 확인 중…');
    try {
      const p = await position();
      setForm(f => ({...f, lab_lat: String(p.lat), lab_lng: String(p.lng)}));
    } catch (e) {
      alert(e.message);
    }
    done();
  };

  const payWait = a.requests.filter(r => !r.confirmed).length;
  const supWait = a.supplies.filter(x => x.status === '요청' || x.status === '승인').length;
  const leaveWait = leaves.filter(x => x.status === '요청').length;
  const TILES = [
    ['stats', 'chart', '통계', '그래프 · 지출 · 지각', 0],
    ['pay', 'pay', '납부 확인', payWait ? `대기 ${payWait}건` : '대기 없음', payWait],
    ['supply', 'box', '비품 처리', supWait ? `대기 ${supWait}건` : '대기 없음', supWait],
    ['leave', 'leave', '면제 신청', leaveWait ? `대기 ${leaveWait}건` : '대기 없음', leaveWait],
    ['export', 'download', '내보내기', 'CSV · 백업', 0],
    ['record', 'edit', '기록 수정', '면제 · 납부 처리', 0],
    ['member', 'users', '구성원', `${a.members.length}명`, 0],
    ['setting', 'admin', '설정', '위치 · 지각비 · 계좌', 0]
  ];
  const cur = TILES.find(t => t[0] === sec);

  return (
    <div id="admin">
      <PageTitle onBack={cur ? () => setSec('') : null}>{cur ? cur[2] : '관리'}</PageTitle>
      {!cur && (
        <div className="dash">
          {TILES.map(([key, icon, title, sub, n]) => (
            <button key={key} type="button" className="tile" onClick={() => setSec(key)}>
              {n > 0 && <span className="dot">{n}</span>}
              <span className="ico"><Icon name={icon} size={26} /></span>
              <b>{title}</b>
              <span className="small">{sub}</span>
            </button>
          ))}
        </div>
      )}
      {sec === 'stats' && <Stats />}
      {sec === 'leave' && (
        <div>
          {leaves.length === 0 && <Empty>면제 신청이 없어요.</Empty>}
          {leaves.map(l => <LeaveRow key={l.id + l.status} l={l} act={act} />)}
        </div>
      )}
      {sec === 'export' && <Export today={today} />}
      {sec === 'pay' && (() => {
        const wait = a.requests.filter(r => !r.confirmed), done = a.requests.filter(r => r.confirmed);
        const sum = wait.reduce((t, r) => t + r.amount, 0);
        const mmdd = d => d.slice(5);
        return (
        <div id="paylist">
          {a.requests.length === 0 && <Empty>납부 요청이 없어요.</Empty>}
          {wait.length > 0 && (
            <div className="payhero">
              <span>입금 확인을 기다려요</span>
              <b>{won(sum)}</b>
              <span>{wait.length}건</span>
            </div>
          )}
          {wait.map(r => (
            <div key={r.id} className="paycard">
              <div className="payhead">
                <i className="payav">{r.name.slice(0, 1)}</i>
                <div className="paywho"><b>{r.name}</b><span>{r.at} 송금했어요</span></div>
                <b className="payamt">{won(r.amount)}</b>
              </div>
              <div className="paydays">{r.days.map(d => <span key={d}>{mmdd(d)}</span>)}</div>
              <div className="paybtns">
                <button type="button" className="payno" onClick={() => act('처리 중…', 'admin_reject_pay', {id: r.id})}>반려</button>
                <button type="button" className="payok" onClick={() => act('처리 중…', 'admin_confirm_pay', {id: r.id, done: true})}>입금 확인</button>
              </div>
            </div>
          ))}
          {done.length > 0 && <h4 className="paysub">확인한 내역</h4>}
          {done.length > 0 && (
            <div className="box paydone">
              {done.map(r => (
                <div key={r.id} className="paydrow">
                  <div className="paywho"><b>{r.name}</b><span>{r.days.map(mmdd).join(', ')} · {r.at}</span></div>
                  <div className="paydr">
                    <b>{won(r.amount)}</b>
                    <button type="button" onClick={() => act('처리 중…', 'admin_confirm_pay', {id: r.id, done: false})}>확인 취소</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        );
      })()}
      {sec === 'supply' && (
        <div>
      {a.supplies.length === 0 && <Empty>청구된 비품이 없어요.</Empty>}
      {a.supplies.map(s => <SupplyRow key={s.id + s.status} s={s} act={act} />)}
        </div>
      )}
      {sec === 'record' && (
      <form className="box" onSubmit={e => { e.preventDefault(); act('저장 중…', 'admin_record', {uid: fix.uid, day: fix.day, action: fix.action}, true); }}>
        <select value={fix.uid} onChange={e => setFix({...fix, uid: e.target.value})}>
          {a.members.map(m => <option key={m.uid} value={m.uid}>{m.name} ({m.email})</option>)}
        </select>
        <input type="date" required value={fix.day} onChange={e => setFix({...fix, day: e.target.value})} />
        <select value={fix.action} onChange={e => setFix({...fix, action: e.target.value})}>
          <option value="waive">지각비 면제</option><option value="unwaive">면제 해제</option>
          <option value="paid">납부 완료로 처리 (현금 등)</option><option value="unpaid">미납으로 되돌리기</option>
        </select>
        <button className="primary">적용</button>
      </form>
      )}
      {sec === 'member' && (
      <div className="box">
        {a.members.map(m => (
          <div key={m.uid} className={'mem' + (openM === m.uid ? ' open' : '')}>
            <button type="button" className="memhead" aria-expanded={openM === m.uid} onClick={() => setOpenM(openM === m.uid ? '' : m.uid)}>
              <span>{m.name}<span className="small">{ranks[m.uid] ? ' · ' + rankName(ranks[m.uid]) : ''}{m.admin ? ' · 관리자' : ''}{m.active ? '' : ' · 비활성'}<br />{m.email}</span></span>
              <Icon name="chevron" size={20} />
            </button>
            {openM === m.uid && (
              <div className="mempanel">
                <label className="small">직위
                  <select aria-label="직위" value={ranks[m.uid] || ''} onChange={e => act('저장 중…', 'admin_set_rank', {uid: m.uid, rank: e.target.value}, true)}>
                    {!ranks[m.uid] && <option value="" disabled>직위를 골라 주세요</option>}
                    {RANKS.map(r => <option key={r} value={r}>{rankName(r)}</option>)}
                  </select>
                </label>
                <div className="membtns">
                  <button type="button" onClick={() => {
                    const to = prompt(`'${m.name}' 님의 새 이름`, m.name);
                    if (to && to.trim() !== m.name) act('저장 중…', 'admin_rename_member', {uid: m.uid, new: to}, true);
                  }}>이름 변경</button>
                  {m.uid !== a.me && <>
                    <button type="button" onClick={() => act('처리 중…', 'admin_set_member', {uid: m.uid, admin: !m.admin, active: m.active})}>{m.admin ? '관리자 해제' : '관리자 지정'}</button>
                    <button type="button" className={m.active ? 'no' : 'ok'} onClick={() => act('처리 중…', 'admin_set_member', {uid: m.uid, admin: m.admin, active: !m.active})}>{m.active ? '비활성화' : '활성화'}</button>
                  </>}
                </div>
              </div>
            )}
          </div>
        ))}
        <p className="small">구성원은 학교 이메일 인증으로 가입하면 자동으로 들어와요. 필요 없는 계정은 '비활성화'하세요.</p>
      </div>
      )}
      {sec === 'setting' && (
      <div className="box">
        {SETTINGS.map(([key, label]) => (
          <label key={key} className="small" style={{display: 'block'}}>{label}
            <input value={form[key] ?? ''} onChange={e => setForm({...form, [key]: e.target.value})} />
          </label>
        ))}
        <button type="button" onClick={here}>지금 위치를 연구실 위치로 채우기</button>
        <button type="button" className="primary" onClick={saveSettings}>저장</button>
      </div>
      )}
    </div>
  );
}
