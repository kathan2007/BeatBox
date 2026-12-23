import type { MoodId, Track } from '@beatbox/shared';
import {
  ExternalLink,
  ListEnd,
  ListPlus,
  Play,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../../lib/api';
import { usePlayerStore } from '../../stores/player-store';
import { Modal } from './Modal';

interface TrackContextMenuProps {
  track: Track | null;
  onClose: () => void;
  onAddToPlaylist: (track: Track) => void;
}

export function TrackContextMenu({
  track,
  onClose,
  onAddToPlaylist,
}: TrackContextMenuProps) {
  const navigate = useNavigate();
  const playNext = usePlayerStore((s) => s.playNext);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const playTracks = usePlayerStore((s) => s.playTracks);

  if (!track) return null;
  const displayTitle = track.cleanTitle || track.title;
  const primaryMood = (track.moodTags[0] ?? 'chill') as MoodId;

  const handleStartMoodRadio = async () => {
    onClose();
    try {
      const res = await apiRequest<{ tracks: Track[] }>(
        `/api/next?currentId=${track.id}&mood=${primaryMood}&limit=15`
      );
      playTracks([track, ...res.tracks], 0, primaryMood);
      toast.success(`Started ${primaryMood} vibe radio`);
    } catch {
      toast.error('Could not start mood radio');
    }
  };

  return (
    <Modal open={Boolean(track)} onClose={onClose} title={displayTitle} maxWidthClass="max-w-xs">
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => {
            playNext(track);
            toast.success('Playing next');
            onClose();
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-card text-sm text-text-primary text-left"
        >
          <Play className="w-4 h-4 text-text-secondary" />
          Play Next
        </button>

        <button
          type="button"
          onClick={() => {
            addToQueue(track);
            toast.success('Added to queue');
            onClose();
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-card text-sm text-text-primary text-left"
        >
          <ListEnd className="w-4 h-4 text-text-secondary" />
          Add to Queue
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onAddToPlaylist(track);
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-card text-sm text-text-primary text-left"
        >
          <ListPlus className="w-4 h-4 text-text-secondary" />
          Add to Playlist
        </button>

        <button
          type="button"
          onClick={handleStartMoodRadio}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-card text-sm text-text-primary text-left"
        >
          <Sparkles className="w-4 h-4 text-accent" />
          Start {primaryMood} radio
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            navigate(`/artist/${encodeURIComponent(track.artist)}`);
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-card text-sm text-text-primary text-left"
        >
          <UserIcon className="w-4 h-4 text-text-secondary" />
          Open Artist
        </button>

        <a
          href={track.youtubeUrl}
          target="_blank"
          rel="noreferrer"
          onClick={onClose}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-card text-sm text-text-primary text-left"
        >
          <ExternalLink className="w-4 h-4 text-text-secondary" />
          Open on YouTube
        </a>
      </div>
    </Modal>
  );
}
