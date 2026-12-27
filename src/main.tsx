import { PairHost } from './components/PairCouncils';
import { isCompanion } from './components/councilLink';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isCompanion() && location.hash==='#pair' ? <PairHost/> : <App />}
  </StrictMode>
);
