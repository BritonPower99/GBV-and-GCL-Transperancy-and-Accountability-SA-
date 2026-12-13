import { useState } from 'react';
import { Check, LogIn, LogOut, Moon, Save, Shield, Sun } from 'lucide-react';
import { CIVIC_ROLES, PROVINCES, type CivicRole, type Province } from '../types/civic';
import { useAuth } from '../contexts/AuthContext';
import { CivicImage } from './CivicImage';

interface ProfileViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

export function ProfileView({ isDark, onToggleTheme }: ProfileViewProps) {
  const { firebaseUser, profile, authError, signInWithGoogle, signOutUser, saveProfile } = useAuth();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [civicRole, setCivicRole] = useState<CivicRole>(profile.civicRole);
  const [province, setProvince] = useState<Province>(profile.province);
  const [bio, setBio] = useState(profile.bio);
  const [anonymousByDefault, setAnonymousByDefault] = useState(profile.anonymousByDefault);
  const [notifyOnUpdate, setNotifyOnUpdate] = useState(profile.notifyOnUpdate);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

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
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-950 dark:text-white">
            Civic Profile &amp; Privacy Preferences
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Configure your public civic alias, province focus, anonymity defaults, and appearance.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 self-start"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          <span>{isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
        </button>
      </div>

      {/* Firebase Authentication Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <CivicImage
            src={profile.avatarUrl}
            alt={profile.displayName}
            className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
          <div>
            <p className="text-base font-display font-bold text-slate-950 dark:text-white">
              {profile.displayName}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {profile.civicRole} · {profile.province}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {firebaseUser
                ? `Signed in via Google (${firebaseUser.email})`
                : 'Guest Observer Mode · Sign in with Google to sync profile to Firestore'}
            </p>
          </div>
        </div>

        <div>
          {firebaseUser ? (
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 rounded-lg"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </section>

      {authError && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
          {authError}
        </p>
      )}

      {/* Profile Setup Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <Shield className="w-4 h-4 text-rose-700 dark:text-rose-400" />
          <h2 className="text-base font-display font-bold text-slate-950 dark:text-white">
            Profile Details &amp; Safety Defaults
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Display Name / Civic Handle
            </label>
            <input
              id="profile-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label htmlFor="profile-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Civic Role
            </label>
            <select
              id="profile-role"
              value={civicRole}
              onChange={(e) => setCivicRole(e.target.value as CivicRole)}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {CIVIC_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="profile-province" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Primary Province
            </label>
            <select
              id="profile-province"
              value={province}
              onChange={(e) => setProvince(e.target.value as Province)}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {PROVINCES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="profile-bio" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Public Civic Bio (No Personal Contact Information)
          </label>
          <textarea
            id="profile-bio"
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={280}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="space-y-3 pt-1">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={anonymousByDefault}
              onChange={(e) => setAnonymousByDefault(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-rose-700 focus:ring-rose-600"
            />
            <div>
              <span className="block text-sm font-medium text-slate-900 dark:text-white">
                Post &amp; comment anonymously by default
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Masks your display name as Anonymous Whistleblower unless you explicitly toggle it off per post.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyOnUpdate}
              onChange={(e) => setNotifyOnUpdate(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-rose-700 focus:ring-rose-600"
            />
            <div>
              <span className="block text-sm font-medium text-slate-900 dark:text-white">
                Save private case notification preferences
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Stored isolated in your private Firestore document, readable only by you.
              </span>
            </div>
          </label>
        </div>

        {saveError && (
          <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
            {saveError}
          </p>
        )}

        <div className="flex items-center justify-between gap-4 pt-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Check className="w-4 h-4" />
              Profile saved
            </span>
          ) : (
            <span />
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 rounded-lg disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
