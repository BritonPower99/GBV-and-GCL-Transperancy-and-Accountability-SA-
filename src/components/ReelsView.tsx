import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  Globe,
  Heart,
  Mic,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PROVINCES,
  type CivicPost,
  type PostCategory,
  type Province,
  type ResearchResult,
  type UserProfile,
} from '../types/civic';
import { extractDailymotionEmbedUrl } from '../utils/validation';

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
    mediaType: 'reel' | 'audio';
    mediaUrl?: string;
    externalVideoUrl?: string;
    reelDurationSec?: number;
    reelCaptions?: string[];
  }) => Promise<CivicPost>;
  onRunResearch: (query: string, focus?: string) => Promise<ResearchResult>;
}

const DEFAULT_REEL_BACKDROPS = [
  '/src/assets/images/reel_community_watch_1797196933312.jpg',
  '/src/assets/images/civic_hero_assembly_1797196934392.jpg',
  '/src/assets/images/gbv_solidarity_march_1797196935475.jpg',
  '/src/assets/images/courthouse_oversight_1797196933901.jpg',
];

const QUICK_RESEARCH_TOPICS = [
  'South Africa Domestic Violence Amendment Act 2026 updates',
  'South Africa Public Protector municipal procurement corruption findings',
  'Dailymotion South Africa GBV awareness & anti-corruption documentaries',
  'South Africa POPIA whistleblower identity protection guidelines',
];

