import { createRoot } from 'react-dom/client';
import '@fontsource/gloock/latin-400.css';
import '@xyflow/react/dist/base.css';
import './styles.css';
import { App } from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);
