import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { Profile } from '../types/database';
import {
  assertSupabaseConfigured,
  getFriendlyErrorMessage,
  isSupabaseConfigured,
  setRememberMePreference,
  supabase,
} from '../services/supabase';
import { useToast } from './ToastContext';

export const GOOGLE_OAUTH_REDIRECT_KEY = 'bidbattle_google_oauth_redirect';

interface SignUpParams {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  avatarFile?: File | null;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  loading: boolean;
  authError: string | null;
  refreshProfile: () => Promise<Profile | null>;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<{ profile: Profile | null; isAdmin: boolean }>;
  signInWithGoogle: (rememberMe: boolean) => Promise<void>;
  signUp: (params: SignUpParams) => Promise<{ needsEmailVerification: boolean; user: User | null }>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  updateProfile: (updates: { full_name?: string; phone?: string | null; avatar_url?: string | null }) => Promise<Profile>;
  uploadAvatar: (file: File) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const isAdmin = Boolean(profile?.role === 'admin' && !profile.is_suspended);
  const { showToast } = useToast();
  const suspensionNoticeFor = useRef<string | null>(null);
  const profileSyncVersion = useRef(0);

  const loadProfile = useCallback(async (uid: string): Promise<Profile | null> => {
    if (!isSupabaseConfigured) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .maybeSingle();

    if (error) {
      setAuthError(getFriendlyErrorMessage(error));
      return null;
    }
    return data as Profile | null;
  }, []);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    if (!user) return null;
    return loadProfile(user.id);
  }, [user, loadProfile]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    const pendingTimers = new Set<number>();

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (event === 'SIGNED_OUT') {
        profileSyncVersion.current += 1;
        pendingTimers.forEach((timer) => window.clearTimeout(timer));
        pendingTimers.clear();
        setLoading(false);
        setProfile(null);
        return;
      }

      if (!nextSession?.user) {
        profileSyncVersion.current += 1;
        setProfile(null);
        setLoading(false);
        return;
      }

      if (!['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) return;
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') setLoading(true);
      const syncVersion = ++profileSyncVersion.current;

      // Defer Supabase queries out of the auth callback to avoid locking auth-js.
      const timer = window.setTimeout(() => {
        pendingTimers.delete(timer);
        void (async () => {
          try {
            const loaded = await loadProfile(nextSession.user.id);
            if (!mounted || syncVersion !== profileSyncVersion.current) return;
            setProfile(loaded);
            if (loaded?.is_suspended) {
              const reason = loaded.suspended_reason || 'Your account has been suspended by an administrator.';
              setAuthError(reason);
              if (suspensionNoticeFor.current !== nextSession.user.id) {
                suspensionNoticeFor.current = nextSession.user.id;
                showToast({ title: 'Account suspended', description: reason, variant: 'error' });
              }
              await supabase.auth.signOut();
              setSession(null);
              setUser(null);
              setProfile(null);
            } else if (loaded) {
              suspensionNoticeFor.current = null;
              setAuthError(null);
            }
          } catch (err) {
            if (mounted && syncVersion === profileSyncVersion.current) setAuthError(getFriendlyErrorMessage(err));
          } finally {
            if (mounted && syncVersion === profileSyncVersion.current) setLoading(false);
          }
        })();
      }, 0);
      pendingTimers.add(timer);
    });

    return () => {
      mounted = false;
      pendingTimers.forEach((timer) => window.clearTimeout(timer));
      pendingTimers.clear();
      listener.subscription.unsubscribe();
    };
  }, [loadProfile, showToast]);

  const uploadAvatarForUser = useCallback(async (uid: string, file: File): Promise<string> => {
    assertSupabaseConfigured();
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const path = `${uid}/avatars/avatar-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(path, file, { upsert: true, contentType: file.type });

    if (uploadError) {
      throw new Error(getFriendlyErrorMessage(uploadError, 'Failed to upload profile image.'));
    }

    const { data: publicUrlData } = supabase.storage
      .from('product-images')
      .getPublicUrl(path);

    return publicUrlData.publicUrl;
  }, []);

  const uploadAvatar = useCallback(
    async (file: File): Promise<string> => {
      if (!user) throw new Error('You must be signed in to upload an avatar.');
      return uploadAvatarForUser(user.id, file);
    },
    [user, uploadAvatarForUser]
  );

  const signIn = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      assertSupabaseConfigured();
      setAuthError(null);
      setRememberMePreference(rememberMe);

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        throw new Error(getFriendlyErrorMessage(error));
      }

      const signedInUser = data.user;
      const loadedProfile = signedInUser ? await loadProfile(signedInUser.id) : null;
      setProfile(loadedProfile);
      const adminFlag = Boolean(loadedProfile?.role === 'admin' && !loadedProfile.is_suspended);

      if (loadedProfile?.is_suspended) {
        await supabase.auth.signOut();
        setProfile(null);
        const reason = loadedProfile.suspended_reason || 'Your account has been suspended by an administrator.';
        setAuthError(reason);
        throw new Error(reason);
      }

      return { profile: loadedProfile, isAdmin: adminFlag };
    },
    [loadProfile]
  );

  const signInWithGoogle = useCallback(async (rememberMe: boolean) => {
    assertSupabaseConfigured();
    setAuthError(null);
    setRememberMePreference(rememberMe);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    });

    if (error) {
      throw new Error(getFriendlyErrorMessage(error));
    }
  }, []);

  const signUp = useCallback(
    async ({ fullName, email, password, phone, avatarFile }: SignUpParams) => {
      assertSupabaseConfigured();
      setAuthError(null);

      const cleanEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: fullName.trim(),
            phone: phone?.trim() || null,
          },
        },
      });

      if (error) {
        throw new Error(getFriendlyErrorMessage(error));
      }

      // Supabase returns an empty identities array when email already exists and confirmation is enabled
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('An account with this email address already exists. Please log in instead.');
      }

      // If immediate session was created (email confirmation disabled), upload optional avatar right away
      if (data.session && data.user && avatarFile) {
        try {
          const avatarUrl = await uploadAvatarForUser(data.user.id, avatarFile);
          await supabase
            .from('profiles')
            .update({ avatar_url: avatarUrl })
            .eq('id', data.user.id);
          await loadProfile(data.user.id);
        } catch {
          // Account creation succeeded; profile image can be retried from Profile settings
        }
      } else if (data.session && data.user) {
        setProfile(await loadProfile(data.user.id));
      }

      return {
        needsEmailVerification: !data.session,
        user: data.user,
      };
    },
    [loadProfile, uploadAvatarForUser]
  );

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    assertSupabaseConfigured();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      throw new Error(getFriendlyErrorMessage(error));
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    assertSupabaseConfigured();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(getFriendlyErrorMessage(error));
    }
  }, []);

  const updateProfile = useCallback(
    async (updates: { full_name?: string; phone?: string | null; avatar_url?: string | null }) => {
      assertSupabaseConfigured();
      if (!user) throw new Error('You must be signed in to update your profile.');

      const { data, error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)
        .select('*')
        .single();

      if (error) {
        throw new Error(getFriendlyErrorMessage(error));
      }

      const updated = data as Profile;
      setProfile(updated);
      return updated;
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        isAdmin,
        loading,
        authError,
        refreshProfile,
        signIn,
        signInWithGoogle,
        signUp,
        signOut,
        sendPasswordReset,
        updatePassword,
        updateProfile,
        uploadAvatar,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
