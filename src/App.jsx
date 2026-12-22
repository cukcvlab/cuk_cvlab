import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {call, signIn, signUp, signOut, sendRecovery, setNewPassword, consumeAuthHash} from './api';
import Account from './components/Account';
import {position} from './geo';
import {setBackHint, useBack} from './back';
import {getEvSeen, getSeen, getSession, lastView, saveView, setEvSeen, setSeen} from './session';
import {chooseMonth, homeOf, todayText, total, won} from './format';
import {useWait} from './Wait';
import {LoginForm, JoinForm, SentNotice, ForgotForm, NewPasswordForm, rankName} from './components/Auth';
import Records from './components/Records';
import Pay from './components/Pay';
import Board from './components/Board';
import Supply from './components/Supply';
import Admin from './components/Admin';
import Schedule from './components/Schedule';
import MyStats from './components/MyStats';
import PageTitle from './components/PageTitle';
import Notices from './components/Notices';
import Icon, {Logo} from './components/Icons';
import Leave from './components/Leave';
import Ledger from './components/Ledger';

const TABS = [['records', '홈', 'tabRecords', 'home'], ['pay', '납부', 'tabPay', 'pay'], ['board', '출석', 'tabBoard', 'users'], ['schedule', '일정', 'tabSchedule', 'calendar'], ['supply', '신청', 'tabSupply', 'request'], ['ledger', '장부', 'tabLedger', 'ledger'], ['admin', '관리', 'tabAdmin', 'admin']];
const PERSONAL = ['pay', 'supply'];  // 개인 메뉴(프로필)로 옮긴 화면
const TITLES = {pay: '지각비 납부', board: '출석', schedule: '일정', supply: '비품 신청', ledger: '연구실 장부', admin: '관리'};
const tabOf = hash => (TABS.some(t => t[0] === hash) ? hash : 'records');
const authEvent = consumeAuthHash();  // 메일 링크(#access_token=...)로 들어왔다면 로그인 정보를 받아 둠
const cached = lastView();
const clockText = () => new Date().toTimeString().slice(0, 8);

