import { createRoot } from 'react-dom/client';
import CapsuleApp from './CapsuleApp';
import '../styles/global.css';

document.body.classList.add('transparent-window');

createRoot(document.getElementById('root')!).render(<CapsuleApp />);
