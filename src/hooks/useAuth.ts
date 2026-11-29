import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fetchCustomerPortalData } from '../lib/api';
import type {
  Order,
  Profile,
  ReferralLedgerEntry,
  SupportMessage,
} from '../types/database';

const REF_STORAGE_KEY = 'pulsepass_referral_code';

export function captureReferralFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const urlRef = params.get('ref')?.trim().toUpperCase();
  if (urlRef) {
    sessionStorage.setItem(REF_STORAGE_KEY, urlRef);
    return urlRef;
  }
  return sessionStorage.getItem(REF_STORAGE_KEY) ?? '';
}

export function clearCapturedReferral(): void {
  sessionStorage.removeItem(REF_STORAGE_KEY);
}

const DEMO_PROFILE: Profile = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'alex.demo@example.com',
  service_username: 'alex_service',
  referral_code: 'PP8K4M2X',
  referred_by_user_id: null,
  referral_reward_claimed: false,
  subscription_status: 'active',
  active_plan: 'plan_3m',
  current_period_end: new Date(Date.now() + 54 * 86400_000).toISOString(),
  free_months_earned: 2,
  trial_used: true,
  created_at: new Date(Date.now() - 36 * 86400_000).toISOString(),
};

const DEMO_ORDERS: Order[] = [
  {
    id: 'ord-demo-1',
    user_id: DEMO_PROFILE.id,
    stripe_session_id: 'cs_demo_quarterly_001',
    stripe_payment_intent_id: 'pi_demo_001',
    stripe_subscription_id: 'sub_demo_001',
    order_type: 'plan_3m',
    amount_cents: 8000,
    status: 'active',
    payment_double_checked_at: new Date(Date.now() - 36 * 86400_000).toISOString(),
    created_at: new Date(Date.now() - 36 * 86400_000).toISOString(),
  },
];

const DEMO_REFERRALS: ReferralLedgerEntry[] = [
  {
    id: 'ref-demo-1',
    referrer_user_id: DEMO_PROFILE.id,
    referred_user_id: 'friend-demo-1',
    triggering_order_id: 'ord-friend-1',
    reward_months: 1,
    status: 'earned',
    stripe_credit_applied_at: new Date(Date.now() - 14 * 86400_000).toISOString(),
    created_at: new Date(Date.now() - 15 * 86400_000).toISOString(),
  },
  {
    id: 'ref-demo-2',
    referrer_user_id: DEMO_PROFILE.id,
    referred_user_id: 'friend-demo-2',
    triggering_order_id: null,
    reward_months: 1,
    status: 'pending_payment',
    stripe_credit_applied_at: null,
    created_at: new Date(Date.now() - 2 * 86400_000).toISOString(),
  },
];

const DEMO_MESSAGES: SupportMessage[] = [
  {
    id: 'msg-demo-1',
    user_id: DEMO_PROFILE.id,
    sender: 'agent',
    message:
      'Welcome to PulsePass Support. Use a quick topic below or trigger a $5 Password Reset anytime.',
    created_at: new Date(Date.now() - 3600_000).toISOString(),
  },
];

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [referrals, setReferrals] = useState<ReferralLedgerEntry[]>([]);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [portalLoading, setPortalLoading] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<boolean>(false);
  const [capturedReferralCode, setCapturedReferralCode] = useState<string>(() =>
    captureReferralFromUrl(),
  );

  const loadPortal = useCallback(async (uid: string) => {
    setPortalLoading(true);
    try {
      const data = await fetchCustomerPortalData(uid);
      setProfile(data.profile);
      setOrders(data.orders);
      setReferrals(data.referrals);
      setMessages(data.messages);
    } finally {
      setPortalLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setLoading(false);
      if (data.session?.user) {
        loadPortal(data.session.user.id).catch(() => {});
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        setPreviewMode(false);
        loadPortal(nextSession.user.id).catch(() => {});
      } else {
        setProfile(null);
        setOrders([]);
        setReferrals([]);
        setMessages([]);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadPortal]);

  const enterPreviewMode = useCallback(() => {
    setPreviewMode(true);
    setProfile(DEMO_PROFILE);
    setOrders(DEMO_ORDERS);
    setReferrals(DEMO_REFERRALS);
    setMessages(DEMO_MESSAGES);
  }, []);

  const exitPreviewMode = useCallback(() => {
    setPreviewMode(false);
    setProfile(null);
    setOrders([]);
    setReferrals([]);
    setMessages([]);
  }, []);

  const signOut = useCallback(async () => {
    if (previewMode) {
      exitPreviewMode();
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
  }, [exitPreviewMode, previewMode]);

  const refreshPortal = useCallback(async () => {
    if (previewMode) return;
    if (user) {
      await loadPortal(user.id);
    }
  }, [loadPortal, previewMode, user]);

  return {
    isSupabaseConfigured,
    session,
    user,
    profile,
    orders,
    referrals,
    messages,
    setMessages,
    loading,
    portalLoading,
    previewMode,
    enterPreviewMode,
    exitPreviewMode,
    signOut,
    refreshPortal,
    capturedReferralCode,
    setCapturedReferralCode,
  };
}
