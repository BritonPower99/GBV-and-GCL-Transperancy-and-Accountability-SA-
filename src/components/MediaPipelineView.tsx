import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileAudio,
  FileImage,
  FileText,
  Film,
  Lock,
  Maximize2,
  Pause,
  Play,
  Search,
  ShieldAlert,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { EditorialClassification, MediaAssetFull } from '../types/media';
import { EDITORIAL_CLASSIFICATIONS } from '../types/media';
import { useAuth } from '../contexts/AuthContext';

export function MediaPipelineView() {
  const { profile } = useAuth();

  const [assets, setAssets] = useState<MediaAssetFull[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'gallery' | 'audio' | 'dispatches' | 'upload'>('gallery');
  const [searchQuery, setSearchQuery] = useState('');
  const [classificationFilter, setClassificationFilter] = useState<string>('ALL');

  // Lightbox state
  const [lightboxAssetId, setLightboxAssetId] = useState<string | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const touchStartX = useRef<number | null>(null);

  // Audio player state
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Upload intake state
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDesc, setUploadDesc] = useState('');
  const [uploadAttribution, setUploadAttribution] = useState('');
  const [uploadCategory, setUploadCategory] = useState('community-media');
  const [uploadClassification, setUploadClassification] = useState<EditorialClassification>(
    'Community-submitted material'
  );
  const [uploadConsent, setUploadConsent] = useState(false);
  const [uploadConfidential, setUploadConfidential] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    size: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{
    ok: boolean;
    message: string;
    jobId?: string;
    status?: string;
  } | null>(null);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (classificationFilter !== 'ALL') params.set('classification', classificationFilter);
      const resp = await fetch(`/api/v1/media?${params.toString()}`);
      const data = (await resp.json()) as { ok?: boolean; assets?: MediaAssetFull[]; error?: string };
      if (!resp.ok) throw new Error(data.error || 'Failed to load public media library.');
      setAssets(data.assets || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load media assets.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, classificationFilter]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const galleryAssets = useMemo(
    () => assets.filter((a) => a.mediaType === 'image'),
    [assets]
  );
  const audioAssets = useMemo(
    () => assets.filter((a) => a.mediaType === 'audio'),
    [assets]
  );

  const lightboxIndex = useMemo(
    () => galleryAssets.findIndex((a) => a.id === lightboxAssetId),
    [galleryAssets, lightboxAssetId]
  );
  const lightboxAsset = lightboxIndex >= 0 ? galleryAssets[lightboxIndex] : null;

  // Accessible Lightbox Keyboard Navigation
  useEffect(() => {
    if (!lightboxAsset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxAssetId(null);
      } else if (e.key === 'ArrowRight') {
        const next = galleryAssets[(lightboxIndex + 1) % galleryAssets.length];
        if (next) {
          setLightboxAssetId(next.id);
          setLightboxZoom(1);
        }
      } else if (e.key === 'ArrowLeft') {
        const prev = galleryAssets[(lightboxIndex - 1 + galleryAssets.length) % galleryAssets.length];
        if (prev) {
          setLightboxAssetId(prev.id);
          setLightboxZoom(1);
        }
      } else if (e.key === '+' || e.key === '=') {
        setLightboxZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        setLightboxZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxAsset, lightboxIndex, galleryAssets]);

  const currentAudio = useMemo(
    () => audioAssets.find((a) => a.id === activeAudioId) || audioAssets[0] || null,
    [audioAssets, activeAudioId]
  );

  const handleToggleAudio = (assetId: string) => {
    const el = audioRef.current;
    if (!el) return;
    if (activeAudioId !== assetId) {
      setActiveAudioId(assetId);
      setAudioTime(0);
      setTimeout(() => {
        void audioRef.current?.play().catch(() => undefined);
        setAudioPlaying(true);
      }, 60);
      return;
    }
    if (el.paused) {
      void el.play().catch(() => undefined);
      setAudioPlaying(true);
    } else {
      el.pause();
      setAudioPlaying(false);
    }
  };

  const handleSeekAudio = (sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = sec;
    setAudioTime(sec);
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setSelectedFile({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64: result,
        size: file.size,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadNotice(null);
    if (!selectedFile) {
      setUploadNotice({ ok: false, message: 'Select an image, video, or audio file first.' });
      return;
    }
    setUploading(true);
    try {
      const resp = await fetch('/api/v1/media/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId: uploadConfidential ? 'src-community-upload' : 'src-powerdev-member',
          uploaderUid: profile.uid,
          uploaderName: profile.anonymousByDefault ? 'Protected Contributor' : profile.displayName,
          categorySlug: uploadConfidential ? 'confidential-evidence' : uploadCategory,
          title: uploadTitle.trim(),
          description: uploadDesc.trim(),
          filename: selectedFile.name,
          mimeType: selectedFile.mimeType,
          contentBase64: selectedFile.base64,
          attributionCreator: profile.anonymousByDefault ? 'Protected Contributor' : profile.displayName,
          attributionOrg: 'POWERDEV Community',
          attributionText: uploadAttribution.trim(),
          consentConfirmed: uploadConsent,
          editorialClassification: uploadClassification,
          privacyClassification: uploadConfidential ? 'Confidential' : 'Public',
          isConfidentialEvidence: uploadConfidential,
          tags: [uploadCategory, 'civic-media'],
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        result?: {
          jobId: string;
          status: string;
          duplicate?: boolean;
          duplicateOfAssetId?: string | null;
          duplicateReason?: string;
        };
      };
      if (!resp.ok || !data.ok) {
        setUploadNotice({
          ok: false,
          message: data.error || 'Upload was quarantined or failed validation.',
          jobId: data.result?.jobId,
          status: data.result?.status,
        });
        return;
      }

      if (data.result?.duplicate) {
        setUploadNotice({
          ok: true,
          message: `Duplicate detected (${data.result.duplicateReason || 'matched existing asset'}) — linked cleanly to ${data.result.duplicateOfAssetId}.`,
          jobId: data.result.jobId,
          status: data.result.status,
        });
      } else {
        setUploadNotice({
          ok: true,
          message: uploadConfidential
            ? 'Encrypted & isolated in Confidential Vault (excluded from public feeds). Signed access required.'
            : 'Validated, derivatives generated, and queued for Stage 4 Editorial Verification.',
          jobId: data.result?.jobId,
          status: data.result?.status,
        });
      }
      setUploadTitle('');
      setUploadDesc('');
      setUploadAttribution('');
      setSelectedFile(null);
      setUploadConsent(false);
    } catch (err) {
      setUploadNotice({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to submit upload.',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
              Five-Stage Verified Media Pipeline
            </div>
            <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
              Public Media Hub, Galleries &amp; Audio Briefings
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-1">
              Verified public-interest imagery, vertical documentary reels, accessible podcasts with synced transcripts, and rights-checked uploads.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] self-start whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Submit Verified Media</span>
          </button>
        </div>

        {/* Filter & Navigation Controls */}
        <div className="flex flex-col gap-3 pt-3 border-t border-stone-200 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-stone-100 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10">
            {(
              [
                { id: 'gallery', label: `Image Gallery (${galleryAssets.length})`, icon: FileImage },
                { id: 'audio', label: `Audio & Podcasts (${audioAssets.length})`, icon: FileAudio },
                { id: 'dispatches', label: `All Dispatches (${assets.length})`, icon: FileText },
                { id: 'upload', label: 'Upload Intake', icon: Upload },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#181B23] text-stone-900 dark:text-[#D4AF37]'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search titles, tags, transcripts..."
                aria-label="Search public media library"
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D] w-full"
              />
            </div>
            <select
              value={classificationFilter}
              onChange={(e) => setClassificationFilter(e.target.value)}
              aria-label="Filter by editorial classification"
              className="px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            >
              <option value="ALL">All Classifications</option>
              {EDITORIAL_CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* TAB 1: IMAGE GALLERY WITH ACCESSIBLE LIGHTBOX */}
      {activeTab === 'gallery' && (
        <section aria-label="Verified image gallery" className="space-y-4">
          {loading ? (
            <div className="p-8 text-center text-xs text-stone-500">Loading verified gallery derivatives...</div>
          ) : galleryAssets.length === 0 ? (
            <div className="p-8 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] text-center text-xs text-stone-500">
              No public gallery images match your search criteria.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {galleryAssets.map((item) => {
                const thumbUrl =
                  item.derivatives.find((d) => d.variant === 'responsive_960')?.deliveryUrl ||
                  item.derivatives.find((d) => d.variant === 'thumbnail')?.deliveryUrl ||
                  item.cdnUrl ||
                  `/api/v1/media/stream/${item.id}`;
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxAssetId(item.id);
                        setLightboxZoom(1);
                      }}
                      className="relative aspect-[16/10] bg-[#090A0D] overflow-hidden group cursor-pointer text-left"
                      aria-label={`Open lightbox for ${item.title}`}
                    >
                      <img
                        src={thumbUrl}
                        alt={item.metadata?.accessibilityAlt || item.title}
                        loading="lazy"
                        onError={(e) => {
                          const fallback = item.derivatives.find((d) => d.variant === 'thumbnail')?.deliveryUrl;
                          if (fallback && e.currentTarget.src !== new URL(fallback, window.location.origin).href) {
                            e.currentTarget.src = fallback;
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-3 right-3 w-8 h-8 rounded-lg bg-black/70 text-[#F4F1EA] flex items-center justify-center border border-white/15">
                        <Maximize2 className="w-3.5 h-3.5" />
                      </span>
                    </button>
                    <div className="p-5 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-mono text-amber-700 dark:text-[#D4AF37]">
                          {item.editorialClassification} · {item.sourceName || 'Verified Partner'}
                        </div>
                        <h2 className="text-base font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                          {item.title}
                        </h2>
                        <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                      <div className="pt-3 border-t border-stone-200 dark:border-white/10 flex items-center justify-between text-[11px] text-stone-500 font-mono">
                        <span className="truncate">{item.attribution?.attributionText || item.uploaderName}</span>
                        <span className="shrink-0">{item.license?.licenseCode || 'CC-BY-4.0'}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: ACCESSIBLE AUDIO & PODCAST PLAYER WITH SYNCED TRANSCRIPT */}
      {activeTab === 'audio' && (
        <section aria-label="Accessible audio and podcast briefings" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {audioAssets.map((item) => {
              const selected = currentAudio?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleToggleAudio(item.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                    selected
                      ? 'border-[#D4AF37] bg-amber-50/60 dark:bg-[#D4AF37]/10'
                      : 'border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-emerald-700 dark:text-[#10B981]">
                    <span>{item.editorialClassification}</span>
                    <span className="tabular-nums">{item.durationSec || 12}s</span>
                  </div>
                  <div className="text-sm font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                    {item.title}
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400 line-clamp-2">
                    {item.description}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {currentAudio ? (
              <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-6 space-y-5">
                <audio
                  ref={audioRef}
                  src={currentAudio.cdnUrl || `/api/v1/media/stream/${currentAudio.id}`}
                  onTimeUpdate={(e) => setAudioTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration || currentAudio.durationSec || 12)}
                  onEnded={() => setAudioPlaying(false)}
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-amber-700 dark:text-[#D4AF37]">
                      {currentAudio.editorialClassification} · {currentAudio.license?.licenseCode}
                    </div>
                    <h2 className="text-lg font-display font-bold text-stone-900 dark:text-[#F4F1EA] mt-0.5">
                      {currentAudio.title}
                    </h2>
                  </div>
                  {currentAudio.license?.downloadPermitted && (
                    <a
                      href={currentAudio.cdnUrl || `/api/v1/media/stream/${currentAudio.id}`}
                      download={currentAudio.originalFilename}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-white/15 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Audio</span>
                    </a>
                  )}
                </div>

                {/* Waveform & Transport Controls */}
                <div className="p-4 rounded-xl bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-3">
                  <div className="flex items-end gap-1 h-12" aria-hidden="true">
                    {(currentAudio.derivatives.find((d) => d.variant === 'waveform')?.waveformPeaks || [30, 60, 80, 45, 70, 55, 90, 40]).map((pk, idx, arr) => {
                      const pct = audioDuration > 0 ? audioTime / audioDuration : 0;
                      const activeBar = idx / arr.length <= pct;
                      return (
                        <div
                          key={idx}
                          style={{ height: `${Math.max(18, pk)}%` }}
                          className={`flex-1 rounded-sm transition-colors ${
                            activeBar ? 'bg-[#D4AF37]' : 'bg-stone-300 dark:bg-white/15'
                          }`}
                        />
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleAudio(currentAudio.id)}
                      aria-label={audioPlaying ? 'Pause audio briefing' : 'Play audio briefing'}
                      className="w-10 h-10 rounded-full bg-[#D4AF37] text-[#090A0D] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {audioPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                    <input
                      type="range"
                      aria-label="Audio playback position"
                      min={0}
                      max={audioDuration || currentAudio.durationSec || 12}
                      step={0.1}
                      value={audioTime}
                      onChange={(e) => handleSeekAudio(Number(e.target.value))}
                      className="flex-1 accent-[#D4AF37] cursor-pointer"
                    />
                    <span className="font-mono text-xs tabular-nums text-stone-500">
                      {audioTime.toFixed(1)}s / {(audioDuration || currentAudio.durationSec || 12).toFixed(0)}s
                    </span>
                  </div>
                </div>

                {/* Synced Interactive Transcript */}
                <div className="space-y-2">
                  <div className="text-xs font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Synced Transcript ({currentAudio.transcript?.language || 'en-ZA'})
                  </div>
                  <div className="space-y-1.5">
                    {(currentAudio.transcript?.segments || []).map((seg, idx) => {
                      const activeSeg = audioTime >= seg.startSec && audioTime < seg.endSec;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSeekAudio(seg.startSec)}
                          className={`w-full text-left p-2.5 rounded-lg text-xs border transition-colors cursor-pointer flex gap-3 ${
                            activeSeg
                              ? 'border-[#10B981]/60 bg-emerald-50 dark:bg-[#10B981]/10 text-stone-900 dark:text-[#F4F1EA]'
                              : 'border-stone-200 dark:border-white/10 text-stone-600 dark:text-stone-400'
                          }`}
                        >
                          <span className="font-mono text-[11px] text-amber-700 dark:text-[#D4AF37] shrink-0 tabular-nums">
                            {seg.startSec}s–{seg.endSec}s
                          </span>
                          <span>{seg.text}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 rounded-xl border border-stone-200 dark:border-white/10 text-xs text-stone-500">
                No audio briefings available.
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: ALL NEWS, INSTITUTIONAL & CAMPAIGN DISPATCHES */}
      {activeTab === 'dispatches' && (
        <section aria-label="Verified media dispatches" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {assets.map((asset) => (
            <article
              key={asset.id}
              className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-amber-700 dark:text-[#D4AF37]">
                <span>{asset.editorialClassification}</span>
                <span>{asset.mediaType.toUpperCase()}</span>
              </div>
              <h2 className="text-base font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                {asset.title}
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                {asset.description}
              </p>
              {asset.metadata?.aiSummary && (
                <div className="p-2.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 text-[11px] text-stone-600 dark:text-stone-300">
                  <span className="font-mono text-emerald-700 dark:text-[#10B981]">AI Advisory Summary: </span>
                  {asset.metadata.aiSummary}
                </div>
              )}
              <div className="pt-2 border-t border-stone-200 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-stone-500">
                <span>{asset.attribution?.attributionText || asset.uploaderName}</span>
                <span className="tabular-nums">{asset.viewCount} views</span>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* TAB 4: FIVE-STAGE UPLOAD & INTAKE GATEWAY */}
      {activeTab === 'upload' && (
        <section aria-label="Authorized media upload intake">
          <form
            onSubmit={handleSubmitUpload}
            className="max-w-3xl rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-white/10">
              <div>
                <h2 className="text-base font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                  Submit Media Through 5-Stage Security &amp; Verification Pipeline
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  All files undergo binary magic-byte scanning, SHA-256 deduplication, metadata stripping, and editorial verification before public delivery.
                </p>
              </div>
              <Film className="w-5 h-5 text-[#D4AF37] shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="up-title" className="block text-xs font-medium mb-1">
                  Asset Title
                </label>
                <input
                  id="up-title"
                  required
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Headline describing the civic photo, reel, or audio..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
              <div>
                <label htmlFor="up-class" className="block text-xs font-medium mb-1">
                  Editorial Source Classification
                </label>
                <select
                  id="up-class"
                  value={uploadClassification}
                  onChange={(e) => setUploadClassification(e.target.value as EditorialClassification)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                >
                  {EDITORIAL_CLASSIFICATIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="up-attr" className="block text-xs font-medium mb-1">
                  Mandatory Source Attribution Credit
                </label>
                <input
                  id="up-attr"
                  required
                  value={uploadAttribution}
                  onChange={(e) => setUploadAttribution(e.target.value)}
                  placeholder="e.g. Photo by Community Civic Monitor (Gauteng)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
              </div>
              <div>
                <label htmlFor="up-cat" className="block text-xs font-medium mb-1">
                  Collection Category
                </label>
                <select
                  id="up-cat"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                >
                  <option value="community-media">Community Media</option>
                  <option value="public-oversight">Public Oversight</option>
                  <option value="gbv-support">GBV Support &amp; Advocacy</option>
                  <option value="legal-briefings">Legal Briefings</option>
                  <option value="audio-podcasts">Audio &amp; Podcasts</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="up-desc" className="block text-xs font-medium mb-1">
                Context &amp; Verification Notes
              </label>
              <textarea
                id="up-desc"
                rows={3}
                value={uploadDesc}
                onChange={(e) => setUploadDesc(e.target.value)}
                placeholder="Date, location, public-interest context, or case reference..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              />
            </div>

            <div>
              <label htmlFor="up-file" className="block text-xs font-medium mb-1">
                Media File (PNG, JPEG, WebP, MP4, WebM, MP3, WAV, OGG, PDF)
              </label>
              <input
                id="up-file"
                type="file"
                accept="image/*,video/*,audio/*,.pdf"
                onChange={handleFilePick}
                className="w-full text-xs file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-[#D4AF37] file:text-[#090A0D] file:font-semibold"
              />
              {selectedFile && (
                <p className="text-[11px] font-mono text-stone-500 mt-1">
                  Selected: {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB · {selectedFile.mimeType})
                </p>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadConsent}
                  onChange={(e) => setUploadConsent(e.target.checked)}
                  className="mt-0.5 accent-[#D4AF37]"
                />
                <span>
                  I confirm I hold rights/permission to share this media, all source attribution is accurate, and POPIA privacy safeguards have been respected.
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadConfidential}
                  onChange={(e) => setUploadConfidential(e.target.checked)}
                  className="mt-0.5 accent-[#10B981]"
                />
                <span className="flex items-center gap-1.5 text-emerald-800 dark:text-[#10B981] font-medium">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Confidential Survivor/Whistleblower Evidence (isolate in Restricted Vault; require expiring signed URLs &amp; block AI/public release)
                  </span>
                </span>
              </label>
            </div>

            {uploadNotice && (
              <div
                role="status"
                className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                  uploadNotice.ok
                    ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : 'border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  {!uploadNotice.ok && <ShieldAlert className="w-4 h-4" />}
                  <span>{uploadNotice.message}</span>
                </div>
                {uploadNotice.jobId && (
                  <div className="font-mono text-[11px]">
                    Job ID: {uploadNotice.jobId} · Status: {uploadNotice.status}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={uploading}
              className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] disabled:opacity-50 cursor-pointer"
            >
              {uploading ? 'Scanning & Processing...' : 'Ingest Into Media Pipeline'}
            </button>
          </form>
        </section>
      )}

      {/* ACCESSIBLE LIGHTBOX MODAL */}
      {lightboxAsset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Lightbox preview: ${lightboxAsset.title}`}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col p-4 sm:p-6"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const diff = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
            if (Math.abs(diff) > 50 && galleryAssets.length > 1) {
              const step = diff > 0 ? -1 : 1;
              const next = galleryAssets[(lightboxIndex + step + galleryAssets.length) % galleryAssets.length];
              if (next) {
                setLightboxAssetId(next.id);
                setLightboxZoom(1);
              }
            }
            touchStartX.current = null;
          }}
        >
          <div className="flex items-center justify-between gap-4 text-[#F4F1EA] pb-3 border-b border-white/10">
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-[#D4AF37]">
                {lightboxAsset.editorialClassification} · {lightboxIndex + 1} / {galleryAssets.length}
              </div>
              <h3 className="text-sm sm:text-base font-display font-bold truncate">
                {lightboxAsset.title}
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Zoom out image"
                onClick={() => setLightboxZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                className="w-9 h-9 rounded-lg border border-white/15 flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Zoom in image"
                onClick={() => setLightboxZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                className="w-9 h-9 rounded-lg border border-white/15 flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Close lightbox"
                onClick={() => setLightboxAssetId(null)}
                className="w-9 h-9 rounded-lg bg-[#D4AF37] text-[#090A0D] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-auto py-4 relative">
            {galleryAssets.length > 1 && (
              <button
                type="button"
                aria-label="Previous gallery image"
                onClick={() => {
                  const prev = galleryAssets[(lightboxIndex - 1 + galleryAssets.length) % galleryAssets.length];
                  if (prev) {
                    setLightboxAssetId(prev.id);
                    setLightboxZoom(1);
                  }
                }}
                className="hidden sm:flex absolute left-2 w-10 h-10 rounded-full bg-black/70 border border-white/20 text-white items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={
                lightboxAsset.derivatives.find((d) => d.variant === 'responsive_960')?.deliveryUrl ||
                lightboxAsset.cdnUrl ||
                `/api/v1/media/stream/${lightboxAsset.id}`
              }
              alt={lightboxAsset.metadata?.accessibilityAlt || lightboxAsset.title}
              style={{ transform: `scale(${lightboxZoom})` }}
              className="max-h-[68vh] max-w-full object-contain rounded-lg transition-transform"
            />

            {galleryAssets.length > 1 && (
              <button
                type="button"
                aria-label="Next gallery image"
                onClick={() => {
                  const next = galleryAssets[(lightboxIndex + 1) % galleryAssets.length];
                  if (next) {
                    setLightboxAssetId(next.id);
                    setLightboxZoom(1);
                  }
                }}
                className="hidden sm:flex absolute right-2 w-10 h-10 rounded-full bg-black/70 border border-white/20 text-white items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="pt-3 border-t border-white/10 text-xs text-stone-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="max-w-3xl">{lightboxAsset.description}</p>
            <div className="font-mono text-[11px] text-[#D4AF37] shrink-0">
              {lightboxAsset.attribution?.attributionText} · {lightboxAsset.license?.licenseCode}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
