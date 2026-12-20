import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppHostPage } from './shell/AppHostPage';
import { HomePage } from './shell/HomePage';
import { Layout } from './shell/Layout';
import { PwaUpdateBanner } from './shell/PwaUpdateBanner';
import { SettingsPage } from './shell/SettingsPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/apps/:appId" element={<AppHostPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <PwaUpdateBanner />
    </BrowserRouter>
  );
}
