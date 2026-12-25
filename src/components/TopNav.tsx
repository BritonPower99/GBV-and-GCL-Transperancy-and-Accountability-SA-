import React, { useState } from 'react';
import {
  Activity,
  Bot,
  FileSearch,
  FolderKanban,
  Globe,
  Home,
  Layers,
  LayoutGrid,
  Menu,
  MessageSquare,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCircle2,
  Video,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export type AppView =
  | 'home'
  | 'feed'
  | 'reels'
  | 'media'
  | 'social_apis'
  | 'workspace'
  | 'metrics'
  | 'evidence'
  | 'assistant'
  | 'scam_shield'
  | 'chat'
  | 'report'
  | 'admin'
  | 'profile';

interface TopNavProps {
  activeView: AppView;
  isOrgAdmin: boolean;
  unreadAlertsCount: number;
  onNavigate: (view: AppView) => void;
}

const PRIMARY_TOP_LINKS: Array<{ id: AppView; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'feed', label: 'Community' },
  { id: 'reels', label: 'Reels' },
  { id: 'metrics', label: 'Accountability' },
  { id: 'assistant', label: 'AI Assistant' },
];

const MOBILE_ALL_MODULES: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'feed', label: 'Community Feed', icon: LayoutGrid },
  { id: 'reels', label: 'Reels & Research', icon: Video },
  { id: 'media', label: 'Media Hub', icon: Layers },
  { id: 'social_apis', label: 'Social APIs Hub', icon: Globe },
  { id: 'workspace', label: 'Google Workspace', icon: FolderKanban },
  { id: 'metrics', label: 'Accountability', icon: Activity },
  { id: 'evidence', label: 'Evidence Centre', icon: FileSearch },
  { id: 'assistant', label: 'AI Legal Assistant', icon: Bot },
  { id: 'scam_shield', label: 'Scam Shield', icon: Shield },
  { id: 'chat', label: 'Live Chat', icon: MessageSquare },
  { id: 'report', label: 'Report Incident', icon: ShieldAlert },
  { id: 'admin', label: 'Org Admin Desk', icon: ShieldCheck },
  { id: 'profile', label: 'Profile & Theme', icon: UserCircle2 },
];

export function TopNav({
  activeView,
  isOrgAdmin,
  unreadAlertsCount,
  onNavigate,
}: TopNavProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-stone-200 dark:border-white/10 bg-white/95 dark:bg-[#090A0D]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Identity */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 text-left shrink-0 whitespace-nowrap group"
          >
            <BrandLogo size="md" />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-tight text-stone-900 dark:text-[#F4F1EA] leading-tight">
                GBV &amp; GCL
              </div>
              <div className="text-[11px] font-medium tracking-wide text-amber-700 dark:text-[#D4AF37] leading-tight">
                Transparency SA
              </div>
            </div>
          </button>

          {/* Zone 2: 5 Single-Line Primary Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1"
          >
            {PRIMARY_TOP_LINKS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`px-3.5 py-2 text-xs font-semibold tracking-wide rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-amber-800 dark:text-[#D4AF37] bg-amber-50 dark:bg-white/[0.06] border border-amber-300/60 dark:border-[#D4AF37]/40'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-950 dark:hover:text-[#F4F1EA] hover:bg-stone-100 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action CTA + Mobile Drawer Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-emerald-700 hover:bg-emerald-600 dark:bg-[#10B981] dark:hover:bg-[#059669] text-white dark:text-[#090A0D] transition-colors cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Report Incident</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Open platform menu"
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-stone-200 dark:border-white/15 text-stone-700 dark:text-stone-200"
            >
              {drawerOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Full-Module Drawer */}
        {drawerOpen && (
          <div className="md:hidden border-t border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] px-4 py-3 grid grid-cols-2 gap-2">
            {MOBILE_ALL_MODULES.map((mod) => {
              const Icon = mod.icon;
              const active = activeView === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    onNavigate(mod.id);
                    setDrawerOpen(false);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium text-left border ${
                    active
                      ? 'border-amber-400/60 dark:border-[#D4AF37]/50 bg-amber-50 dark:bg-[#D4AF37]/10 text-amber-900 dark:text-[#D4AF37]'
                      : 'border-stone-200 dark:border-white/10 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{mod.label}</span>
                  </span>
                  {mod.id === 'admin' && isOrgAdmin && unreadAlertsCount > 0 && (
                    <span className="text-[10px] font-mono text-emerald-500 font-bold">
                      {unreadAlertsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-stone-200 dark:border-white/10 bg-white/95 dark:bg-[#090A0D]/95 backdrop-blur-md grid grid-cols-5"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'feed', label: 'Community', icon: LayoutGrid },
            { id: 'report', label: 'Report', icon: ShieldAlert },
            { id: 'reels', label: 'Reels', icon: Video },
            { id: 'profile', label: 'Profile', icon: UserCircle2 },
          ] as Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`py-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active
                  ? 'text-amber-700 dark:text-[#D4AF37]'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
