import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Без StrictMode намеренно: его двойной монтаж в dev пересоздаёт WebGL-контекст,
// а нам незачем греть видеокарту лишним перепрошиванием буферов на старте.
createRoot(document.getElementById('root')!).render(<App />);