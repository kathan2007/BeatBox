import { APP_CONFIG, type LibraryExportData } from '@beatbox/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Download, LogOut, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { apiRequest } from '../lib/api';
import { useAuthStore } from '../stores/auth-store';
import { usePlayerStore } from '../stores/player-store';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const updateSettings = useAuthStore((s) => s.updateSettings);
  const logout = useAuthStore((s) => s.logout);
  const logoutAll = useAuthStore((s) => s.logoutAll);
  const setAuth = useAuthStore((s) => s.setAuth);
  const autoContinue = usePlayerStore((s) => s.autoContinue);
  const setAutoContinue = usePlayerStore((s) => s.setAutoContinue);

  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const handleAutoContinueChange = async (nextVal: boolean) => {
    setAutoContinue(nextVal);
    if (user) {
      try {
        await updateSettings({ autoContinue: nextVal });
      } catch {
        toast.error('Failed to save setting');
      }
    }
  };

  const handleExport = async () => {
    if (!user) return;
    try {
      const data = await apiRequest<LibraryExportData>('/api/library/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `beatbox-library-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Library exported');
    } catch {
      toast.error('Export failed');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text) as LibraryExportData;
      const res = await apiRequest<{
        importedLikes: number;
        importedPlaylists: number;
      }>('/api/library/import', {
        method: 'POST',
        body: json,
      });
      queryClient.invalidateQueries({ queryKey: ['likes', user.id] });
      queryClient.invalidateQueries({ queryKey: ['playlists', user.id] });
      toast.success(
        `Imported ${res.importedLikes} likes and ${res.importedPlaylists} playlists`
      );
    } catch {
      toast.error('Invalid backup file or import failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleResetTaste = async () => {
    if (!user) return;
    try {
      await apiRequest('/api/me/taste/reset', { method: 'POST' });
      const me = await apiRequest<{ user: NonNullable<typeof user> }>('/api/me');
      useAuthStore.getState().setUser(me.user);
      queryClient.invalidateQueries({ queryKey: ['recommendations-home'] });
      toast.success('Taste profile reset');
    } catch {
      toast.error('Could not reset taste profile');
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await apiRequest('/api/me', { method: 'DELETE' });
      setAuth(null);
      setDeleteConfirmOpen(false);
      toast.success('Account deleted');
      navigate('/');
    } catch {
      toast.error('Failed to delete account');
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl sm:text-3xl font-extrabold">Settings</h1>

      <section className="rounded-card bg-elevated border border-border p-5 space-y-4">
        <h2 className="text-base font-bold">Playback &amp; Recommendations</h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Auto-continue same mood</p>
            <p className="text-xs text-text-secondary">
              Automatically queue matching vibe tracks when your queue runs low.
            </p>
          </div>
          <input
            type="checkbox"
            checked={user ? user.settings.autoContinue : autoContinue}
            onChange={(e) => handleAutoContinueChange(e.target.checked)}
            aria-label="Auto-continue same mood"
            className="w-5 h-5 accent-accent cursor-pointer"
          />
        </div>

        {user && (
          <div className="flex items-center justify-between gap-4 pt-3 border-t border-border/60">
            <div>
              <p className="text-sm font-medium">Show &ldquo;Why this song?&rdquo; hints</p>
              <p className="text-xs text-text-secondary">
                Display recommendation reasons on the Now Playing bar.
              </p>
            </div>
            <input
              type="checkbox"
              checked={user.settings.showWhyThisSong}
              onChange={(e) => updateSettings({ showWhyThisSong: e.target.checked })}
              aria-label="Show why this song hints"
              className="w-5 h-5 accent-accent cursor-pointer"
            />
          </div>
        )}
      </section>

      {user ? (
        <>
          <section className="rounded-card bg-elevated border border-border p-5 space-y-4">
            <h2 className="text-base font-bold">Library &amp; Taste Profile</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={handleExport}>
                <Download className="w-4 h-4" />
                Export Library JSON
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-4 h-4" />
                Import Library JSON
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
              <Button variant="secondary" size="sm" onClick={handleResetTaste}>
                <RotateCcw className="w-4 h-4" />
                Reset Taste Profile
              </Button>
            </div>
          </section>

          <section className="rounded-card bg-elevated border border-border p-5 space-y-4">
            <h2 className="text-base font-bold">Account</h2>
            <p className="text-xs text-text-secondary">
              Signed in as <strong className="text-text-primary">{user.email}</strong>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={logout}>
                <LogOut className="w-4 h-4" />
                Sign Out
              </Button>
              <Button variant="secondary" size="sm" onClick={logoutAll}>
                Sign Out Everywhere
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDeleteConfirmOpen(true)}
              >
                <Trash2 className="w-4 h-4" />
                Delete Account
              </Button>
            </div>
          </section>
        </>
      ) : (
        <section className="rounded-card bg-elevated border border-border p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold">Sync across devices</h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Sign in to back up your playlists, likes, and personalized recommendations.
            </p>
          </div>
          <Link to="/login">
            <Button size="sm">Sign In</Button>
          </Link>
        </section>
      )}

      <section className="rounded-card bg-elevated border border-border p-5 text-xs text-text-secondary space-y-1.5">
        <p className="font-semibold text-text-primary">
          {APP_CONFIG.name} • {APP_CONFIG.poweredByText}
        </p>
        <p>
          Playback runs strictly through the official YouTube IFrame Player API.{' '}
          <a
            href={APP_CONFIG.youtubeTosUrl}
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-text-primary"
          >
            YouTube Terms of Service
          </a>{' '}
          •{' '}
          <a
            href={APP_CONFIG.googlePrivacyUrl}
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-text-primary"
          >
            Google Privacy Policy
          </a>
        </p>
      </section>

      <Modal
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete your account?"
      >
        <p className="text-sm text-text-secondary mb-4">
          This permanently deletes your account, playlists, likes, listening history, and taste profile.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteConfirmOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDeleteAccount}>
            Permanently Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
