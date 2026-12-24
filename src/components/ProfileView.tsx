import React, { useState } from 'react';
import { Check, LogIn, LogOut, Moon, Save, Shield, ShieldCheck, Sun } from 'lucide-react';
import { INTEREST_OPTIONS } from '../data/seedData';
import { CIVIC_ROLES, PROVINCES, type CivicRole, type Province } from '../types/civic';
import { useAuth } from '../contexts/AuthContext';
import { CivicImage } from './CivicImage';

interface ProfileViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

export function ProfileView({ isDark, onToggleTheme }: ProfileViewProps) {
  const {
    firebaseUser,
    isOrgAdmin,
    orgRoleName,
    profile,
    authError,
    signInWithGoogle,
    signOutUser,
    saveProfile,
  } = useAuth();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [civicRole, setCivicRole] = useState<CivicRole>(profile.civicRole);
  const [province, setProvince] = useState<Province>(profile.province);
  const [bio, setBio] = useState(profile.bio);
  const [interests, setInterests] = useState<string[]>(profile.interests);
  const [anonymousByDefault, setAnonymousByDefault] = useState(profile.anonymousByDefault);
  const [notifyOnUpdate, setNotifyOnUpdate] = useState(profile.notifyOnUpdate);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const toggleInterest = (topic: string) => {
    setInterests((prev) =>
      prev.includes(topic) ? prev.filter((item) => item !== topic) : [...prev, topic]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    if (displayName.trim().length < 2) {
      setSaveError('Display name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      await saveProfile({
        displayName: displayName.trim(),
        civicRole,
        province,
        bio: bio.trim(),
        interests,
        anonymousByDefault,
        notifyOnUpdate,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl font-semibold text-stone-950 dark:text-[#F4F1EA]">
            Civic Profile &amp; Safety Preferences
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-1">
            Manage your public alias, selected topic streams, anonymity defaults, and organization verification.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-stone-800 dark:text-[#D4AF37] bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-[#D4AF37]/40 rounded-lg self-start cursor-pointer"
        >
          {isDark ? <Sun className="w-4 h-4 text-[#D4AF37]" /> : <Moon className="w-4 h-4" />}
          <span>{isDark ? 'Light Theme' : 'Obsidian Dark Theme'}</span>
        </button>
      </div>

      {/* Authentication & Org Role Status Card */}
      <section className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <CivicImage
            src={profile.avatarUrl}
            alt={profile.displayName}
            className="w-14 h-14 rounded-full object-cover border border-stone-200 dark:border-[#D4AF37]/40 shrink-0"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
                {profile.displayName}
              </p>
              {isOrgAdmin && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-700 dark:text-[#10B981]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Org Approved ({orgRoleName})
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {profile.civicRole} · {profile.province} · {profile.savedPostIds.length} saved items
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {firebaseUser
                ? `Authenticated via Google (${firebaseUser.email})`
                : 'Guest Observer Mode · Sign in with Google to sync profile & verify Organization Desk roles'}
            </p>
          </div>
        </div>

        <div>
          {firebaseUser ? (
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-white/15 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </section>

      {authError && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {authError}
        </p>
      )}

      {/* Profile Setup & Choose Your Interests Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center gap-2 pb-3 border-b border-stone-200 dark:border-white/10">
          <Shield className="w-4 h-4 text-[#D4AF37]" />
          <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA]">
            Profile Setup, Interests &amp; Safety Defaults
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Display Name / Civic Handle
            </label>
            <input
              id="profile-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            />
          </div>

          <div>
            <label htmlFor="profile-role" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Civic Role
            </label>
            <select
              id="profile-role"
              value={civicRole}
              onChange={(e) => setCivicRole(e.target.value as CivicRole)}
              className="w-full px-3 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            >
              {CIVIC_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="profile-province" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Primary Province
            </label>
            <select
              id="profile-province"
              value={province}
              onChange={(e) => setProvince(e.target.value as Province)}
              className="w-full px-3 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            >
              {PROVINCES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Choose Your Interests */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-stone-700 dark:text-stone-300">
            Choose Your Interests
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {INTEREST_OPTIONS.map((topic) => {
              const active = interests.includes(topic);
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => toggleInterest(topic)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border text-left cursor-pointer ${
                    active
                      ? 'border-emerald-500/50 dark:border-[#10B981]/50 bg-emerald-50 dark:bg-[#10B981]/15 text-emerald-900 dark:text-[#10B981]'
                      : 'border-stone-200 dark:border-white/10 text-stone-600 dark:text-stone-300'
                  }`}
                >
                  <Check className={`w-3.5 h-3.5 shrink-0 ${active ? 'opacity-100' : 'opacity-20'}`} />
                  <span>{topic}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="profile-bio" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
            Public Civic Bio (No Personal Contact Information)
          </label>
          <textarea
            id="profile-bio"
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={280}
            className="w-full px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
          />
        </div>

        <div className="space-y-3 pt-1">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={anonymousByDefault}
              onChange={(e) => setAnonymousByDefault(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-[#D4AF37]"
            />
            <div>
              <span className="block text-sm font-medium text-stone-900 dark:text-[#F4F1EA]">
                Post &amp; comment anonymously by default
              </span>
              <span className="block text-xs text-stone-500 dark:text-stone-400">
                Masks your display name as Anonymous Whistleblower unless you toggle it off per post.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyOnUpdate}
              onChange={(e) => setNotifyOnUpdate(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-[#D4AF37]"
            />
            <div>
              <span className="block text-sm font-medium text-stone-900 dark:text-[#F4F1EA]">
                Save private case notification preferences
              </span>
              <span className="block text-xs text-stone-500 dark:text-stone-400">
                Stored isolated in your private Firestore document, readable only by you.
              </span>
            </div>
          </label>
        </div>

        {saveError && (
          <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {saveError}
          </p>
        )}

        <div className="flex items-center justify-between gap-4 pt-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#10B981]">
              <Check className="w-4 h-4" />
              Profile saved
            </span>
          ) : (
            <span />
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
