import {createRoot} from 'react-dom/client';
import App from './App';
import {WaitProvider} from './Wait';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <WaitProvider>
    <App />
  </WaitProvider>
);
