import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  EyeOff,
  Film,
  Heart,
  Image as ImageIcon,
  MessageSquare,
  PhoneCall,
  Search,
  Send,
  Share2,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react';
import {
  POST_CATEGORIES,
  PROVINCES,
  type AccountabilityMetrics,
  type CivicPost,
  type PostCategory,
  type Province,
  type UserProfile,
} from '../types/civic';
import { EMERGENCY_CONTACTS } from '../data/seedData';
import { CivicImage } from './CivicImage';
import type { AppView } from './TopNav';

interface FeedViewProps {
  posts: CivicPost[];
  metrics: AccountabilityMetrics;
  profile: UserProfile;
  loading: boolean;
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
    mediaType: 'text' | 'image' | 'reel';
    mediaUrl?: string;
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
  onCreatePost,
  onReact,
  onShare,
  onAddComment,
  onNavigate,
  onOpenReels,
}: FeedViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | PostCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Composer state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<PostCategory>('Government Corruption & Lawlessness');
  const [province, setProvince] = useState<Province>(profile.province);
  const [mediaType, setMediaType] = useState<'text' | 'image' | 'reel'>('text');
  const [mediaUrl, setMediaUrl] = useState('');
  const [postAnonymous, setPostAnonymous] = useState<boolean>(profile.anonymousByDefault);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [submittingPost, setSubmittingPost] = useState(false);

  // Per-post interactive states
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [solidarityIds, setSolidarityIds] = useState<Record<string, boolean>>({});
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (categoryFilter !== 'All' && post.category !== categoryFilter) return false;
      if (q) {
        const hay = `${post.title} ${post.content} ${post.province} ${post.authorName} ${post.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, categoryFilter, searchQuery]);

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
        mediaUrl: mediaType !== 'text' ? mediaUrl.trim() || PRESET_MEDIA[0].url : undefined,
      });
      setTitle('');
      setContent('');
      setMediaUrl('');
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
      // Clipboard may be blocked in headless contexts; still provide clean UI feedback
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {/* Editorial Header Banner */}
      <div className="mb-6 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-rose-700 dark:text-rose-400 mb-1">
            South Africa Civic Accountability Feed
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-950 dark:text-white">
            GBV &amp; GCL Transparency and Accountability
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Share verified community updates, watch field dispatch reels, coordinate in live channels, or submit zero-knowledge encrypted incident reports.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500 rounded-lg transition-colors whitespace-nowrap"
          >
            File Zero-Knowledge Report
          </button>
          <button
            type="button"
            onClick={() => onNavigate('metrics')}
            className="px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Live Metrics
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Post Composer */}
          <section
            aria-label="Create civic update"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3.5">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Share an Update or Field Evidence
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={postAnonymous}
                  onChange={(e) => setPostAnonymous(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-rose-700 focus:ring-rose-600"
                />
                <EyeOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Post Anonymously</span>
              </label>
            </div>

            <form onSubmit={handlePublishPost} className="space-y-3">
              <div>
                <label htmlFor="feed-post-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Update Headline
                </label>
                <input
                  id="feed-post-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Ward 14 Clinic Water Supply Audit Findings"
                  maxLength={160}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-600"
                />
              </div>

              <div>
                <label htmlFor="feed-post-content" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Details &amp; Context
                </label>
                <textarea
                  id="feed-post-content"
                  rows={2}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Describe what happened, verified observations, or community support needed. Never expose survivor identities."
                  maxLength={2000}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="feed-post-category" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    id="feed-post-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PostCategory)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-600"
                  >
                    {POST_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="feed-post-province" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Province
                  </label>
                  <select
                    id="feed-post-province"
                    value={province}
                    onChange={(e) => setProvince(e.target.value as Province)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-600"
                  >
                    {PROVINCES.map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="feed-post-media-type" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Format
                  </label>
                  <select
                    id="feed-post-media-type"
                    value={mediaType}
                    onChange={(e) => setMediaType(e.target.value as 'text' | 'image' | 'reel')}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-600"
                  >
                    <option value="text">Text Update</option>
                    <option value="image">Photo Evidence</option>
                    <option value="reel">Video Reel</option>
                  </select>
                </div>
              </div>

              {mediaType !== 'text' && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="feed-media-url" className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      {mediaType === 'reel' ? <Film className="w-3.5 h-3.5" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      <span>Media Visual Path or URL</span>
                    </label>
                    <span className="text-xs text-slate-500">Pick documentary preset or paste URL</span>
                  </div>
                  <input
                    id="feed-media-url"
                    type="text"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="/src/assets/images/civic_hero_assembly_1797196934392.jpg"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap gap-2">
                    {PRESET_MEDIA.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setMediaUrl(preset.url)}
                        className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                          mediaUrl === preset.url
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {composerError && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {composerError}
                </p>
              )}

              <div className="flex items-center justify-between gap-4 pt-1">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Posting as{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {postAnonymous ? 'Anonymous Whistleblower' : profile.displayName}
                  </span>
                </p>
                <button
                  type="submit"
                  disabled={submittingPost}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  <span>{submittingPost ? 'Publishing...' : 'Publish Update'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Search & Category Segmented Filter */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search civic feed posts"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search updates by province, municipality, or topic..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>

            <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
              {(['All', ...POST_CATEGORIES] as const).map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Feed List */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((skeleton) => (
                <div
                  key={skeleton}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3 animate-pulse"
                >
                  <div className="h-4 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-6 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-20 w-full bg-slate-100 dark:bg-slate-800/60 rounded" />
                </div>
              ))}
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
              <p className="text-base font-medium text-slate-900 dark:text-white">
                No updates match your current filter
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Try clearing the search query or switching back to all categories.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('All');
                  setSearchQuery('');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 rounded-lg"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="space-y-5" data-testid="feed-posts-list">
              {filteredPosts.map((post) => {
                const liked = Boolean(likedIds[post.id]);
                const solidarity = Boolean(solidarityIds[post.id]);
                const commentsOpen = Boolean(openComments[post.id]);

                return (
                  <article
                    key={post.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                  >
                    <div className="p-5 sm:p-6 space-y-4">
                      {/* Author & Unboxed Metadata */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          {post.authorAvatar && !post.isAnonymous ? (
                            <CivicImage
                              src={post.authorAvatar}
                              alt={post.authorName}
                              className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-300">
                              {post.isAnonymous ? 'AW' : post.authorName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {post.authorName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {post.authorRole} · {post.province} · {formatTimestamp(post.createdAt)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-medium shrink-0 text-slate-700 dark:text-slate-300">
                          {post.verificationStatus === 'Verified Evidence' && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          )}
                          <span>{post.verificationStatus}</span>
                        </div>
                      </div>

                      {/* Headline, Category Kicker & Body */}
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-rose-700 dark:text-rose-400">
                          {post.category}
                        </p>
                        <h3 className="text-lg font-display font-bold text-slate-950 dark:text-white leading-snug">
                          {post.title}
                        </h3>
                        <p className="text-sm sm:text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed">
                          {post.content}
                        </p>
                      </div>

                      {/* Media Slot */}
                      {post.mediaType === 'image' && post.mediaUrl && (
                        <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                          <CivicImage
                            src={post.mediaUrl}
                            alt={post.title}
                            className="w-full h-72 object-cover"
                            fallbackTitle={post.title}
                          />
                        </div>
                      )}

                      {post.mediaType === 'reel' && (
                        <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950">
                          <CivicImage
                            src={post.mediaUrl}
                            alt={post.title}
                            className="w-full h-72 object-cover opacity-80"
                            fallbackTitle={post.title}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex flex-col justify-end p-5">
                            <p className="text-xs font-mono text-slate-200 mb-1">
                              Field Reel · {post.reelDurationSec || 24}s
                            </p>
                            <button
                              type="button"
                              onClick={() => onOpenReels(post.id)}
                              className="self-start inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-white hover:bg-slate-100 rounded-lg transition-colors"
                            >
                              <Film className="w-4 h-4" />
                              <span>Watch in Reels Player</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Action Bar */}
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1 sm:gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleReact(post.id, 'like')}
                            aria-pressed={liked}
                            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                              liked
                                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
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
                            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                              solidarity
                                ? 'bg-rose-700 text-white dark:bg-rose-600'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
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
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Comments</span>
                            <span className="font-mono tabular-nums">{post.commentsCount}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSharePost(post)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                        >
                          {copiedId === post.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700 dark:text-emerald-400">Link Copied</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3.5 h-3.5" />
                              <span>Share</span>
                              <span className="font-mono tabular-nums">{post.sharesCount}</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Comments Thread */}
                      {commentsOpen && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                          {post.comments.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              No comments yet. Add verified context or constructive support below.
                            </p>
                          ) : (
                            <ul className="space-y-2.5">
                              {post.comments.map((cmt) => (
                                <li
                                  key={cmt.id}
                                  className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 rounded-lg"
                                >
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                      {cmt.authorName}
                                      {cmt.authorRole ? ` · ${cmt.authorRole}` : ''}
                                    </span>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {formatTimestamp(cmt.createdAt)}
                                    </span>
                                  </div>
                                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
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
                              placeholder="Write a comment..."
                              maxLength={600}
                              className="flex-1 px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-600"
                            />
                            <button
                              type="submit"
                              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 rounded-lg whitespace-nowrap"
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

        {/* Right Accountability & Emergency Rail */}
        <aside className="lg:col-span-4 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Accountability Snapshot
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('metrics')}
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline"
              >
                <span>Full Analytics</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1">
              <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total Reports</p>
                <p className="text-2xl font-display font-bold text-slate-950 dark:text-white font-mono tabular-nums mt-0.5">
                  {metrics.totalReports}
                </p>
              </div>
              <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Resolution Rate</p>
                <p className="text-2xl font-display font-bold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
                  {metrics.resolutionRatePct}%
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Median Response</p>
                <p className="text-lg font-display font-semibold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                  {metrics.medianResponseHours}h
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Escalated Cases</p>
                <p className="text-lg font-display font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums mt-0.5">
                  {metrics.escalatedCount}
                </p>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
              <h2 className="text-sm font-display font-bold">Zero-Knowledge Intake</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Report gender-based violence, bribery, or police misconduct with client-side AES-256-GCM encryption and zero-knowledge tracking codes.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 rounded-lg transition-colors"
            >
              Open Encrypted Reporting Portal
            </button>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <PhoneCall className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
              <h2 className="text-sm font-display font-bold">24/7 Emergency Helplines</h2>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {EMERGENCY_CONTACTS.map((contact) => (
                <li key={contact.name} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {contact.name}
                    </span>
                    <span className="text-xs font-mono font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                      {contact.number}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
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
