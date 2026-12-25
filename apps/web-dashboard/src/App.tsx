// FinVault on the web is a marketing site (#165): the landing page at `/`
// and the in-browser demo at `/demo`. It has no sign-in and never calls the
// API; banking happens in the mobile app.

import React, { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ScreenLanding } from './screens/ScreenLanding';
import { DemoFrame } from './demo/DemoApp';
import { applyTheme, loadTheme, saveTheme, type ThemeConfig } from './theme';

export type { ThemeConfig };

function DemoPage({ theme, setTheme }: { theme: ThemeConfig; setTheme: (t: ThemeConfig) => void }) {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // On a phone the demo fills the screen; elsewhere it sits in a phone frame.
  if (size.w < 520) return <DemoFrame theme={theme} setTheme={setTheme} maxHeight={size.h} bare />;
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'var(--bg-grad, var(--bg))' }}>
      <DemoFrame theme={theme} setTheme={setTheme} maxHeight={size.h - 32} />
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState<ThemeConfig>(loadTheme);
  useEffect(() => { applyTheme(theme); saveTheme(theme); }, [theme]);

  return (
    <Routes>
      <Route path="/" element={<ScreenLanding theme={theme} setTheme={setTheme} />} />
      <Route path="/demo" element={<DemoPage theme={theme} setTheme={setTheme} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