export default function App() {
  const wait = useWait();
  // login | join | sent | forgot | newpw | main
  const [screen, setScreen] = useState(authEvent?.type === 'recovery' ? 'newpw' : getSession() ? 'main' : 'login');
  const [data, setData] = useState(cached);
  const [home, setHome] = useState(cached && homeOf(cached));  // 오늘 상태 (지난해를 보는 중에는 바꾸지 않음)
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState(authEvent?.error || (authEvent?.type === 'signup' ? '이메일 인증이 끝났어요. 가입을 환영해요!' : authEvent?.type === 'email_change' ? '이메일 변경 확인이 끝났어요. 두 주소 모두 확인해야 바뀌어요.' : ''));
  const [sentTo, setSentTo] = useState('');
  const [tab, setTab] = useState(tabOf(location.hash.slice(1)));
  const [month, setMonth] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [boardMonth, setBoardMonth] = useState('');
  const [boardList, setBoardList] = useState(cached?.board?.month || []);
  const [clock, setClock] = useState(clockText());
  const [seen, setSeenState] = useState(getSeen);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const [myStats, setMyStats] = useState(false);
  const [account, setAccount] = useState(false);
  const [rank, setRank] = useState('');  // 내 직위 (SQL을 아직 안 돌렸으면 빈 값)
  useEffect(() => { if (data) call('my_rank', {}).then(setRank).catch(() => {}); }, [!!data]);
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!bell && !menu) return;
    const h = e => {
      if (e.target.closest('.popover, .bsheet, .sheet, #bell, .avatar')) return;
      setBell(false); setMenu(false);
    };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, [bell, menu]);
  const [reqSub, setReqSub] = useState('supply');  // 신청 화면: 비품 신청 / 지각비 면제 신청
  const [evNotice, setEvNotice] = useState([]);  // 오늘·내일 시작하는 일정(알림용)
  const [evSeen, setEvSeenState] = useState(() => getEvSeen());
  const [payNotice, setPayNotice] = useState([]);  // 내 납부가 확인됐다는 알림
  const [presence, setPresence] = useState([]);  // 오늘 입장·퇴장한 다른 구성원
  const [seenReady, setSeenReady] = useState(false);  // 서버에 저장된 '읽음' 표시를 받아온 뒤에 true
  const [schedGo, setSchedGo] = useState({day: '', n: 0});
  const [adminGo, setAdminGo] = useState({sec: '', n: 0});  // 알림에서 관리 탭의 특정 항목으로 바로 이동
  const busy = useRef(false);
  const year = useRef('');  // 화면에서 보고 있는 연도 (빈 값이면 올해)
  const boardMonthRef = useRef('');

  useEffect(() => { const id = setInterval(() => setClock(clockText()), 500); return () => clearInterval(id); }, []);
  useEffect(() => {  // 새로고침해도 보던 탭이 유지되도록 주소 끝에 남깁니다.
    history.replaceState(null, '', tab === 'records' ? location.pathname + location.search : '#' + tab);
  }, [tab]);

  const showBoardMonth = useCallback(async m => {
    boardMonthRef.current = m;
    setBoardMonth(m);
    const done = wait('불러오는 중…');
    try {
      const list = await call('month', {month: m});
      if (boardMonthRef.current === m) setBoardList(list);
    } catch (e) {
      alert(e.message);
    }
    done();
  }, [wait]);

  const render = useCallback(s => {
    setData(s);
    if (s.year === s.today.slice(0, 4)) setHome(homeOf(s));  // 지난해를 보는 중에는 오늘 상태를 바꾸지 않습니다.
    setMonth(m => chooseMonth(s, m));
    if (s.board) {
      const keep = boardMonthRef.current || s.board.months[0];
      const next = s.board.months.includes(keep) ? keep : s.board.months[0];
      boardMonthRef.current = next;
      setBoardMonth(next);
      if (next === s.board.months[0]) setBoardList(s.board.month);
      else showBoardMonth(next);
    }
  }, [showBoardMonth]);

  const loadPresence = useCallback(() => {
    call('presence_notice', {}).then(setPresence).catch(() => setPresence([]));
    call('my_pay_notice', {}).then(setPayNotice).catch(() => setPayNotice([]));
  }, []);  // SQL을 아직 안 돌렸어도 앱은 그대로 동작
  useEffect(() => {  // 열어 둔 동안 2분마다, 그리고 다시 앱으로 돌아왔을 때 새로 받아옵니다.
    if (screen !== 'main') return;
    const tick = () => { if (!document.hidden) loadPresence(); };
    const id = setInterval(tick, 120000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [screen, loadPresence]);

  // 알림 '읽음' 표시는 서버에 저장합니다. (브라우저 캐시를 지워도 다시 뜨지 않게)
  const saveSeen = useCallback(patch => { call('set_my_seen', {supply: patch.supply || null, events: patch.events || null}).catch(() => {}); }, []);
  const syncSeen = useCallback(async () => {
    try {
      const r = await call('my_seen', {});
      const ls = getSeen(), le = getEvSeen(), ss = r.supply, se = r.events || {};
      const supply = ss ? {...(ls || {}), ...ss} : ls;  // 서버 값이 우선
      const events = {...le, ...se};
      if (supply) { setSeen(supply); setSeenState(supply); }
      setEvSeen(events); setEvSeenState(events);
      const diff = (a, b) => Object.fromEntries(Object.entries(a || {}).filter(([k, v]) => (b || {})[k] !== v));  // 이 브라우저에만 있던 표시는 서버로 옮깁니다.
      const ps = diff(supply, ss), pe = diff(events, se);
      if (Object.keys(ps).length || Object.keys(pe).length) saveSeen({supply: Object.keys(ps).length ? ps : null, events: Object.keys(pe).length ? pe : null});
    } catch {}  // 아직 SQL을 안 돌렸어도 예전처럼 이 브라우저에서만 동작합니다.
    setSeenReady(true);
  }, [saveSeen]);

  // quiet: 가운데 대기 화면 없이 불러오기
  const load = useCallback(async quiet => {
    if (!getSession()) return setScreen(x => (x === 'main' ? 'login' : x));
    const done = quiet ? () => {} : wait('불러오는 중…');
    setReady(false);  // 새 내용을 받기 전에는 출석을 누르지 않게 함
    try {
      const s = await call('state', {year: year.current});
      if (!getSession()) return;
      render(s);
      setScreen(x => (x === 'newpw' ? x : 'main'));  // 새 비밀번호를 정하는 중이면 그대로 둡니다.
      setReady(true);
      if (s.year === s.today.slice(0, 4)) saveView(s);
      setEvSeenState(getEvSeen()); call('event_notice', {}).then(setEvNotice).catch(() => setEvNotice([]));  // 일정 SQL을 아직 안 돌렸어도 앱은 그대로 동작
      syncSeen();
      loadPresence();
    } catch (e) {
      setInfo(e.message);
      if (e.loggedOut) {
        saveView(null);
        setScreen(x => (x === 'newpw' ? x : 'login'));
      } else setReady(true);
    } finally {
      done();
    }
  }, [wait, render, syncSeen, loadPresence]);

  useEffect(() => {
    load();
    const onVisible = () => { if (!document.hidden && !busy.current) load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // 기다리는 표시를 띄우고 작업을 실행합니다. 실패하면 알림을 띄웁니다.
  const submit = useCallback(async (text, task) => {
    if (busy.current) return false;
    busy.current = true;
    const done = wait(text);
    let failed;
    try { await task(); } catch (e) { failed = e; }
    done();
    busy.current = false;
    if (failed) alert(/멀리|떨어|반경|거리/.test(failed.message) ? '연구실과 거리가 떨어져 있어요.' : failed.message);
    return !failed;
  }, [wait]);

  // 학교 메일은 @catholic.ac.kr 을 생략하고 아이디 부분만 써도 됩니다.
  const fullEmail = async input => {
    const e = input.trim().toLowerCase();
    if (e.includes('@')) return e;
    const domain = await call('signup_domain');
    if (!domain) throw new Error('이메일 주소 전체를 입력해 주세요.');
    return e + '@' + domain;
  };

  const login = (email, password) => submit('로그인 중…', async () => {
    await signIn(await fullEmail(email), password);
    setInfo('');
    await load(true);  // 내용이 나올 때까지 '로그인 중' 표시를 유지
  });

  const join = ({name, email, password, confirm, rank}) => submit('가입 중…', async () => {
    if (password !== confirm) throw new Error('비밀번호가 서로 다릅니다.');
    const domain = await call('signup_domain');
    if (domain && !email.toLowerCase().endsWith('@' + domain)) throw new Error(`가입은 @${domain} 이메일로만 할 수 있어요.`);
    await signUp({name, email: email.toLowerCase(), password, rank});
    setSentTo(email.toLowerCase());
    setInfo('');
    setScreen('sent');
  });

  const forgot = email => submit('메일 보내는 중…', async () => {
    await sendRecovery(await fullEmail(email));
    setScreen('login');
    setInfo('이메일이 가입돼 있다면 재설정 메일을 보냈어요. 메일의 링크를 눌러 주세요.');
  });

  const newPassword = (password, confirm) => submit('저장 중…', async () => {
    if (password !== confirm) throw new Error('비밀번호가 서로 다릅니다.');
    await setNewPassword(password);
    setScreen('main');
    setInfo('비밀번호를 바꿨어요.');
    await load(true);
  });

  const logout = () => {
    setTab('records');
    setPicked(new Set());
    signOut();
    year.current = '';
    setMonth('');
    setInfo('');
    setScreen('login');
  };

  const go = async () => {
    if (busy.current) return;
    busy.current = true;
    setReady(false);
    const op = home?.night ? 'overtime' : 'checkin';
    let done = wait('위치 확인 중…'), failed;
    try {
      const where = await position();
      done();
      done = wait(op === 'overtime' ? '적립 중…' : '출석 처리 중…');
      await call(op, where);
    } catch (e) {
      failed = e;
      setReady(true);
    }
    done();
    if (failed) alert(/멀리|떨어|반경|거리/.test(failed.message) ? '연구실과 거리가 떨어져 있어요.' : failed.message);
    busy.current = false;
    year.current = '';
    setMonth('');
    load();
  };

  const send = days => submit('요청 보내는 중…', async () => {
    try {
      await call('pay', {days});
      setPicked(new Set());
    } finally {
      await load();
    }
  });

  // 비품 등 서버 작업을 실행하고 화면을 새로 불러옵니다. 성공하면 true.
  const run = (text, op, body) => submit(text, async () => {
    await call(op, body);
    await load(true);
  });

  const changeMonth = m => {
    if (m.slice(0, 4) === data.year) return setMonth(m);
    year.current = m.slice(0, 4);  // 다른 해는 그때 받아옵니다.
    setMonth(m);
    load();
  };


  // 상단 알림: 내 비품의 처리 결과 + (관리자) 처리할 일
  const markSeen = useCallback(list => {
    const next = {...(getSeen() || {})}, patch = {};
    list.forEach(x => { next[x.id] = x.status; patch[x.id] = x.status; });
    setSeen(next);
    setSeenState(next);
    saveSeen({supply: patch});
  }, [saveSeen]);
  useEffect(() => {  // 처음 쓰는 브라우저에서는 지난 일을 알림으로 띄우지 않고 현재 상태만 기록합니다.
    if (data?.supplies && seenReady && seen === null) markSeen([...data.supplies, ...(data.leaves || []).map(l => ({id: 'L' + l.id, status: l.status}))]);
  }, [data, seen, seenReady, markSeen]);
  const nowHM = clock.slice(0, 5);
  // 알림 목록. read: 이미 읽음 / todo: 관리자가 처리할 일 / mark: 종을 열면 읽음으로 저장할 내용
  const notices = useMemo(() => {
    if (!data || !seen) return [];
    const out = [];
    const verb = {승인: '승인됐어요', 반려: '반려됐어요', 구매완료: '구매가 끝났어요. 받으면 "수령했어요"를 눌러 주세요'};
    (data.supplies || []).filter(x => verb[x.status] && seen[x.id] !== x.status).forEach(x => out.push({
      key: 's' + x.id + x.status, icon: 'box',
      text: `비품 '${x.item}' ${verb[x.status]}${x.status === '반려' && x.note ? ` (${x.note})` : ''}`,
      mark: {supply: [{id: x.id, status: x.status}]},
      onOpen: () => { setReqSub('supply'); setTab('supply'); }
    }));
    (data.leaves || []).filter(l => (l.status === '승인' || l.status === '반려') && seen['L' + l.id] !== l.status).forEach(l => out.push({
      key: 'l' + l.id + l.status, icon: 'leave',
      text: `면제 신청(${l.from === l.to ? l.from.slice(5) : l.from.slice(5) + '~' + l.to.slice(5)})이 ${l.status === '승인' ? '승인됐어요' : '반려됐어요'}${l.status === '반려' && l.note ? ` (${l.note})` : ''}`,
      mark: {supply: [{id: 'L' + l.id, status: l.status}]},
      onOpen: () => { setReqSub('leave'); setTab('supply'); }
    }));
    if (data.admin && data.todo?.leave > 0) out.push({key: 'tl', todo: true, icon: 'leave', text: `처리할 면제 신청 ${data.todo.leave}건`, onOpen: () => { setAdminGo(g => ({sec: 'leave', n: g.n + 1})); setTab('admin'); }});
    if (data.admin && data.todo?.supply > 0) out.push({key: 'ts', todo: true, icon: 'box', text: `처리할 비품 요청 ${data.todo.supply}건`, onOpen: () => { setAdminGo(g => ({sec: 'supply', n: g.n + 1})); setTab('admin'); }});
    if (data.admin && data.todo?.pay > 0) out.push({key: 'tp', todo: true, icon: 'pay', text: `납부 확인 대기 ${data.todo.pay}건`, onOpen: () => { setAdminGo(g => ({sec: 'pay', n: g.n + 1})); setTab('admin'); }});
    // 일정 알림: 일정을 등록할 때 고른 시점(하루 전·당일·1시간 전)에 떠요.
    const nowMin = Number(nowHM.slice(0, 2)) * 60 + Number(nowHM.slice(3, 5));
    const tomorrow = new Date(new Date(data.today + 'T00:00:00').getTime() + 864e5).toLocaleDateString('en-CA');
    evNotice.forEach(e => {
      const t = e.time ? Number(e.time.slice(0, 2)) * 60 + Number(e.time.slice(3, 5)) : null;
      const toNext = e.from === data.today ? (t === null ? null : t - nowMin) : e.from === tomorrow && t !== null ? 1440 + t - nowMin : null;  // 시작까지 남은 분
      const rules = [
        ['min', e.remind_min && toNext !== null && toNext > 0 && toNext <= e.remind_min, `'${e.title}' 일정이 ${toNext > 59 ? `${Math.floor(toNext / 60)}시간 ${toNext % 60 ? toNext % 60 + '분 ' : ''}` : `${toNext}분 `}뒤에 시작해요 (${e.time})`],
        ['same_day', e.from === data.today, `오늘 '${e.title}' 일정이 있어요${e.time ? ` (${e.time})` : ''}`],
        ['day_before', e.from === tomorrow || (e.from === data.today && (t === null || nowMin < t)), e.from === tomorrow ? `내일 '${e.title}' 일정이 있어요${e.time ? ` (${e.time})` : ''}` : `오늘 '${e.title}' 일정이 있어요${e.time ? ` (${e.time})` : ''}`]
      ].filter(([k, active]) => active && (k === 'min' ? !!e.remind_min : e.remind.includes(k)));
      const hit = rules.find(([k]) => evSeen[e.id + ':' + k] !== e.from) || rules[0];
      if (!hit) return;
      const key = e.id + ':' + hit[0];
      out.push({key: 'ev' + key, icon: 'calendar', text: hit[2], read: evSeen[key] === e.from, mark: {events: {[key]: e.from}},
        onOpen: () => { setSchedGo(g => ({day: e.from, n: g.n + 1})); setTab('schedule'); }});
    });
    // 내 지각비 납부가 확인됐어요 (확인한 뒤 3일 동안)
    payNotice.forEach(p => out.push({key: 'pn' + p.key + p.at, icon: 'pay', text: `지각비 납부가 확인됐어요 (${won(p.amount)})`,
      read: evSeen[p.key] === p.at, mark: {events: {[p.key]: p.at}}, onOpen: () => openTab('pay')}));
    // 연구실 입장·퇴장: 오늘 것만. 같은 사람이 다시 누르면(시각이 바뀌면) 새 알림으로 떠요.
    presence.forEach(p => out.push({key: 'pr' + p.key + p.at, icon: 'users',
      text: `${p.name} 님이 연구실${p.kind === 'in' ? '에 입장' : '에서 퇴장'}했어요 (${p.at})`,
      read: evSeen[p.key] === p.at, mark: {events: {[p.key]: p.at}}, onOpen: () => setTab('board')}));
    return out;
  }, [data, seen, evNotice, evSeen, presence, payNotice, nowHM]);

  // 종을 열면 새 알림은 모두 읽음으로 저장하고, 이번에 읽은 것은 '새 알림'으로 보여 줍니다.
  const [kept, setKept] = useState([]);
  const toggleBell = () => {
    setMenu(false);
    if (bell) return setBell(false);
    const fresh = notices.filter(n => !n.read && !n.todo);
    setKept(fresh);
    const sup = fresh.flatMap(n => n.mark?.supply || []);
    const ev = Object.assign({}, ...fresh.map(n => n.mark?.events || {}));
    if (sup.length) markSeen(sup);
    if (Object.keys(ev).length) { const next = {...getEvSeen(), ...ev}; setEvSeen(next); setEvSeenState(next); saveSeen({events: ev}); }
    setBell(true);
  };
  const noticeList = useMemo(() => {
    const fresh = new Set(kept.map(n => n.key));
    const base = [...notices, ...kept.filter(k => !notices.some(n => n.key === k.key))];
    return base.map(n => ({...n, fresh: !n.todo && (!n.read || fresh.has(n.key))}));
  }, [notices, kept]);
  const unreadCount = notices.filter(n => !n.read && !n.todo).length;
  const todoCount = notices.filter(n => n.todo).length;

  const rec = home?.rec;
  const night = !!home?.night;
  const goDisabled = !ready || !data || (!night && !!rec);
  const shown = tab === 'admin' && !data?.admin ? 'records' : tab;  // 관리자가 아니면 관리 탭을 보여주지 않음
  const picks = data ? new Set([...picked].filter(d => data.unpaid.some(r => r.day === d))) : picked;

  const dateLabel = data ? new Date(data.today + 'T00:00:00').toLocaleDateString('ko-KR', {month: 'long', day: 'numeric', weekday: 'long'}) : '';
  // 휴대폰 뒤로가기: 열린 창 → 다른 탭 → 홈 순서로 닫고, 홈에서는 한 번 더 눌러야 종료
  useEffect(() => { let t; setBackHint(() => { setHint(true); clearTimeout(t); t = setTimeout(() => setHint(false), 2000); }); return () => clearTimeout(t); }, []);
  useBack(bell, () => setBell(false));
  useBack(menu, () => setMenu(false));
  useBack(myStats, () => setMyStats(false));
  useBack(screen === 'main' && shown !== 'records', () => { setAdminGo({sec: '', n: 0}); setTab('records'); window.scrollTo(0, 0); });
  useBack(screen !== 'main' && screen !== 'login', () => { setScreen('login'); setInfo(''); });
  const openTab = id => { setAdminGo({sec: '', n: 0}); setBell(false); setMenu(false); setTab(id); window.scrollTo(0, 0); };
  const mainScreen = screen === 'main' && data;

  return (
    <>
      {hint && <div className="toast" role="status">한 번 더 누르면 종료돼요</div>}
      {mainScreen ? (
        <>
          <header className="topbar">
            <div className="brand"><Logo size={30} />CUK CVLab</div>
            <div className="actions">
              <Notices items={noticeList} count={unreadCount} dot={todoCount > 0} open={bell} onToggle={toggleBell} />
              <button type="button" className="iconbtn avatar" aria-label="내 정보" onClick={() => { setBell(false); setMenu(m => !m); }}>{data.name.slice(0, 1)}</button>
            </div>
          </header>
          {menu && (
            <>
              <div className="scrim" onClick={() => setMenu(false)} />
              <div className="bsheet" id="menu" role="dialog" aria-label="내 정보">
                <div className="grab" />
                <div className="profile">
                  <span className="bigavatar">{data.name.slice(0, 1)}</span>
                  <div><b>{data.name}</b><span className="role">{rank ? rankName(rank) + ' · ' : ''}{data.admin ? '관리자' : '구성원'}</span></div>
                </div>
                <div className="rows">
                  <button type="button" id="accountBtn" className="row2" onClick={() => { setMenu(false); setAccount(true); }}>
                    <Icon name="edit" size={22} /><span>내 정보 수정</span><Icon name="chevron" size={18} />
                  </button>
                  <button type="button" id="myStatsBtn" className="row2" onClick={() => { setMenu(false); setMyStats(true); }}>
                    <Icon name="chart" size={22} /><span>출석 통계</span><Icon name="chevron" size={18} />
                  </button>
                  <button type="button" id="payBtn" className="row2" onClick={() => openTab('pay')}>
                    <Icon name="pay" size={22} /><span>지각비 납부</span>
                    {data.unpaid.length > 0 && <em className="pill">{data.unpaid.length}</em>}<Icon name="chevron" size={18} />
                  </button>
                  <button type="button" id="supplyBtn" className="row2" onClick={() => { setReqSub('supply'); openTab('supply'); }}>
                    <Icon name="request" size={22} /><span>비품 신청</span><Icon name="chevron" size={18} />
                  </button>
                  <button type="button" id="leaveBtn" className="row2" onClick={() => { setReqSub('leave'); openTab('supply'); }}>
                    <Icon name="leave" size={22} /><span>지각비 면제 신청</span><Icon name="chevron" size={18} />
                  </button>
                  <button type="button" id="out" className="row2 danger" onClick={logout}>
                    <Icon name="logout" size={22} /><span>로그아웃</span>
                  </button>
                </div>
              </div>
            </>
          )}
          {myStats && <MyStats onClose={() => setMyStats(false)} />}
          {account && <Account onClose={() => setAccount(false)} onChanged={() => load(true)} onLeft={() => { setAccount(false); logout(); setInfo('탈퇴했어요. 그동안 고마웠어요.'); }} />}
          <section id="main">
            {shown === 'records' && (
              <>
                <div className="hero">
                  <div className="date">{dateLabel}</div>
                  <p id="info">{`${data.name} 님` + (rank ? ` (${rankName(rank)})` : '') + (home?.workday === false ? ' · 오늘은 휴일이에요' : '')}</p>
                  <div id="clock">{clock}</div>
                  <p id="today">{home ? todayText(home) : ''}</p>
                  <button id="go" disabled={goDisabled} onClick={go}>
                    {night ? '야근시간 적립' : rec ? '출석 완료' : '출석하기'}
                    {!night && rec && <small>{`${rec.at} 출석 · 지각비 ${rec.waived ? '면제' : won(rec.fee)}`}</small>}
                  </button>
                </div>
                {data.unpaid.length > 0 && (
                  <button type="button" className="banner" onClick={() => openTab('pay')}>
                    <div>납부할 지각비 <b>{won(total(data.unpaid))}</b><span>{data.unpaid.length}건 · 눌러서 납부하기</span></div>
                    <Icon name="chevron" />
                  </button>
                )}
                <Records data={data} month={month || chooseMonth(data, '')} onMonth={changeMonth} />
              </>
            )}
            {shown !== 'records' && shown !== 'admin' && (
              <PageTitle onBack={PERSONAL.includes(shown) ? () => openTab('records') : null}>
                {shown === 'supply' ? (reqSub === 'leave' ? '지각비 면제 신청' : '비품 신청') : TITLES[shown]}
              </PageTitle>
            )}
            {shown === 'pay' && <Pay data={data} picked={picks} setPicked={setPicked} onSend={send} />}
            {shown === 'schedule' && <Schedule today={data.today} go={schedGo} />}
            {shown === 'board' && data.board && <Board data={data} month={boardMonth} list={boardList} onMonth={showBoardMonth} />}
            {shown === 'supply' && (reqSub === 'supply' ? <Supply data={data} run={run} /> : <Leave data={data} run={run} />)}
            {shown === 'ledger' && <Ledger data={data} />}
            {shown === 'admin' && <Admin go={adminGo} today={data.today} onChanged={() => load(true)} />}
          </section>
          <nav className="bottombar" role="tablist">
            {TABS.filter(([id]) => !PERSONAL.includes(id) && (id !== 'admin' || data.admin)).map(([id, text, tid, icon]) => (
              <button key={id} type="button" role="tab" id={tid} aria-selected={shown === id} onClick={() => openTab(id)}>
                <Icon name={icon} size={24} />{text}
              </button>
            ))}
          </nav>
        </>
      ) : (
        <>
          <div className="authbrand"><Logo size={64} /><h2>CUK CVLab</h2><p>가톨릭대학교 Computer Vision 연구실</p></div>
          <p id="info" className="authinfo">{info}</p>
          <div className="authcard">
            {screen === 'login' && <LoginForm onLogin={login} onJoin={() => { setScreen('join'); setInfo(''); }} onForgot={() => { setScreen('forgot'); setInfo(''); }} />}
            {screen === 'join' && <JoinForm onJoin={join} onBack={() => { setScreen('login'); setInfo(''); }} />}
            {screen === 'sent' && <SentNotice email={sentTo} onBack={() => setScreen('login')} />}
            {screen === 'forgot' && <ForgotForm onSend={forgot} onBack={() => { setScreen('login'); setInfo(''); }} />}
            {screen === 'newpw' && <NewPasswordForm onSave={newPassword} />}
          </div>
        </>
      )}
    </>
  );
}
