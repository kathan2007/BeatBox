import { APP_CONFIG } from '@beatbox/shared';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { ApiClientError } from '../lib/api';
import { useAuthStore } from '../stores/auth-store';
import { useGuestLibraryStore } from '../stores/guest-library-store';

export function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const setShowImportPrompt = useAuthStore((s) => s.setShowImportPrompt);
  const hasGuestData = useGuestLibraryStore((s) => s.hasGuestData);
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password);
      if (hasGuestData()) setShowImportPrompt(true);
      toast.success(`Welcome back to ${APP_CONFIG.name}!`);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not sign in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="rounded-card bg-elevated border border-border p-6 sm:p-8 space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold">Sign in to {APP_CONFIG.name}</h1>
          <p className="text-sm text-text-secondary mt-1">
            Sync your playlists, likes, and personalized mixes across devices.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-danger/15 border border-danger/40 text-xs text-danger">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-text-secondary mb-1">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-card border border-border text-sm text-text-primary"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="login-pw" className="block text-xs font-medium text-text-secondary mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="login-pw"
                type={showPw ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-card border border-border text-sm text-text-primary"
                placeholder="••••••••"
              />
              <button
                type="button"
                aria-label={showPw ? 'Hide password' : 'Show password'}
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        <p className="text-xs text-text-secondary text-center">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-accent hover:underline font-medium">
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const register = useAuthStore((s) => s.register);
  const setShowImportPrompt = useAuthStore((s) => s.setShowImportPrompt);
  const hasGuestData = useGuestLibraryStore((s) => s.hasGuestData);
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      await register(email.trim(), password, displayName.trim());
      if (hasGuestData()) setShowImportPrompt(true);
      toast.success('Account created!');
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="rounded-card bg-elevated border border-border p-6 sm:p-8 space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold">Create your {APP_CONFIG.name} account</h1>
          <p className="text-sm text-text-secondary mt-1">
            Free forever, ad-free, and synced everywhere.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-danger/15 border border-danger/40 text-xs text-danger">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-xs font-medium text-text-secondary mb-1">
              Display Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-card border border-border text-sm text-text-primary"
              placeholder="Alex"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-medium text-text-secondary mb-1">
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-card border border-border text-sm text-text-primary"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="reg-pw" className="block text-xs font-medium text-text-secondary mb-1">
              Password (min 8 characters)
            </label>
            <div className="relative">
              <input
                id="reg-pw"
                type={showPw ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-card border border-border text-sm text-text-primary"
                placeholder="••••••••"
              />
              <button
                type="button"
                aria-label={showPw ? 'Hide password' : 'Show password'}
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Creating account...' : 'Create Account'}
          </Button>
        </form>

        <p className="text-xs text-text-secondary text-center">
          Already have an account?{' '}
          <Link to="/login" className="text-accent hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
