import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import Landing from './pages/Landing/Landing';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Could not find root element to mount to');
const app = <Landing />;
// O HTML pré-renderizado já está no #root: hidrata em vez de redesenhar.
if (rootElement.hasChildNodes()) hydrateRoot(rootElement, app);
else createRoot(rootElement).render(app);
