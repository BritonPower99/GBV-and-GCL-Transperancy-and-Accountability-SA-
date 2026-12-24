import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Flag,
  Heart,
  Image as ImageIcon,
  Mic,
  MessageSquare,
  PhoneCall,
  Play,
  Search,
  Send,
  Share2,
  ShieldCheck,
  ThumbsUp,
  Upload,
} from 'lucide-react';
import {
  COMMUNITY_GUIDELINES,
  EMERGENCY_CONTACTS,
  TRENDING_TOPICS,
} from '../data/seedData';
import {
  POST_CATEGORIES,
  PROVINCES,
  type AccountabilityMetrics,
  type CivicPost,
  type FactClassification,
  type PostCategory,
  type Province,
  type UserProfile,
} from '../types/civic';
import { CivicImage } from './CivicImage';
import type { AppView } from './TopNav';

interface FeedViewProps {
  posts: CivicPost[];
  metrics: AccountabilityMetrics;
  profile: UserProfile;
  loading: boolean;
  savedOnlyFilter?: boolean;
  onClearSavedFilter?: () => void;
  onToggleSave: (postId: string) => void;
  onFlagContent: (payload: {
    targetId: string;
    targetType: 'post' | 'comment' | 'report';
    targetTitle: string;
    reason: string;
    reporterId: string;
    reporterName: string;
  }) => Promise<unknown>;
  onCreatePost: (payload: {
    authorId: string;
    authorName: string;
    authorRole: string;
    authorAvatar?: string;
    isAnonymous: boolean;
    category: PostCategory;
    province: Province;
    title: string;
    content: string;
    mediaType: 'text' | 'image' | 'reel' | 'audio';
    mediaUrl?: string;
    factClassification?: FactClassification;
    contentWarning?: string;
  }) => Promise<CivicPost>;
  onReact: (postId: string, type: 'like' | 'solidarity', active: boolean) => Promise<void>;
  onShare: (postId: string) => Promise<void>;
  onAddComment: (
    postId: string,
    payload: {
      authorId: string;
      authorName: string;
      authorRole: string;
      isAnonymous: boolean;
      body: string;
    }
  ) => Promise<CivicPost>;
  onNavigate: (view: AppView) => void;
  onOpenReels: (postId: string) => void;
  onInspectCode: (code: string) => void;
}

const PRESET_MEDIA: Array<{ label: string; url: string }> = [
  { label: 'Civic Town Hall', url: '/src/assets/images/civic_hero_assembly_1797196934392.jpg' },
  { label: 'Community Vigil', url: '/src/assets/images/gbv_solidarity_march_1797196935475.jpg' },
  { label: 'Courthouse Oversight', url: '/src/assets/images/courthouse_oversight_1797196933901.jpg' },
  { label: 'Field Dispatch', url: '/src/assets/images/reel_community_watch_1797196933312.jpg' },
];

