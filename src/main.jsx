import {createRoot} from 'react-dom/client';
import App from './App';
import {WaitProvider} from './Wait';
import {installBack} from './back';
import './styles.css';

import {startLines} from './lines';

installBack();
startLines();

createRoot(document.getElementById('root')).render(
  <WaitProvider>
    <App />
  </WaitProvider>
);