export function ReelsView({
  posts,
  initialReelId,
  profile,
  onReact,
  onShare,
  onCreatePost,
  onRunResearch,
}: ReelsViewProps) {
  const reels = useMemo(() => {
    const reelPosts = posts.filter((p) => p.mediaType === 'reel' || p.mediaType === 'audio');
    if (reelPosts.length > 0) return reelPosts;
    return posts.slice(0, 3);
  }, [posts]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [qualityMode, setQualityMode] = useState<'Auto' | '720p' | '360p' | 'Low Bandwidth'>('Auto');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [pipelineReelsCount, setPipelineReelsCount] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Create reel / Dailymotion / audio state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newProvince, setNewProvince] = useState<Province>(profile.province);
  const [newCategory, setNewCategory] = useState<PostCategory>('Community Action');
  const [newFormat, setNewFormat] = useState<'reel' | 'audio'>('reel');
  const [newMediaUrl, setNewMediaUrl] = useState(DEFAULT_REEL_BACKDROPS[0]);
  const [newExternalVideoUrl, setNewExternalVideoUrl] = useState('');
  const [creating, setCreating] = useState(false);

  // Deep Search & Google Online Source Connection state
  const [researchQuery, setResearchQuery] = useState('');
  const [researchFocus, setResearchFocus] = useState('South Africa GBV & GCL Legislation & News');
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchResult, setResearchResult] = useState<ResearchResult | null>(null);
  const [publishedBriefingNote, setPublishedBriefingNote] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      setPrefersReducedMotion(mq.matches);
      const onChange = () => setPrefersReducedMotion(mq.matches);
      mq.addEventListener?.('change', onChange);
      return () => mq.removeEventListener?.('change', onChange);
    }
    return undefined;
  }, []);

  // Load approved vertical reels count from enterprise pipeline
  useEffect(() => {
    fetch('/api/v1/media?channel=video_reel')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { assets?: Array<unknown> } | null) => {
        if (d?.assets) setPipelineReelsCount(d.assets.length);
      })
      .catch(() => undefined);
  }, []);

  // IntersectionObserver pauses playback cleanly when the stage scrolls off-screen
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && !entry.isIntersecting) {
          setIsPlaying(false);
        }
      },
      { threshold: 0.35 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Keyboard navigation (ArrowUp / ArrowDown / Space / M) when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % reels.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + reels.length) % reels.length);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((m) => !m);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reels.length]);

  // 3-slot player pool indices (prev, active, next)
  const activePoolIndices = useMemo(() => {
    if (reels.length <= 1) return [0];
    const prev = (activeIndex - 1 + reels.length) % reels.length;
    const next = (activeIndex + 1) % reels.length;
    return Array.from(new Set([prev, activeIndex, next]));
  }, [activeIndex, reels.length]);

  useEffect(() => {
    if (initialReelId) {
      const idx = reels.findIndex((r) => r.id === initialReelId);
      if (idx >= 0) setActiveIndex(idx);
    }
  }, [initialReelId, reels]);

  const currentReel = reels[activeIndex] || reels[0];
  const dailymotionEmbed = currentReel?.externalVideoUrl
    ? extractDailymotionEmbedUrl(currentReel.externalVideoUrl)
    : null;
  const durationSec = currentReel?.reelDurationSec || currentReel?.audioDurationSec || 24;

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
    if (!isPlaying || !currentReel || dailymotionEmbed) return;
    const interval = setInterval(() => {
      setElapsedSec((prev) => (prev + 0.1 >= durationSec ? 0 : Number((prev + 0.1).toFixed(1))));
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, durationSec, currentReel, dailymotionEmbed]);

  // Render animated documentary canvas frame
  useEffect(() => {
    if (dailymotionEmbed) return;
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
      const zoom = prefersReducedMotion || qualityMode === 'Low Bandwidth' ? 1 : 1 + progress * 0.08;
      const aspectImg = img.naturalWidth / img.naturalHeight;
      const aspectCanvas = w / h;
      let drawW = w * zoom;
      let drawH = h * zoom;
      if (aspectImg > aspectCanvas) {
        drawW = drawH * aspectImg;
      } else {
        drawH = drawW / aspectImg;
      }
      const dx = (w - drawW) / 2 - (prefersReducedMotion ? 0 : progress * 14);
      const dy = (h - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    } else {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#090A0D');
      grad.addColorStop(0.6, '#14201A');
      grad.addColorStop(1, '#261D0B');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    const scrim = ctx.createLinearGradient(0, h * 0.45, 0, h);
    scrim.addColorStop(0, 'rgba(9,10,13,0.1)');
    scrim.addColorStop(1, 'rgba(9,10,13,0.92)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Gold/Emerald waveform bars
    const barCount = 22;
    const startX = 24;
    const baseY = 44;
    for (let i = 0; i < barCount; i += 1) {
      const amp = isPlaying
        ? isMuted && currentReel.mediaType !== 'audio'
          ? 4
          : 7 + Math.abs(Math.sin(elapsedSec * 5.2 + i * 0.65)) * 18
        : 4;
      ctx.fillStyle = i % 2 === 0 ? '#D4AF37' : '#10B981';
      ctx.fillRect(startX + i * 9, baseY - amp / 2, 4, amp);
    }
  }, [elapsedSec, durationSec, isPlaying, isMuted, currentReel, dailymotionEmbed]);

  const activeCaption = useMemo(() => {
    const captions = currentReel?.reelCaptions;
    if (!captions || captions.length === 0) {
      return currentReel?.content.slice(0, 120) || '';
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
      await onCreatePost({
        authorId: profile.uid,
        authorName: profile.displayName,
        authorRole: profile.civicRole,
        isAnonymous: profile.anonymousByDefault,
        category: newCategory,
        province: newProvince,
        title: newTitle.trim(),
        content: newContent.trim(),
        mediaType: newFormat,
        mediaUrl: newFormat === 'reel' ? newMediaUrl : undefined,
        externalVideoUrl: newExternalVideoUrl.trim() || undefined,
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
      setNewExternalVideoUrl('');
      setActiveIndex(0);
    } finally {
      setCreating(false);
    }
  };

  const handleExecuteResearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? researchQuery).trim();
    if (q.length < 3) return;
    setResearchQuery(q);
    setResearchLoading(true);
    setResearchError(null);
    setPublishedBriefingNote(null);
    try {
      const res = await onRunResearch(q, researchFocus);
      setResearchResult(res);
    } catch (err) {
      setResearchError(
        err instanceof Error ? err.message : 'Unable to complete Google Search deep research.'
      );
    } finally {
      setResearchLoading(false);
    }
  };

  const handleShareResearchToFeed = async () => {
    if (!researchResult) return;
    const updatesText =
      researchResult.lawsAndUpdates.length > 0
        ? `\n\nKey Legislative & Civic Updates:\n• ${researchResult.lawsAndUpdates.join('\n• ')}`
        : '';
    await onCreatePost({
      authorId: profile.uid,
      authorName: profile.displayName,
      authorRole: profile.civicRole,
      isAnonymous: false,
      category: 'Legal & Policy',
      province: 'National',
      title: `Research Brief: ${researchResult.query}`,
      content: `${researchResult.summary}${updatesText}`.slice(0, 1950),
      mediaType: 'reel',
      mediaUrl: DEFAULT_REEL_BACKDROPS[3],
      reelDurationSec: 24,
      reelCaptions: [
        `00:00 — ${researchResult.query}`,
        `00:08 — ${researchResult.lawsAndUpdates[0] || researchResult.summary.slice(0, 80)}`,
        `00:16 — Grounded via live public records & news sources`,
      ],
    });
    setPublishedBriefingNote('Research briefing published to the Community Feed & Reels Playlist.');
  };

  if (!currentReel) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center text-stone-500">
        No documentary reels available yet.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
            Reels, Dailymotion Streams &amp; Online Legal Discovery
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#E5C158] mt-1">
            Stories that inform. Voices that matter.
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] self-start sm:self-auto whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Publish Reel / Dailymotion / Audio</span>
        </button>
      </div>

      {showCreateModal && (
        <form
          onSubmit={handlePublishReel}
          className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/30 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
            New Field Reel, Dailymotion Video or Audio Voice Dispatch
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Dispatch Headline"
              className="sm:col-span-2 px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            />
            <select
              value={newFormat}
              onChange={(e) => setNewFormat(e.target.value as 'reel' | 'audio')}
              className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            >
              <option value="reel">Video / Dailymotion Reel</option>
              <option value="audio">Audio Voice Dispatch</option>
            </select>
            <select
              value={newProvince}
              onChange={(e) => setNewProvince(e.target.value as Province)}
              className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            >
              {PROVINCES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as PostCategory)}
              className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            >
              <option value="Community Action">Community Action</option>
              <option value="GBV Support & Incident">GBV Support &amp; Incident</option>
              <option value="Government Corruption & Lawlessness">
                Government Corruption &amp; Lawlessness
              </option>
              <option value="Legal & Policy">Legal &amp; Policy</option>
            </select>

            <input
              type="url"
              value={newExternalVideoUrl}
              onChange={(e) => setNewExternalVideoUrl(e.target.value)}
              placeholder="Optional Dailymotion URL (e.g. https://www.dailymotion.com/video/x8abcde)"
              className="px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            />
          </div>

          <textarea
            required
            rows={2}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Narration script, source context, and key findings..."
            className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            {newFormat === 'reel' ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-stone-500">Backdrop:</span>
                {DEFAULT_REEL_BACKDROPS.map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setNewMediaUrl(url)}
                    className={`px-2.5 py-1 text-xs rounded border cursor-pointer ${
                      newMediaUrl === url
                        ? 'bg-[#D4AF37] text-[#090A0D] border-[#D4AF37]'
                        : 'border-stone-200 dark:border-white/15 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    Scene {idx + 1}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs text-stone-500">Audio voice briefing waveform mode</span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3 py-2 text-xs font-medium text-stone-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
              >
                {creating ? 'Publishing...' : 'Publish Dispatch'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive 9:16 Stage with 3-Slot Pool, Touch Swipe & Adaptive Quality */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div
            ref={stageRef}
            data-pool-size={activePoolIndices.length}
            onTouchStart={(e) => {
              touchStartY.current = e.touches[0]?.clientY ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartY.current === null) return;
              const dy = (e.changedTouches[0]?.clientY ?? 0) - touchStartY.current;
              if (Math.abs(dy) > 45) {
                setActiveIndex((i) =>
                  dy < 0 ? (i + 1) % reels.length : (i - 1 + reels.length) % reels.length
                );
              }
              touchStartY.current = null;
            }}
            className="relative w-full max-w-[390px] aspect-[9/16] rounded-2xl overflow-hidden bg-[#090A0D] border border-[#D4AF37]/30 shadow-xl"
          >
            {dailymotionEmbed ? (
              <iframe
                title={currentReel.title}
                src={dailymotionEmbed}
                allow="autoplay; fullscreen; picture-in-picture"
                className="w-full h-full border-0"
              />
            ) : (
              <>
                <canvas
                  ref={canvasRef}
                  width={qualityMode === 'Low Bandwidth' || qualityMode === '360p' ? 360 : 450}
                  height={qualityMode === 'Low Bandwidth' || qualityMode === '360p' ? 640 : 800}
                  className="w-full h-full block"
                  data-testid="reel-canvas"
                />
                <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                  <select
                    aria-label="Stream quality profile"
                    value={qualityMode}
                    onChange={(e) =>
                      setQualityMode(e.target.value as 'Auto' | '720p' | '360p' | 'Low Bandwidth')
                    }
                    className="px-2.5 py-1 text-[11px] font-mono rounded-lg bg-black/70 text-[#F4F1EA] border border-white/15"
                  >
                    <option value="Auto">Auto HLS</option>
                    <option value="720p">720p HD</option>
                    <option value="360p">360p Saver</option>
                    <option value="Low Bandwidth">Low Bandwidth</option>
                  </select>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      aria-label={isMuted ? 'Unmute reel audio' : 'Mute reel audio'}
                      className="w-9 h-9 rounded-full bg-black/65 text-[#F4F1EA] flex items-center justify-center border border-white/15 cursor-pointer"
                    >
                      {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      aria-label={isPlaying ? 'Pause reel' : 'Play reel'}
                      className="w-9 h-9 rounded-full bg-black/65 text-[#D4AF37] flex items-center justify-center border border-[#D4AF37]/40 cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="absolute inset-x-0 bottom-0 p-5 text-[#F4F1EA] space-y-3">
                  <div className="text-xs font-mono text-[#D4AF37]">
                    {currentReel.province} · {currentReel.category}
                  </div>
                  <h2 className="text-lg font-display font-bold leading-snug">{currentReel.title}</h2>
                  <p className="text-xs text-stone-200 leading-relaxed bg-black/55 border border-white/10 p-2.5 rounded-lg">
                    {activeCaption}
                  </p>
                  <div className="space-y-1">
                    <input
                      type="range"
                      aria-label="Seek reel playback"
                      min={0}
                      max={durationSec}
                      step={0.1}
                      value={elapsedSec}
                      onChange={(e) => setElapsedSec(Number(e.target.value))}
                      className="w-full accent-[#D4AF37] cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[11px] font-mono text-stone-300 tabular-nums">
                      <span>{elapsedSec.toFixed(1)}s</span>
                      <span>{durationSec}s</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Transport Actions Below Stage */}
          <div className="w-full max-w-[390px] mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onReact(currentReel.id, 'like', true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-white/15 bg-white dark:bg-[#12141A] text-stone-900 dark:text-[#F4F1EA] cursor-pointer"
              >
                <ThumbsUp className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span className="font-mono tabular-nums">{currentReel.likesCount}</span>
              </button>
              <button
                type="button"
                onClick={() => onReact(currentReel.id, 'solidarity', true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">{currentReel.solidarityCount}</span>
              </button>
              <button
                type="button"
                onClick={() => onShare(currentReel.id)}
                aria-label="Share reel"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-white/15 bg-white dark:bg-[#12141A] text-stone-900 dark:text-[#F4F1EA] cursor-pointer"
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
                className="w-9 h-9 rounded-lg border border-stone-200 dark:border-white/15 bg-white dark:bg-[#12141A] flex items-center justify-center cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next reel"
                onClick={() => setActiveIndex((i) => (i + 1) % reels.length)}
                className="w-9 h-9 rounded-lg border border-stone-200 dark:border-white/15 bg-white dark:bg-[#12141A] flex items-center justify-center cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Right: Playlist + Deep Search & Google Online Source Connection */}
        <div className="lg:col-span-7 space-y-5">
          {/* Deep Search & Google Online Source Connection */}
          <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/30 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#D4AF37] flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-600 dark:text-[#10B981]" />
                <span>Deep Search &amp; Google Online Research (SA Laws, Political News &amp; Dailymotion)</span>
              </h2>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleExecuteResearch();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={researchQuery}
                  onChange={(e) => setResearchQuery(e.target.value)}
                  placeholder="Search live SA legislation, SIU/Public Protector news, or Dailymotion civic videos..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                />
              </div>
              <select
                value={researchFocus}
                onChange={(e) => setResearchFocus(e.target.value)}
                aria-label="Research domain focus"
                className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
              >
                <option value="South Africa GBV & GCL Legislation & News">SA GBV &amp; GCL Laws</option>
                <option value="South Africa Political News & Municipal Audits">Political &amp; Municipal Audits</option>
                <option value="Dailymotion Public-Interest Video Sources">Dailymotion Video Sources</option>
              </select>
              <button
                type="submit"
                disabled={researchLoading}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {researchLoading ? 'Searching...' : 'Deep Search'}
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_RESEARCH_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => handleExecuteResearch(topic)}
                  className="text-[11px] px-2.5 py-1 rounded border border-stone-200 dark:border-white/10 text-stone-600 dark:text-stone-300 hover:border-[#D4AF37]/50 cursor-pointer text-left"
                >
                  {topic}
                </button>
              ))}
            </div>

            {researchError && (
              <div
                role="alert"
                className="p-3 rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300"
              >
                {researchError}
              </div>
            )}

            {researchResult && (
              <div className="rounded-lg border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-[#090A0D] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-amber-800 dark:text-[#D4AF37]">
                    Live Grounded Briefing: {researchResult.query}
                  </div>
                  <button
                    type="button"
                    onClick={handleShareResearchToFeed}
                    className="px-3 py-1 rounded text-[11px] font-semibold bg-[#D4AF37] text-[#090A0D] cursor-pointer"
                  >
                    Share Briefing to Feed
                  </button>
                </div>

                {publishedBriefingNote && (
                  <p className="text-xs text-emerald-700 dark:text-[#10B981] font-medium">
                    {publishedBriefingNote}
                  </p>
                )}

                <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                  {researchResult.summary}
                </p>

                {researchResult.lawsAndUpdates.length > 0 && (
                  <ul className="space-y-1 text-xs text-stone-700 dark:text-stone-300 list-disc pl-4">
                    {researchResult.lawsAndUpdates.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}

                {researchResult.sources.length > 0 && (
                  <div className="pt-2 border-t border-stone-200 dark:border-white/10 space-y-1.5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Grounded Online Sources
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {researchResult.sources.map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-[#10B981] hover:underline"
                        >
                          <span>{src.title}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Playlist & Transcript */}
          <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA] flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Film className="w-4 h-4 text-[#D4AF37]" />
                <span>Up Next ({reels.length} Dispatches)</span>
              </span>
              <span className="text-[11px] font-mono text-stone-500 font-normal">
                {pipelineReelsCount} HLS Pipeline Reels · Keys ↑/↓/Space/M
              </span>
            </h3>
            <ul className="divide-y divide-stone-200 dark:divide-white/10">
              {reels.map((reel, idx) => {
                const selected = idx === activeIndex;
                return (
                  <li key={reel.id} className="py-2.5 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`w-full text-left p-2.5 rounded-lg flex items-center justify-between gap-3 cursor-pointer ${
                        selected
                          ? 'bg-amber-50 dark:bg-[#D4AF37]/15 border border-amber-300/60 dark:border-[#D4AF37]/40'
                          : 'hover:bg-stone-50 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-stone-500 dark:text-stone-400 font-mono">
                          {reel.province} · {reel.authorName} · {reel.reelDurationSec || reel.audioDurationSec || 24}s
                        </p>
                        <p className="text-sm font-semibold text-stone-900 dark:text-[#F4F1EA] mt-0.5 line-clamp-1">
                          {reel.title}
                        </p>
                      </div>
                      {reel.mediaType === 'audio' ? (
                        <Mic className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      ) : (
                        <Play className="w-4 h-4 text-emerald-600 dark:text-[#10B981] shrink-0" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
