import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { A } from './assets.js';
import './styles.css';
import './fx.css';

document.body.style.setProperty('--bg', `url(${A.airfield})`);

createRoot(document.getElementById('app')).render(<App />);
