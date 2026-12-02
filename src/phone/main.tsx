import { createRoot } from 'react-dom/client';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import { PhoneUploadPage } from './PhoneUploadPage';
import './upload.css';

createRoot(document.getElementById('phone-root')!).render(<PhoneUploadPage />);
