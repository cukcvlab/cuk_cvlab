import {useCallback, useEffect, useRef, useState} from 'react';
import {call} from './api';
import {position} from './geo';
import {getSession, setSession, lastView, saveView} from './session';
import {chooseMonth, homeOf, todayText, won} from './format';
import {useWait} from './Wait';
import {LoginForm, JoinForm} from './components/Auth';
import Records from './components/Records';
import Pay from './components/Pay';
import Board from './components/Board';
import Supply from './components/Supply';
import Admin from './components/Admin';

const TABS = [['records', '출석 내역', 'tabRecords'], ['pay', '납부', 'tabPay'], ['board', '출석현황', 'tabBoard'], ['supply', '비품', 'tabSupply'], ['admin', '관리', 'tabAdmin']];
const tabOf = hash => (TABS.some(t => t[0] === hash) ? hash : 'records');
const cached = lastView();
const clockText = () => new Date().toTimeString().slice(0, 8);

export default function App() {
  const wait = useWait();
  const [screen, setScreen] = useState(getSession() ? 'main' : 'login');  // login | join | main
  const [data, setData] = useState(cached);
  const [home, setHome] = useState(cached && homeOf(cached));  // 오늘 상태 (지난해를 보는 중에는 바꾸지 않음)
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState('');
  const [tab, setTab] = useState(tabOf(location.hash.slice(1)));
  const [month, setMonth] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [boardMonth, setBoardMonth] = useState('');
  const [boardList, setBoardList] = useState(cached?.board?.month || []);
  const [loginName, setLoginName] = useState('');
  const [clock, setClock] = useState(clockText());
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

  // quiet: 가운데 대기 화면 없이 불러오기
  const load = useCallback(async quiet => {
    if (!getSession()) return setScreen(x => (x === 'join' ? x : 'login'));
    const done = quiet ? () => {} : wait('불러오는 중…');
    setReady(false);  // 새 내용을 받기 전에는 출석을 누르지 않게 함
    try {
      const s = await call('state', {year: year.current});
      if (!getSession()) return;
      render(s);
      setScreen('main');
      setReady(true);
      if (s.year === s.today.slice(0, 4)) saveView(s);
    } catch (e) {
      setInfo(e.message);
      if (e.loggedOut) {
        saveView(null);
        setScreen('login');
      } else setReady(true);
    } finally {
      done();
    }
  }, [wait, render]);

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
    if (failed) alert(failed.message);
    return !failed;
  }, [wait]);

  const login = (name, password) => submit('로그인 중…', async () => {
    const r = await call('login', {name, password});
    if (r.first) throw new Error('아직 가입하지 않았습니다. 가입하기를 눌러 주세요.');
    setSession({name: r.name, token: r.token});
    setInfo('');
    await load(true);  // 내용이 나올 때까지 '로그인 중' 표시를 유지
  });

  const join = (name, password, confirm) => submit('가입 중…', async () => {
    if (confirm !== password) throw new Error('비밀번호가 서로 다릅니다.');
    try {
      await call('login', {name, password, confirm: password});
    } catch (err) {
      if (err.message.includes('틀렸')) throw new Error('이미 가입한 이름입니다. 로그인해 주세요.');
      throw err;
    }
    setScreen('login');
    setLoginName(name);
    setInfo('가입됐습니다. 로그인해 주세요.');
  });

  const logout = () => {
    setTab('records');
    setPicked(new Set());
    setSession(null);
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
    if (failed) alert(failed.message);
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

  const rec = home?.rec;
  const night = !!home?.night;
  const goDisabled = !ready || !data || (!night && !!rec);
  const shown = tab === 'admin' && !data?.admin ? 'records' : tab;  // 관리자가 아니면 관리 탭을 보여주지 않음
  const picks = data ? new Set([...picked].filter(d => data.unpaid.some(r => r.day === d))) : picked;

  return (
    <>
      <h2>연구실 출석체크</h2>
      <div id="clock">{clock}</div>
      <p id="info">{screen === 'main' && data ? `${data.name} 님` + (home?.workday === false ? '\n오늘은 휴일입니다' : '') : info}</p>
      {screen === 'login' && <LoginForm onLogin={login} onJoin={() => { setScreen('join'); setInfo(''); }} name={loginName} setName={setLoginName} />}
      {screen === 'join' && <JoinForm onJoin={join} onBack={() => { setScreen('login'); setInfo(''); }} />}
      {screen === 'main' && data && (
        <section id="main">
          <button id="go" disabled={goDisabled} onClick={go}>
            {night ? '야근시간 적립' : rec ? '출석 완료' : '출석하기'}
            {!night && rec && <small>{`${rec.at} 출석 · 지각비 ${rec.waived ? '면제' : won(rec.fee)}`}</small>}
          </button>
          <p id="today">{home ? todayText(home) : ''}</p>
          <div className="tabs" role="tablist">
            {TABS.filter(([id]) => id !== 'admin' || data.admin).map(([id, text, tid]) => (
              <button key={id} type="button" role="tab" id={tid} aria-selected={shown === id} onClick={() => setTab(id)}>{text}</button>
            ))}
          </div>
          {shown === 'records' && <Records data={data} month={month || chooseMonth(data, '')} onMonth={changeMonth} />}
          {shown === 'pay' && <Pay data={data} picked={picks} setPicked={setPicked} onSend={send} />}
          {shown === 'board' && data.board && <Board data={data} month={boardMonth} list={boardList} onMonth={showBoardMonth} />}
          {shown === 'supply' && <Supply data={data} run={run} />}
          {shown === 'admin' && <Admin onChanged={() => load(true)} />}
          <button id="out" onClick={logout}>로그아웃</button>
        </section>
      )}
    </>
  );
}