export function FeedView({
  posts,
  metrics,
  profile,
  loading,
  savedOnlyFilter = false,
  onClearSavedFilter,
  onToggleSave,
  onFlagContent,
  onCreatePost,
  onReact,
  onShare,
  onAddComment,
  onNavigate,
  onOpenReels,
  onInspectCode,
}: FeedViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | PostCategory | 'Saved'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickTrackCode, setQuickTrackCode] = useState('');

  // Composer state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<PostCategory>('Government Corruption & Lawlessness');
  const [province, setProvince] = useState<Province>(profile.province);
  const [mediaType, setMediaType] = useState<'text' | 'image' | 'reel' | 'audio'>('text');
  const [mediaUrl, setMediaUrl] = useState('');
  const [factClassification, setFactClassification] = useState<FactClassification>('Community Dispatch');
  const [contentWarning, setContentWarning] = useState('');
  const [postAnonymous, setPostAnonymous] = useState<boolean>(profile.anonymousByDefault);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [submittingPost, setSubmittingPost] = useState(false);

  // Per-post interactive states
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [solidarityIds, setSolidarityIds] = useState<Record<string, boolean>>({});
  const [revealedCwIds, setRevealedCwIds] = useState<Record<string, boolean>>({});
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [flaggingId, setFlaggingId] = useState<string | null>(null);
  const [flagReason, setFlagReason] = useState('');
  const [flagConfirmation, setFlagConfirmation] = useState<string | null>(null);
  const [speakingPostId, setSpeakingPostId] = useState<string | null>(null);

  const effectiveFilter = savedOnlyFilter ? 'Saved' : categoryFilter;

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^#/, '');
    return posts.filter((post) => {
      if (effectiveFilter === 'Saved') {
        if (!profile.savedPostIds.includes(post.id)) return false;
      } else if (effectiveFilter !== 'All' && post.category !== effectiveFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${post.title} ${post.content} ${post.province} ${post.authorName} ${post.category} ${post.factClassification}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, effectiveFilter, searchQuery, profile.savedPostIds]);

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_800_000) {
      setComposerError('Please choose an image smaller than 1.8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMediaUrl(reader.result);
        setComposerError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerError(null);

    if (title.trim().length < 3) {
      setComposerError('Please enter a clear headline (at least 3 characters).');
      return;
    }
    if (content.trim().length < 5) {
      setComposerError('Please provide an update summary (at least 5 characters).');
      return;
    }

    setSubmittingPost(true);
    try {
      await onCreatePost({
        authorId: profile.uid,
        authorName: profile.displayName,
        authorRole: profile.civicRole,
        authorAvatar: profile.avatarUrl,
        isAnonymous: postAnonymous,
        category,
        province,
        title: title.trim(),
        content: content.trim(),
        mediaType,
        mediaUrl:
          mediaType === 'image' || mediaType === 'reel'
            ? mediaUrl.trim() || PRESET_MEDIA[0].url
            : undefined,
        factClassification,
        contentWarning: contentWarning.trim() || undefined,
      });
      setTitle('');
      setContent('');
      setMediaUrl('');
      setContentWarning('');
      setMediaType('text');
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Unable to publish update.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleToggleReact = async (postId: string, type: 'like' | 'solidarity') => {
    const map = type === 'like' ? likedIds : solidarityIds;
    const nextActive = !map[postId];
    if (type === 'like') {
      setLikedIds((prev) => ({ ...prev, [postId]: nextActive }));
    } else {
      setSolidarityIds((prev) => ({ ...prev, [postId]: nextActive }));
    }
    await onReact(postId, type, nextActive);
  };

  const handleSharePost = async (post: CivicPost) => {
    await onShare(post.id);
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Clipboard blocked in headless mode
    }
    setCopiedId(post.id);
    setTimeout(() => {
      setCopiedId((cur) => (cur === post.id ? null : cur));
    }, 2200);
  };

  const handleCommentSubmit = async (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    const draft = (commentDrafts[postId] || '').trim();
    if (!draft) return;

    await onAddComment(postId, {
      authorId: profile.uid,
      authorName: profile.displayName,
      authorRole: profile.civicRole,
      isAnonymous: postAnonymous,
      body: draft,
    });
    setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
  };

  const handleSubmitFlag = async (e: React.FormEvent, post: CivicPost) => {
    e.preventDefault();
    if (flagReason.trim().length < 4) return;
    try {
      await onFlagContent({
        targetId: post.id,
        targetType: 'post',
        targetTitle: post.title,
        reason: flagReason.trim(),
        reporterId: profile.uid,
        reporterName: profile.displayName,
      });
      setFlaggingId(null);
      setFlagReason('');
      setFlagConfirmation(`Reported "${post.title}" to the Organization Moderation Team.`);
      setTimeout(() => setFlagConfirmation(null), 4000);
    } catch {
      // handled gracefully
    }
  };

  const handleToggleVoiceBrief = (post: CivicPost) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingPostId === post.id) {
      window.speechSynthesis.cancel();
      setSpeakingPostId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(`${post.title}. ${post.content}`);
    utter.onend = () => setSpeakingPostId(null);
    utter.onerror = () => setSpeakingPostId(null);
    setSpeakingPostId(post.id);
    window.speechSynthesis.speak(utter);
  };

  const formatTimestamp = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return 'Recently';
    return date.toLocaleString('en-ZA', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
            Community Feed · Verified Dispatches &amp; Moderation
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
            Social Accountability Dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
          >
            File Zero-Knowledge Report
          </button>
          <button
            type="button"
            onClick={() => onNavigate('evidence')}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-stone-300 dark:border-[#D4AF37]/40 text-stone-800 dark:text-[#D4AF37] cursor-pointer"
          >
            Evidence Centre
          </button>
        </div>
      </div>

      {flagConfirmation && (
        <div
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-[#10B981]/10 px-4 py-3 text-xs font-medium text-emerald-900 dark:text-[#10B981]"
        >
          {flagConfirmation}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Social Composer */}
          <section
            aria-label="Create civic update"
            className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/25 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                Share Update, Evidence Photo, Reel or Voice Dispatch
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={postAnonymous}
                  onChange={(e) => setPostAnonymous(e.target.checked)}
                  className="w-4 h-4 rounded border-stone-300 accent-[#D4AF37]"
                />
                <EyeOff className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Post Anonymously</span>
              </label>
            </div>

            <form onSubmit={handlePublishPost} className="space-y-3">
              <input
                id="feed-post-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Headline (e.g., Ward 14 Clinic Water Supply Audit Findings)"
                maxLength={160}
                aria-label="Post headline"
                className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA] placeholder:text-stone-400"
              />

              <textarea
                id="feed-post-content"
                rows={2}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Share observations, policy notes, or support contacts. Never expose survivor identities."
                maxLength={2000}
                aria-label="Post details"
                className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA] placeholder:text-stone-400"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  aria-label="Post category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PostCategory)}
                  className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                >
                  {POST_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Post province"
                  value={province}
                  onChange={(e) => setProvince(e.target.value as Province)}
                  className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                >
                  {PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Evidence classification"
                  value={factClassification}
                  onChange={(e) => setFactClassification(e.target.value as FactClassification)}
                  className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                >
                  <option value="Community Dispatch">Community Dispatch</option>
                  <option value="Allegation — Unverified">Allegation — Unverified</option>
                  <option value="Corroborated Evidence">Corroborated Evidence</option>
                </select>

                <select
                  aria-label="Media format"
                  value={mediaType}
                  onChange={(e) => setMediaType(e.target.value as 'text' | 'image' | 'reel' | 'audio')}
                  className="px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                >
                  <option value="text">Text Dispatch</option>
                  <option value="image">Photo Evidence</option>
                  <option value="reel">Video Reel</option>
                  <option value="audio">Audio Voice Note</option>
                </select>
              </div>

              {(mediaType === 'image' || mediaType === 'reel') && (
                <div className="pt-3 border-t border-stone-200 dark:border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                      {mediaType === 'reel' ? <Film className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      <span>Select scene preset, paste URL, or upload photo</span>
                    </span>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-400/50 text-[11px] font-semibold text-amber-800 dark:text-[#D4AF37] cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>Upload Photo</span>
                      <input type="file" accept="image/*" onChange={handleImageFileUpload} className="sr-only" />
                    </label>
                  </div>

                  <input
                    type="text"
                    value={mediaUrl.startsWith('data:') ? '[Uploaded Photo Ready]' : mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="/src/assets/images/civic_hero_assembly_1797196934392.jpg"
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                  />

                  <div className="flex flex-wrap gap-2">
                    {PRESET_MEDIA.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setMediaUrl(preset.url)}
                        className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                          mediaUrl === preset.url
                            ? 'bg-[#D4AF37] text-[#090A0D] border-[#D4AF37]'
                            : 'border-stone-200 dark:border-white/15 text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <input
                  type="text"
                  value={contentWarning}
                  onChange={(e) => setContentWarning(e.target.value)}
                  placeholder="Optional Content Warning (e.g., Sensitive GBV trauma note)"
                  maxLength={160}
                  className="flex-1 px-3 py-1.5 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                />
                <button
                  type="submit"
                  disabled={submittingPost}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#B68E23] text-[#090A0D] hover:brightness-105 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingPost ? 'Publishing...' : 'Publish Update'}</span>
                </button>
              </div>

              {composerError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {composerError}
                </p>
              )}
            </form>
          </section>

          {/* Search & Category / Saved Tabs */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search civic feed posts"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search posts, #hashtags, provinces, or allegation records..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA] placeholder:text-stone-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-stone-100 dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-lg">
              {(['All', ...POST_CATEGORIES, 'Saved'] as const).map((cat) => {
                const active = effectiveFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      if (cat !== 'Saved' && onClearSavedFilter) onClearSavedFilter();
                      setCategoryFilter(cat);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#181B23] text-stone-900 dark:text-[#D4AF37] shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {cat === 'Saved' ? `Saved (${profile.savedPostIds.length})` : cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Posts List */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((skeleton) => (
                <div
                  key={skeleton}
                  className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-6 space-y-3 animate-pulse"
                >
                  <div className="h-4 w-1/3 bg-stone-200 dark:bg-white/10 rounded" />
                  <div className="h-6 w-3/4 bg-stone-200 dark:bg-white/10 rounded" />
                  <div className="h-20 w-full bg-stone-100 dark:bg-white/5 rounded" />
                </div>
              ))}
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-8 text-center space-y-3">
              <p className="text-base font-semibold text-stone-900 dark:text-[#F4F1EA]">
                No updates match your current filter
              </p>
              <button
                type="button"
                onClick={() => {
                  if (onClearSavedFilter) onClearSavedFilter();
                  setCategoryFilter('All');
                  setSearchQuery('');
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D]"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="space-y-5" data-testid="feed-posts-list">
              {filteredPosts.map((post) => {
                const liked = Boolean(likedIds[post.id]);
                const solidarity = Boolean(solidarityIds[post.id]);
                const isSaved = profile.savedPostIds.includes(post.id);
                const commentsOpen = Boolean(openComments[post.id]);
                const hasCw = Boolean(post.contentWarning);
                const cwRevealed = !hasCw || Boolean(revealedCwIds[post.id]);
                const isVerifiedFact =
                  post.factClassification.startsWith('Verified') ||
                  post.factClassification.startsWith('Corroborated');

                return (
                  <article
                    key={post.id}
                    className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl overflow-hidden"
                  >
                    <div className="p-5 sm:p-6 space-y-4">
                      {/* Author & Verification Header */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          {post.authorAvatar && !post.isAnonymous ? (
                            <CivicImage
                              src={post.authorAvatar}
                              alt={post.authorName}
                              className="w-10 h-10 rounded-full object-cover shrink-0 border border-stone-200 dark:border-[#D4AF37]/40"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-stone-100 dark:bg-[#090A0D] border border-stone-200 dark:border-[#D4AF37]/40 flex items-center justify-center shrink-0 text-xs font-semibold text-[#D4AF37]">
                              {post.isAnonymous ? 'AW' : post.authorName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-stone-900 dark:text-[#F4F1EA] truncate">
                              {post.authorName}
                            </p>
                            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                              {post.authorRole} · {post.province} · {formatTimestamp(post.createdAt)}
                            </p>
                          </div>
                        </div>

                        <div
                          className={`flex items-center gap-1.5 text-xs font-mono font-semibold shrink-0 ${
                            isVerifiedFact
                              ? 'text-emerald-700 dark:text-[#10B981]'
                              : 'text-amber-700 dark:text-[#D4AF37]'
                          }`}
                        >
                          {isVerifiedFact ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <AlertTriangle className="w-4 h-4" />
                          )}
                          <span>{post.factClassification}</span>
                        </div>
                      </div>

                      {/* Content Warning Gate */}
                      {hasCw && !cwRevealed ? (
                        <div className="rounded-lg border border-amber-400/50 dark:border-[#D4AF37]/40 bg-amber-50/70 dark:bg-[#090A0D] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-[#E5C158]">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-semibold">Content Warning:</span> {post.contentWarning}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedCwIds((prev) => ({ ...prev, [post.id]: true }))
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#D4AF37] text-[#090A0D] shrink-0 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Reveal Dispatch</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-2">
                            <p className="text-xs font-mono text-amber-700 dark:text-[#D4AF37]">
                              {post.category}
                            </p>
                            <h3 className="text-lg font-display font-bold text-stone-950 dark:text-[#F4F1EA] leading-snug">
                              {post.title}
                            </h3>
                            <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                              {post.content}
                            </p>
                          </div>

                          {post.mediaType === 'image' && post.mediaUrl && (
                            <div className="rounded-lg overflow-hidden border border-stone-200 dark:border-white/10">
                              <CivicImage
                                src={post.mediaUrl}
                                alt={post.title}
                                className="w-full h-72 object-cover"
                                fallbackTitle={post.title}
                              />
                            </div>
                          )}

                          {post.mediaType === 'audio' && (
                            <div className="rounded-lg border border-amber-400/30 dark:border-[#D4AF37]/30 bg-stone-50 dark:bg-[#090A0D] p-4 flex items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-[#D4AF37]/15 text-[#D4AF37] flex items-center justify-center shrink-0">
                                  <Mic className="w-5 h-5" />
                                </div>
                                <div>
                                  <div className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">
                                    Voice Briefing ({post.audioDurationSec || 35}s)
                                  </div>
                                  <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                    Accessible audio narration of verified legal rights
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleToggleVoiceBrief(post)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer shrink-0"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>{speakingPostId === post.id ? 'Stop Audio' : 'Listen'}</span>
                              </button>
                            </div>
                          )}

                          {post.mediaType === 'reel' && (
                            <div className="relative rounded-lg overflow-hidden border border-stone-200 dark:border-white/10 bg-stone-950">
                              <CivicImage
                                src={post.mediaUrl}
                                alt={post.title}
                                className="w-full h-72 object-cover opacity-80"
                                fallbackTitle={post.title}
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex flex-col justify-end p-5">
                                <p className="text-xs font-mono text-[#D4AF37] mb-1">
                                  Field Reel · {post.reelDurationSec || 24}s
                                </p>
                                <button
                                  type="button"
                                  onClick={() => onOpenReels(post.id)}
                                  className="self-start inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg cursor-pointer"
                                >
                                  <Film className="w-4 h-4" />
                                  <span>Watch in Reels Studio</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {/* Action Bar */}
                      <div className="pt-3 border-t border-stone-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleReact(post.id, 'like')}
                            aria-pressed={liked}
                            className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                              liked
                                ? 'bg-[#D4AF37] text-[#090A0D]'
                                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>Endorse</span>
                            <span className="font-mono tabular-nums">{post.likesCount}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleReact(post.id, 'solidarity')}
                            aria-pressed={solidarity}
                            className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                              solidarity
                                ? 'bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D]'
                                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <Heart className="w-3.5 h-3.5" />
                            <span>Solidarity</span>
                            <span className="font-mono tabular-nums">{post.solidarityCount}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setOpenComments((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                            }
                            aria-expanded={commentsOpen}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.06] rounded-lg cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Reply</span>
                            <span className="font-mono tabular-nums">{post.commentsCount}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleSave(post.id)}
                            aria-pressed={isSaved}
                            className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                              isSaved
                                ? 'text-amber-700 dark:text-[#D4AF37] bg-amber-50 dark:bg-[#D4AF37]/15'
                                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <Bookmark className="w-3.5 h-3.5" />
                            <span>{isSaved ? 'Saved' : 'Save'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSharePost(post)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.06] rounded-lg cursor-pointer"
                          >
                            {copiedId === post.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                <span className="text-emerald-600 dark:text-[#10B981]">Copied</span>
                              </>
                            ) : (
                              <>
                                <Share2 className="w-3.5 h-3.5" />
                                <span className="font-mono tabular-nums">{post.sharesCount}</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setFlaggingId(flaggingId === post.id ? null : post.id)
                            }
                            aria-label="Report abuse or moderation concern"
                            className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg cursor-pointer"
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Report</span>
                          </button>
                        </div>
                      </div>

                      {/* Inline Moderation / Abuse Reporting Form */}
                      {flaggingId === post.id && (
                        <form
                          onSubmit={(e) => handleSubmitFlag(e, post)}
                          className="pt-3 border-t border-stone-200 dark:border-white/10 flex flex-col sm:flex-row gap-2"
                        >
                          <input
                            type="text"
                            required
                            minLength={4}
                            value={flagReason}
                            onChange={(e) => setFlagReason(e.target.value)}
                            placeholder="Reason for Moderation Team review (e.g., PII risk, unverified defamation)..."
                            className="flex-1 px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-rose-400/50 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              className="px-3 py-2 text-xs font-semibold rounded-lg bg-rose-700 text-white cursor-pointer"
                            >
                              Send to Moderation
                            </button>
                            <button
                              type="button"
                              onClick={() => setFlaggingId(null)}
                              className="px-2.5 py-2 text-xs text-stone-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}

                      {/* Comments Thread */}
                      {commentsOpen && (
                        <div className="pt-3 border-t border-stone-200 dark:border-white/10 space-y-3">
                          {post.comments.length === 0 ? (
                            <p className="text-xs text-stone-500 dark:text-stone-400">
                              No replies yet. Add verified context or constructive support below.
                            </p>
                          ) : (
                            <ul className="space-y-2.5">
                              {post.comments.map((cmt) => (
                                <li
                                  key={cmt.id}
                                  className="p-3 bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 rounded-lg"
                                >
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">
                                      {cmt.authorName}
                                      {cmt.authorRole ? ` · ${cmt.authorRole}` : ''}
                                    </span>
                                    <span className="text-[11px] text-stone-500 dark:text-stone-400">
                                      {formatTimestamp(cmt.createdAt)}
                                    </span>
                                  </div>
                                  <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                                    {cmt.body}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          )}

                          <form
                            onSubmit={(e) => handleCommentSubmit(e, post.id)}
                            className="flex items-center gap-2"
                          >
                            <input
                              type="text"
                              aria-label={`Add a comment to ${post.title}`}
                              value={commentDrafts[post.id] || ''}
                              onChange={(e) =>
                                setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                              }
                              placeholder="Write a reply..."
                              maxLength={600}
                              className="flex-1 px-3 py-2 text-xs bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
                            />
                            <button
                              type="submit"
                              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
                            >
                              Reply
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Rail: Trending Topics, Report Status Tracker, Community Guidelines, Helplines */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Trending Topics */}
          <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/25 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-amber-800 dark:text-[#D4AF37]">
              Trending Topics
            </h2>
            <ul className="divide-y divide-stone-200 dark:divide-white/10">
              {TRENDING_TOPICS.map((t) => (
                <li key={t.tag} className="py-2 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => setSearchQuery(t.tag)}
                    className="w-full flex items-center justify-between text-left hover:text-[#D4AF37] cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">
                      {t.tag}
                    </span>
                    <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400">
                      {t.count}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/* Report Status Quick Lookup */}
          <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/25 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                Report Status Lookup
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('metrics')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-[#10B981] hover:underline"
              >
                <span>All Cases</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Enter your zero-knowledge tracking code (e.g. <span className="font-mono">ANON-4M9K2X</span>):
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (quickTrackCode.trim()) onInspectCode(quickTrackCode.trim().toUpperCase());
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={quickTrackCode}
                onChange={(e) => setQuickTrackCode(e.target.value)}
                placeholder="ANON-XXXXXX"
                className="flex-1 px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
              />
              <button
                type="submit"
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
              >
                Track
              </button>
            </form>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-stone-200 dark:border-white/10">
              <div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Logged Cases</div>
                <div className="font-mono text-lg font-bold text-stone-900 dark:text-[#F4F1EA] tabular-nums">
                  {metrics.totalReports}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Resolution Rate</div>
                <div className="font-mono text-lg font-bold text-emerald-700 dark:text-[#10B981] tabular-nums">
                  {metrics.resolutionRatePct}%
                </div>
              </div>
            </div>
          </section>

          {/* Community Guidelines */}
          <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-[#D4AF37]/25 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-amber-800 dark:text-[#D4AF37] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>Community Guidelines</span>
            </h2>
            <ol className="space-y-2 text-xs text-stone-600 dark:text-stone-300 list-decimal pl-4 leading-relaxed">
              {COMMUNITY_GUIDELINES.map((rule, i) => (
                <li key={i}>{rule}</li>
              ))}
            </ol>
          </section>

          {/* Emergency Helplines */}
          <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-stone-900 dark:text-[#F4F1EA]">
              <PhoneCall className="w-4 h-4 text-emerald-600 dark:text-[#10B981] shrink-0" />
              <h2 className="text-sm font-display font-bold">24/7 Emergency &amp; Reporting Lines</h2>
            </div>
            <ul className="divide-y divide-stone-200 dark:divide-white/10">
              {EMERGENCY_CONTACTS.map((contact) => (
                <li key={contact.name} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">
                      {contact.name}
                    </span>
                    <span className="text-xs font-mono font-semibold text-amber-700 dark:text-[#D4AF37] tabular-nums">
                      {contact.number}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                    {contact.detail}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
