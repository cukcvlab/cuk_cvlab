import {useEffect, useState} from 'react';
import Icon from './Icons';
import {call, changeEmail, checkPassword} from '../api';
import {useWait} from '../Wait';
import {useBack} from '../back';

// 내 정보 수정: 이름 · 이메일 · 탈퇴
export default function Account({onClose, onChanged, onLeft}) {
  const wait = useWait();
  const [me, setMe] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [leave, setLeave] = useState(false);
  const [pw, setPw] = useState('');
  useBack(true, () => (leave ? setLeave(false) : onClose()));

  useEffect(() => {
    call('my_account', {}).then(a => { setMe(a); setName(a.name); setEmail(a.email); }).catch(e => setMsg(e.message));
  }, []);

  const run = async (text, task) => {
    const done = wait(text);
    setMsg('');
    try { await task(); } catch (e) { setMsg(e.message); } finally { done(); }
  };

  const saveName = e => {
    e.preventDefault();
    run('저장 중…', async () => {
      await call('set_my_name', {name});
      setMe({...me, name: name.trim()});
      onChanged();
      setMsg('이름을 바꿨어요.');
    });
  };

  const saveEmail = e => {
    e.preventDefault();
    run('메일 보내는 중…', async () => {
      const to = email.trim().toLowerCase();
      const domain = await call('signup_domain');
      if (domain && !to.endsWith('@' + domain)) throw new Error(`@${domain} 이메일로만 바꿀 수 있어요.`);
      await changeEmail(to);
      setMsg(`${to}로 확인 메일을 보냈어요. 메일의 링크를 누르면 바뀌어요. 예전 주소로도 확인 메일이 가면 그 링크도 눌러 주세요.`);
    });
  };

  const doLeave = e => {
    e.preventDefault();
    run('탈퇴 처리 중…', async () => {
      await checkPassword(me.email, pw);  // 비밀번호가 맞는지 확인
      await call('withdraw_me', {});
      onLeft();
    });
  };

  return (
    <div className="formpage" role="dialog" aria-label="내 정보 수정" id="account">
      <div className="fhead">
        <button type="button" className="ico" id="accClose" aria-label="닫기" onClick={onClose}><Icon name="close" size={22} /></button>
        <b>내 정보 수정</b>
        <span style={{width: 40}} />
      </div>

      {!me ? <p className="small" style={{padding: 20}}>{msg || '불러오는 중…'}</p> : (
        <>
          <form className="fcard accform" onSubmit={saveName}>
            <label className="small">이름
              <input id="accName" maxLength={30} required value={name} onChange={e => setName(e.target.value)} />
            </label>
            <button className="primary" id="accNameSave" disabled={!name.trim() || name.trim() === me.name}>이름 저장</button>
          </form>

          <form className="fcard accform" onSubmit={saveEmail}>
            <label className="small">이메일
              <input id="accEmail" type="email" required value={email} onChange={e => setEmail(e.target.value)} />
            </label>
            <button className="primary" id="accEmailSave" disabled={!email.trim() || email.trim().toLowerCase() === me.email.toLowerCase()}>인증 메일 보내기</button>
            <p className="small">새 주소로 확인 메일이 가요. 링크를 누르기 전까지는 지금 이메일로 로그인해요.</p>
          </form>

          {msg && <p id="accMsg" className="accmsg">{msg}</p>}

          <div className="fcard accform">
            <button type="button" id="accLeave" className="danger-btn" onClick={() => setLeave(true)}>탈퇴하기</button>
            {me.leave_block && <p className="small">{me.leave_block}</p>}
          </div>
        </>
      )}

      {leave && me && (
        <>
          <div className="scrim top" onClick={() => setLeave(false)} />
          <form className="bsheet top" role="dialog" aria-label="탈퇴" onSubmit={doLeave}>
            <div className="grab" />
            <h3 style={{margin: '4px 0 8px'}}>정말 탈퇴할까요?</h3>
            {me.leave_block ? (
              <>
                <p>{me.leave_block}</p>
                <button type="button" className="primary" onClick={() => setLeave(false)}>알겠어요</button>
              </>
            ) : (
              <>
                <p className="small">탈퇴하면 이 계정으로는 더 이상 로그인할 수 없어요. 이름과 이메일, 출석 위치 기록이 지워지고, 내가 앞으로 잡아 둔 일정도 사라져요. 출석과 지각비 기록은 이름 없이 남아요. 되돌릴 수 없어요.</p>
                <input id="accPw" type="password" autoComplete="current-password" required placeholder="비밀번호를 입력해 확인해요" value={pw} onChange={e => setPw(e.target.value)} />
                <button id="accLeaveGo" className="primary danger-fill" disabled={!pw}>탈퇴할게요</button>
                <button type="button" className="link" onClick={() => setLeave(false)}>취소</button>
              </>
            )}
          </form>
        </>
      )}
    </div>
  );
}
