import {createContext, useCallback, useContext, useState} from 'react';

const WaitContext = createContext(null);

// 기다리는 동안 화면 가운데에 표시하고 터치를 막습니다.
// wait('문구')가 돌려주는 함수를 부르면 끝납니다.
export function WaitProvider({children}) {
  const [items, setItems] = useState([]);
  const wait = useCallback(text => {
    const item = {text};
    const done = () => {
      clearTimeout(limit);
      setItems(list => list.filter(x => x !== item));
    };
    const limit = setTimeout(done, 45000);  // 응답이 없어도 화면이 잠기지 않게
    setItems(list => [...list, item]);
    return done;
  }, []);
  return (
    <WaitContext.Provider value={wait}>
      {children}
      {items.length > 0 && <p id="wait" role="status">{items[items.length - 1].text}</p>}
    </WaitContext.Provider>
  );
}

export const useWait = () => useContext(WaitContext);
