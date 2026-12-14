import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { apiPost, setAdminToken } from '../api';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('mwanzaropafadzo@gmail.com');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiPost('/api/admin/login', { email, password });
      setAdminToken(res.token);
      navigate('/admin');
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 460 }}>
        <div className="card">
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <span className="brand-monogram" style={{ marginBottom: 10 }}>
              <Lock size={18} />
            </span>
            <h1 style={{ fontSize: '1.9rem', marginBottom: 4 }}>Administrator Login</h1>
            <p style={{ color: 'var(--grey-soft)', fontSize: '0.9rem', margin: 0 }}>
              Private GBR administration portal
            </p>
          </div>

          {error ? <div className="alert alert-danger">{error}</div> : null}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="admin-email">
                Administrator Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="admin-password">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: '100%' }}>
              {loading ? 'Signing In...' : 'Sign In to Dashboard'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
