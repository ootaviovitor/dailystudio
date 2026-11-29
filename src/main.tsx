import {createRoot} from 'react-dom/client';
import { AuthGate } from './auth/AuthGate';
import './index.css';

createRoot(document.getElementById('root')!).render(<AuthGate />);
