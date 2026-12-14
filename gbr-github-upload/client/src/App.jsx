import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { apiGet } from './api';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import WhatsAppButton from './components/WhatsAppButton';
import HomePage from './pages/HomePage';
import PackagesPage from './pages/PackagesPage';
import BookClassPage from './pages/BookClassPage';
import HowItWorksPage from './pages/HowItWorksPage';
import ContactPage from './pages/ContactPage';
import RegistrationSuccessPage from './pages/RegistrationSuccessPage';
import AdminLoginPage from './pages/AdminLoginPage';
import AdminDashboardPage from './pages/AdminDashboardPage';

export default function App() {
  const [bootstrap, setBootstrap] = useState({
    packages: [],
    settings: null,
    capabilities: { paynowConfigured: false, emailProvider: 'none' },
  });

  const loadBootstrap = async () => {
    try {
      const data = await apiGet('/api/public/bootstrap');
      setBootstrap(data);
    } catch {
      // Initial fallback
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  return (
    <BrowserRouter>
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Navbar settings={bootstrap.settings} />
        <main style={{ flex: 1 }}>
          <Routes>
            <Route path="/" element={<HomePage packages={bootstrap.packages} settings={bootstrap.settings} />} />
            <Route path="/packages" element={<PackagesPage packages={bootstrap.packages} settings={bootstrap.settings} />} />
            <Route
              path="/book"
              element={
                <BookClassPage
                  packages={bootstrap.packages}
                  settings={bootstrap.settings}
                  capabilities={bootstrap.capabilities}
                />
              }
            />
            <Route path="/how-it-works" element={<HowItWorksPage settings={bootstrap.settings} />} />
            <Route path="/contact" element={<ContactPage settings={bootstrap.settings} />} />
            <Route path="/registration-success" element={<RegistrationSuccessPage settings={bootstrap.settings} />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin" element={<AdminDashboardPage onPublicRefresh={loadBootstrap} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Footer settings={bootstrap.settings} />
        <WhatsAppButton settings={bootstrap.settings} />
      </div>
    </BrowserRouter>
  );
}
