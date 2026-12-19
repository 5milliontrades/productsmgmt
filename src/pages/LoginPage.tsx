import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, ArrowRight, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { PublicHeader } from '../components/PublicHeader.tsx';

export const LoginPage: React.FC = () => {
  const { user, profile, authError, seedingInProgress, signIn, logOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleSignIn = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await signIn();
      navigate('/admin');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to complete sign-in');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex flex-col">
      <PublicHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-[#E5E2DC] rounded-lg p-8">
          <div className="flex items-center gap-2 text-xs text-[#6F6C66] mb-2">
            <ShieldCheck className="w-4 h-4 text-[#B08D57]" />
            <span>Staff & Showroom Authentication</span>
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#18181B]">
            Workspace Sign In
          </h1>
          <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
            Sign in with your verified Google workspace account to access product management, seller showroom presentations, exports, and system administration.
          </p>

          {(localError || authError) && (
            <div className="mt-5 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
              {localError || authError}
            </div>
          )}

          {user && profile ? (
            <div className="mt-6 space-y-5">
              <div className="p-4 rounded-md bg-[#F8F7F4] border border-[#E5E2DC]">
                <p className="text-xs text-[#6F6C66]">Signed in account</p>
                <p className="text-sm font-semibold text-[#18181B] mt-0.5">{profile.displayName}</p>
                <p className="text-xs text-[#52525B] mt-0.5">{profile.email}</p>
                <div className="mt-3 pt-3 border-t border-[#E5E2DC] flex items-center justify-between text-xs">
                  <span className="text-[#6F6C66]">Assigned Role</span>
                  <span className="font-mono font-medium text-[#18181B]">
                    {profile.role.replace('_', ' ')}
                  </span>
                </div>
              </div>

              {seedingInProgress && (
                <div className="p-3 rounded-md bg-[#F8F7F4] border border-[#B08D57]/50 text-xs text-[#52525B]">
                  Syncing starter stone catalogue to Firestore...
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Link
                  to="/seller"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-[#D6D2C9] bg-white text-xs font-medium text-[#18181B] rounded-md hover:bg-[#F2F0EB] transition-colors"
                >
                  Seller Showroom
                </Link>
                <Link
                  to="/admin"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#18181B] text-white text-xs font-medium rounded-md hover:bg-zinc-800 transition-colors"
                >
                  Admin Console
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <button
                type="button"
                onClick={logOut}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-[#6F6C66] hover:text-[#18181B] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <div className="mt-7 space-y-4">
              <button
                type="button"
                disabled={busy || seedingInProgress}
                onClick={handleSignIn}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 bg-[#18181B] text-white text-sm font-medium rounded-md hover:bg-zinc-800 disabled:opacity-60 transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                {busy || seedingInProgress ? 'Authenticating & syncing...' : 'Continue with Google'}
              </button>

              <p className="text-xs text-[#6F6C66] text-center leading-relaxed">
                Public customers do not need an account to browse the{' '}
                <Link to="/catalogue" className="text-[#18181B] underline underline-offset-2">
                  Public Stone Catalogue
                </Link>
                .
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
