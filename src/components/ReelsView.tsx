import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  Heart,
  Pause,
  Play,
  Plus,
  Share2,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PROVINCES, type CivicPost, type PostCategory, type Province, type UserProfile } from '../types/civic';

interface ReelsViewProps {
  posts: CivicPost[];
  initialReelId?: string | null;
  profile: UserProfile;
  onReact: (postId: string, type: 'like' | 'solidarity', active: boolean) => Promise<void>;
  onShare: (postId: string) => Promise<void>;
  onCreatePost: (payload: {
    authorId: string;
    authorName: string;
    authorRole: string;
    isAnonymous: boolean;
    category: PostCategory;
    province: Province;
    title: string;
    content: string;
    mediaType: 'reel';
    mediaUrl: string;
    reelDurationSec: number;
    reelCaptions: string[];
  }) => Promise<CivicPost>;
}

const DEFAULT_REEL_BACKDROPS = [
  '/src/assets/images/reel_community_watch_1797196933312.jpg',
  '/src/assets/images/civic_hero_assembly_1797196934392.jpg',
  '/src/assets/images/gbv_solidarity_march_1797196935475.jpg',
  '/src/assets/images/courthouse_oversight_1797196933901.jpg',
];

export function ReelsView({
  posts,
  initialReelId,
  profile,
  onReact,
  onShare,
  onCreatePost,
}: ReelsViewProps) {
  const reels = useMemo(() => {
    const reelPosts = posts.filter((p) => p.mediaType === 'reel');
    if (reelPosts.length > 0) return reelPosts;
    return posts.slice(0, 3);
  }, [posts]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Create reel state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newProvince, setNewProvince] = useState<Province>(profile.province);
  const [newCategory, setNewCategory] = useState<PostCategory>('Community Action');
  const [newMediaUrl, setNewMediaUrl] = useState(DEFAULT_REEL_BACKDROPS[0]);
  const [creating, setCreating] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (initialReelId) {
      const idx = reels.findIndex((r) => r.id === initialReelId);
      if (idx >= 0) setActiveIndex(idx);
    }
  }, [initialReelId, reels]);

  const currentReel = reels[activeIndex] || reels[0];
  const durationSec = currentReel?.reelDurationSec || 24;

  // Load backdrop image for canvas documentary playback
  useEffect(() => {
    setElapsedSec(0);
    if (!currentReel?.mediaUrl) {
      imgRef.current = null;
      return;
    }
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = currentReel.mediaUrl;
    image.onload = () => {
      imgRef.current = image;
    };
    image.onerror = () => {
      imgRef.current = null;
    };
  }, [currentReel?.id, currentReel?.mediaUrl]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || !currentReel) return;
    const interval = setInterval(() => {
      setElapsedSec((prev) => (prev + 0.1 >= durationSec ? 0 : Number((prev + 0.1).toFixed(1))));
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, durationSec, currentReel]);

  // Render animated documentary canvas frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentReel) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const progress = durationSec > 0 ? elapsedSec / durationSec : 0;
    const img = imgRef.current;

    if (img && img.complete && img.naturalWidth > 0) {
      const zoom = 1 + progress * 0.08;
      const aspectImg = img.naturalWidth / img.naturalHeight;
      const aspectCanvas = w / h;
      let drawW = w * zoom;
      let drawH = h * zoom;
      if (aspectImg > aspectCanvas) {
        drawW = drawH * aspectImg;
      } else {
        drawH = drawW / aspectImg;
      }
      const dx = (w - drawW) / 2 - progress * 14;
      const dy = (h - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    } else {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#311022');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Bottom contrast scrim
    const scrim = ctx.createLinearGradient(0, h * 0.48, 0, h);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, 'rgba(0,0,0,0.85)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Subtle live audio waveform indicator when unmuted & playing
    const barCount = 18;
    const startX = 24;
    const baseY = 38;
    for (let i = 0; i < barCount; i += 1) {
      const amp = isPlaying
        ? (isMuted ? 3 : 5 + Math.abs(Math.sin(elapsedSec * 5 + i * 0.65)) * 12)
        : 3;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(startX + i * 7, baseY - amp / 2, 3.5, amp);
    }
  }, [elapsedSec, durationSec, isPlaying, isMuted, currentReel]);

  const activeCaption = useMemo(() => {
    const captions = currentReel?.reelCaptions;
    if (!captions || captions.length === 0) {
      return currentReel?.content.slice(0, 110) || '';
    }
    const segLen = durationSec / captions.length;
    const idx = Math.min(captions.length - 1, Math.floor(elapsedSec / segLen));
    return captions[idx];
  }, [currentReel, durationSec, elapsedSec]);

  const handlePublishReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim().length < 3 || newContent.trim().length < 5) return;
    setCreating(true);
    try {
      const created = await onCreatePost({
        authorId: profile.uid,
        authorName: profile.displayName,
        authorRole: profile.civicRole,
        isAnonymous: profile.anonymousByDefault,
        category: newCategory,
        province: newProvince,
        title: newTitle.trim(),
        content: newContent.trim(),
        mediaType: 'reel',
        mediaUrl: newMediaUrl,
        reelDurationSec: 24,
        reelCaptions: [
          `00:00 — ${newTitle.trim()}`,
          `00:10 — ${newContent.trim().slice(0, 80)}`,
          `00:18 — Province: ${newProvince}`,
        ],
      });
      setShowCreateModal(false);
      setNewTitle('');
      setNewContent('');
      setActiveIndex(0);
      void created;
    } finally {
      setCreating(false);
    }
  };

  if (!currentReel) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center">
        <p className="text-slate-600 dark:text-slate-400">No documentary reels available yet.</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-950 dark:text-white">
            Documentary &amp; Field Dispatch Reels
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Short-form civic evidence clips, court updates, and community oversight briefings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 dark:bg-rose-600 rounded-lg transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Publish Field Reel</span>
        </button>
      </div>

      {showCreateModal && (
        <form
          onSubmit={handlePublishReel}
          className="mb-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            New Field Dispatch Reel
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reel-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Reel Headline
              </label>
              <input
                id="reel-title"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Community Clinic Inspection Summary"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reel-province" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Province
                </label>
                <select
                  id="reel-province"
                  value={newProvince}
                  onChange={(e) => setNewProvince(e.target.value as Province)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {PROVINCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="reel-category" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  id="reel-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as PostCategory)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="Community Action">Community Action</option>
                  <option value="GBV Support & Incident">GBV Support &amp; Incident</option>
                  <option value="Government Corruption & Lawlessness">Government Corruption &amp; Lawlessness</option>
                  <option value="Legal & Policy">Legal &amp; Policy</option>
                </select>
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="reel-caption" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Narration &amp; Context
            </label>
            <textarea
              id="reel-caption"
              required
              rows={2}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Summarize what viewers see in this reel..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Backdrop:</span>
              {DEFAULT_REEL_BACKDROPS.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setNewMediaUrl(url)}
                  className={`px-2.5 py-1 text-xs rounded border ${
                    newMediaUrl === url
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Scene {idx + 1}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 rounded-lg"
              >
                {creating ? 'Publishing...' : 'Publish Reel'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Interactive Vertical Reel Stage */}
        <div className="lg:col-span-7 flex flex-col items-center">
          <div className="relative w-full max-w-[400px] aspect-[9/16] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-sm">
            <canvas
              ref={canvasRef}
              width={450}
              height={800}
              className="w-full h-full block"
              data-testid="reel-canvas"
            />

            {/* Top Transport Controls */}
            <div className="absolute top-4 right-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Unmute reel audio' : 'Mute reel audio'}
                className="w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 transition-colors"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause reel' : 'Play reel'}
                className="w-10 h-10 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
            </div>

            {/* Bottom Caption & Progress Overlay */}
            <div className="absolute inset-x-0 bottom-0 p-5 text-white space-y-3">
              <p className="text-xs font-medium text-rose-300">
                {currentReel.province} · {currentReel.category}
              </p>
              <h2 className="text-lg font-display font-bold leading-snug">{currentReel.title}</h2>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed bg-black/45 p-2.5 rounded-lg">
                {activeCaption}
              </p>

              {/* Scrubber */}
              <div className="space-y-1">
                <input
                  type="range"
                  aria-label="Seek reel playback"
                  min={0}
                  max={durationSec}
                  step={0.1}
                  value={elapsedSec}
                  onChange={(e) => setElapsedSec(Number(e.target.value))}
                  className="w-full accent-rose-500 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 tabular-nums">
                  <span>{elapsedSec.toFixed(1)}s</span>
                  <span>{durationSec}s</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onReact(currentReel.id, 'like', true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span className="font-mono tabular-nums">{currentReel.likesCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onReact(currentReel.id, 'solidarity', true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-rose-600/80 hover:bg-rose-600 rounded-lg"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span className="font-mono tabular-nums">{currentReel.solidarityCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onShare(currentReel.id)}
                    aria-label="Share reel"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="font-mono tabular-nums">{currentReel.sharesCount}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous reel"
                    onClick={() => setActiveIndex((i) => (i - 1 + reels.length) % reels.length)}
                    className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next reel"
                    onClick={() => setActiveIndex((i) => (i + 1) % reels.length)}
                    className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Playlist & Transcript */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Film className="w-4 h-4 text-rose-700 dark:text-rose-400" />
              <span>Up Next ({reels.length} Reels)</span>
            </h3>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {reels.map((reel, idx) => {
                const selected = idx === activeIndex;
                return (
                  <li key={reel.id} className="py-3 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`w-full text-left p-2.5 rounded-lg transition-colors ${
                        selected
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {reel.province} · {reel.authorName} · {reel.reelDurationSec || 24}s
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 line-clamp-2">
                        {reel.title}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Reel Brief &amp; Transcript
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {currentReel.content}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
