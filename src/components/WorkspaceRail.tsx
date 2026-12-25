import React from 'react';
import {
  Activity,
  Bookmark,
  Bot,
  FileSearch,
  FolderKanban,
  Globe,
  Home,
  Layers,
  LayoutGrid,
  Lock,
  MessageSquare,
  Moon,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserCircle2,
  Video,
} from 'lucide-react';
import type { AppView } from './TopNav';

interface WorkspaceRailProps {
  activeView: AppView;
  isOrgAdmin: boolean;
  unreadAlertsCount: number;
  savedCount: number;
  isDark: boolean;
  onToggleTheme: () => void;
  onNavigate: (view: AppView) => void;
  onOpenSaved?: () => void;
}

const WORKSPACE_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home & Charter', icon: Home },
  { id: 'feed', label: 'Community Feed', icon: LayoutGrid },
  { id: 'reels', label: 'Reels & Research', icon: Video },
  { id: 'media', label: 'Media Hub', icon: Layers },
  { id: 'social_apis', label: 'Social APIs Hub', icon: Globe },
  { id: 'workspace', label: 'Google Workspace', icon: FolderKanban },
  { id: 'metrics', label: 'Accountability', icon: Activity },
  { id: 'evidence', label: 'Evidence Centre', icon: FileSearch },
  { id: 'assistant', label: 'AI Legal Assistant', icon: Bot },
  { id: 'scam_shield', label: 'Scam Shield', icon: Shield },
  { id: 'chat', label: 'Live Channels', icon: MessageSquare },
  { id: 'report', label: 'GBV & GCL Intake', icon: ShieldAlert },
  { id: 'admin', label: 'Admin Desk', icon: ShieldCheck },
  { id: 'profile', label: 'Profile & Settings', icon: UserCircle2 },
];

export function WorkspaceRail({
  activeView,
  isOrgAdmin,
  unreadAlertsCount,
  savedCount,
  isDark,
  onToggleTheme,
  onNavigate,
  onOpenSaved,
}: WorkspaceRailProps) {
  return (
    <aside className="hidden lg:flex flex-col gap-3 w-56 shrink-0">
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/20 bg-white dark:bg-[#12141A] p-3">
        <div className="px-2.5 pb-2 mb-1 border-b border-stone-200 dark:border-white/10 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Platform Modules
        </div>
        <nav aria-label="Workspace modules" className="space-y-1">
          {WORKSPACE_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-50 dark:bg-[#D4AF37]/15 text-amber-900 dark:text-[#E5C158] border border-amber-300/60 dark:border-[#D4AF37]/40'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.05] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'admin' && !isOrgAdmin && (
                  <Lock className="w-3 h-3 text-stone-400 shrink-0" aria-hidden="true" />
                )}
                {item.id === 'admin' && isOrgAdmin && unreadAlertsCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-emerald-500 tabular-nums">
                    {unreadAlertsCount}
                  </span>
                )}
              </button>
            );
          })}

          {onOpenSaved && (
            <button
              type="button"
              onClick={onOpenSaved}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.05] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Bookmark className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Saved Bookmarks</span>
              </span>
              <span className="font-mono text-[11px] text-amber-700 dark:text-[#D4AF37] tabular-nums">
                {savedCount}
              </span>
            </button>
          )}
        </nav>

        <div className="mt-3 pt-3 border-t border-stone-200 dark:border-white/10">
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.05] cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {isDark ? <Sun className="w-3.5 h-3.5 text-[#D4AF37]" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Switch to Light' : 'Obsidian Dark'}</span>
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
}
