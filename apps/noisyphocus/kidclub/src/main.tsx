import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import './index.css';
import { auth, db, analytics } from './lib/firebase';
import { UserProvider } from '@shared/hooks'
import App from './App';
import DevGate from './components/DevGate';
import { installClientErrorReporting } from './lib/clientErrors';
import { TenantProvider } from './contexts/TenantContext';

installClientErrorReporting();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
  .render(
    <React.StrictMode>
      <DevGate>
        <TenantProvider>
          <UserProvider auth={auth} db={db}>
            <App />
          </UserProvider>
        </TenantProvider>
      </DevGate>
    </React.StrictMode>
  );