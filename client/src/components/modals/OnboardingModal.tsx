import { MOOD_THEMES, type TrackLanguage } from '@beatbox/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Sparkles } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { apiRequest } from '../../lib/api';
import { useAuthStore } from '../../stores/auth-store';
import { Button } from '../ui/Button';
import { Chip } from '../ui/ChipTabs';
import { Modal } from '../ui/Modal';

const LANGUAGE_OPTIONS: Array<{ id: TrackLanguage; label: string }> = [
  { id: 'hi', label: 'Hindi / Bollywood' },
  { id: 'pa', label: 'Punjabi' },
  { id: 'en', label: 'English' },
  { id: 'gu', label: 'Gujarati' },
];

const POPULAR_ARTISTS = [
  'Arijit Singh',
  'Pritam',
  'Diljit Dosanjh',
  'Shreya Ghoshal',
  'A.R. Rahman',
  'Badshah',
  'Atif Aslam',
  'AP Dhillon',
];

export function OnboardingModal() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const queryClient = useQueryClient();

  const [languages, setLanguages] = useState<TrackLanguage[]>(['hi', 'en']);
  const [moods, setMoods] = useState<string[]>(['romantic']);
  const [artists, setArtists] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const open = Boolean(user && user.onboardingDone === false);
  if (!open) return null;

  const toggleLang = (lang: TrackLanguage) => {
    setLanguages((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang]
    );
  };

  const toggleMood = (mood: string) => {
    setMoods((prev) =>
      prev.includes(mood) ? prev.filter((m) => m !== mood) : [...prev, mood]
    );
  };

  const toggleArtist = (artist: string) => {
    setArtists((prev) =>
      prev.includes(artist) ? prev.filter((a) => a !== artist) : [...prev, artist]
    );
  };

  const handleSave = async () => {
    if (moods.length < 2) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ user: NonNullable<typeof user> }>(
        '/api/me/onboarding',
        {
          method: 'POST',
          body: { languages, moods, artists },
        }
      );
      setUser(res.user);
      queryClient.invalidateQueries({ queryKey: ['recommendations-home'] });
      toast.success('Your BeatBox vibe is personalized!');
    } catch {
      toast.error('Could not save your preferences');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {}}
      title="Personalize your BeatBox"
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">
            1. Preferred Languages
          </p>
          <div className="flex flex-wrap gap-2">
            {LANGUAGE_OPTIONS.map((lang) => (
              <Chip
                key={lang.id}
                label={lang.label}
                selected={languages.includes(lang.id)}
                onClick={() => toggleLang(lang.id)}
              />
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">
            2. Pick 2+ Moods ({moods.length}/2 min)
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.values(MOOD_THEMES).map((m) => {
              const active = moods.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMood(m.id)}
                  style={{ borderColor: active ? m.color : undefined }}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-card border text-left transition-all ${
                    active
                      ? 'bg-card border-2 text-text-primary'
                      : 'bg-card/50 border-border text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <span className="text-sm font-semibold">{m.label}</span>
                  {active && <Check className="w-4 h-4 text-accent shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">
            3. Favorite Artists (Optional)
          </p>
          <div className="flex flex-wrap gap-2">
            {POPULAR_ARTISTS.map((artist) => (
              <Chip
                key={artist}
                label={artist}
                selected={artists.includes(artist)}
                onClick={() => toggleArtist(artist)}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button onClick={handleSave} disabled={moods.length < 2 || submitting}>
            <Sparkles className="w-4 h-4" />
            {submitting ? 'Saving...' : 'Start Listening'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
