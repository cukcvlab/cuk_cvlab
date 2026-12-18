import {useCallback, useEffect, useState} from 'react';
import {call} from '../api';
import {position} from '../geo';
import {won} from '../format';
import {useWait} from '../Wait';

const SETTINGS = [
  ['pay_account', '납부 계좌 안내'], ['pay_link', '납부 링크'], ['fee_per_min', '분당 지각비(원)'],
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

export default function Admin({onChanged}) {
  const wait = useWait();
  const [a, setA] = useState(null);
  const [form, setForm] = useState({});
  const [fix, setFix] = useState({uid: '', day: '', action: 'waive'});
  const [hol, setHol] = useState({day: '', name: ''});

  const refresh = useCallback(async () => {
    const s = await call('admin_state');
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
      if (changed) onChanged?.();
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

  return (
    <div id="admin">
      <div className="box">
        <h3>납부 확인</h3>
        {a.requests.length === 0 && <p className="small">납부 요청이 없습니다.</p>}
        {a.requests.map(r => (
          <div key={r.id} className="row" style={{justifyContent: 'space-between'}}>
            <span className="small" style={{flex: 1}}><b>{r.name}</b> <span className="small">({r.email})</span> {won(r.amount)} · {r.days.join(', ')}<br />{r.at}{r.confirmed ? ' · 확인됨' : ''}</span>
            {r.confirmed
              ? <button type="button" className="sm" onClick={() => act('처리 중…', 'admin_confirm_pay', {id: r.id, done: false})}>확인 취소</button>
              : <>
                  <button type="button" className="sm ok" onClick={() => act('처리 중…', 'admin_confirm_pay', {id: r.id, done: true})}>입금 확인</button>
                  <button type="button" className="sm no" onClick={() => act('처리 중…', 'admin_reject_pay', {id: r.id})}>반려</button>
                </>}
          </div>
        ))}
      </div>

      <h3>비품 처리</h3>
      {a.supplies.length === 0 && <p className="small">청구된 비품이 없습니다.</p>}
      {a.supplies.map(s => <SupplyRow key={s.id + s.status} s={s} act={act} />)}

      <form className="box" onSubmit={e => { e.preventDefault(); act('저장 중…', 'admin_record', {uid: fix.uid, day: fix.day, action: fix.action}, true); }}>
        <h3>기록 수정</h3>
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

      <div className="box">
        <h3>구성원</h3>
        {a.members.map(m => (
          <div key={m.uid} className="row" style={{justifyContent: 'space-between'}}>
            <span style={{flex: 1}}>{m.name}<span className="small">{m.admin ? ' · 관리자' : ''}{m.active ? '' : ' · 중지'}<br />{m.email}</span></span>
            <button type="button" className="sm" onClick={() => {
              const to = prompt(`'${m.name}' 님의 새 이름`, m.name);
              if (to && to.trim() !== m.name) act('저장 중…', 'admin_rename_member', {uid: m.uid, new: to}, true);
            }}>이름 변경</button>
            {m.uid !== a.me && <>
              <button type="button" className="sm" onClick={() => act('처리 중…', 'admin_set_member', {uid: m.uid, admin: !m.admin, active: m.active})}>{m.admin ? '관리자 해제' : '관리자'}</button>
              <button type="button" className="sm" onClick={() => act('처리 중…', 'admin_set_member', {uid: m.uid, admin: m.admin, active: !m.active})}>{m.active ? '중지' : '복구'}</button>
            </>}
          </div>
        ))}
        <p className="small">구성원은 학교 이메일 인증으로 가입하면 자동으로 들어와요. 필요 없는 계정은 '중지'하세요.</p>
      </div>

      <div className="box">
        <h3>설정</h3>
        {SETTINGS.map(([key, label]) => (
          <label key={key} className="small" style={{display: 'block'}}>{label}
            <input value={form[key] ?? ''} onChange={e => setForm({...form, [key]: e.target.value})} />
          </label>
        ))}
        <button type="button" onClick={here}>지금 위치를 연구실 위치로 채우기</button>
        <button type="button" className="primary" onClick={saveSettings}>저장</button>
      </div>

      <div className="box">
        <h3>공휴일</h3>
        {a.holidays.length > 10 && <p className="small">앞으로의 공휴일 중 가까운 10개만 보여요.</p>}
        {a.holidays.slice(0, 10).map(h => (
          <div key={h.day} className="row" style={{justifyContent: 'space-between'}}>
            <span className="small">{h.day} {h.name}</span>
            <button type="button" className="sm no" onClick={() => act('삭제 중…', 'admin_holiday', {day: h.day, on: false})}>삭제</button>
          </div>
        ))}
        <form className="row" onSubmit={async e => { e.preventDefault(); if (await act('추가 중…', 'admin_holiday', {day: hol.day, name: hol.name, on: true})) setHol({day: '', name: ''}); }}>
          <input type="date" required value={hol.day} onChange={e => setHol({...hol, day: e.target.value})} />
          <input placeholder="이름" value={hol.name} onChange={e => setHol({...hol, name: e.target.value})} />
          <button className="sm ok">추가</button>
        </form>
      </div>
    </div>
  );
}
