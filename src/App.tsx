import { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth, clearCapturedReferral } from './hooks/useAuth';
import { createCheckoutSession } from './lib/api';
import type { OrderType } from './types/database';
import { Navbar, type ActiveView } from './components/Navbar';
import { CheckoutStatusBanner } from './components/CheckoutStatusBanner';
import { PricingSection } from './components/PricingSection';
import { AuthPanel } from './components/AuthPanel';
import { CustomerPortal } from './components/CustomerPortal';

export function App() {
  const {
    isSupabaseConfigured,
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
    signOut,
    refreshPortal,
    capturedReferralCode,
    setCapturedReferralCode,
  } = useAuth();

  const [activeView, setActiveView] = useState<ActiveView>(() =>
    window.location.hash === '#portal' ? 'portal' : 'pricing',
  );
  const [pendingPlan, setPendingPlan] = useState<OrderType | null>(null);
  const [loadingPlan, setLoadingPlan] = useState<OrderType | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    status: 'success' | 'canceled' | null;
    orderType: string | null;
  }>(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('checkout');
    return {
      status: raw === 'success' || raw === 'canceled' ? raw : null,
      orderType: params.get('order_type'),
    };
  });

  const isSignedIn = Boolean(user || previewMode);

  const navigate = useCallback((view: ActiveView) => {
    setActiveView(view);
    window.location.hash = view === 'pricing' ? '' : `#${view}`;
  }, []);

  const launchCheckout = useCallback(
    async (planId: OrderType) => {
      setActionError(null);

      if (previewMode) {
        setActionError(
          'Demo Preview active: configure VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and Stripe Edge Function secrets to open live Stripe Checkout.',
        );
        return;
      }

      if (!user) {
        setPendingPlan(planId);
        navigate('auth');
        return;
      }

      setLoadingPlan(planId);
      try {
        const res = await createCheckoutSession({
          orderType: planId,
          referralCode: capturedReferralCode || undefined,
        });
        clearCapturedReferral();
        window.location.href = res.url;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Checkout failed');
        setLoadingPlan(null);
      }
    },
    [capturedReferralCode, navigate, previewMode, user],
  );

  // Resume pending plan checkout automatically once the user completes signup/signin
  useEffect(() => {
    if (user && pendingPlan && loadingPlan === null) {
      const nextPlan = pendingPlan;
      setPendingPlan(null);
      void launchCheckout(nextPlan);
    }
  }, [launchCheckout, loadingPlan, pendingPlan, user]);

  useEffect(() => {
    if (activeView === 'portal' && !loading && !isSignedIn) {
      setActiveView('auth');
    }
  }, [activeView, isSignedIn, loading]);

  return (
    <div className="app-shell">
      <Navbar
        activeView={activeView}
        onNavigate={navigate}
        isSignedIn={isSignedIn}
        previewMode={previewMode}
        isSupabaseConfigured={isSupabaseConfigured}
        userLabel={profile?.service_username || profile?.email || null}
        onSignOut={() => {
          void signOut();
          navigate('pricing');
        }}
      />

      <main className="main-content">
        <div className="container">
          <CheckoutStatusBanner
            status={checkoutBanner.status}
            orderType={checkoutBanner.orderType}
            onDismiss={() => setCheckoutBanner({ status: null, orderType: null })}
            onRefresh={() => {
              void refreshPortal();
            }}
          />

          {actionError && (
            <div className="banner error" role="alert">
              <div className="banner-copy">
                <AlertCircle size={18} />
                <span>{actionError}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setActionError(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {activeView === 'pricing' && (
            <PricingSection
              onSelectPlan={(planId) => void launchCheckout(planId)}
              loadingPlan={loadingPlan}
              trialUsed={Boolean(profile?.trial_used)}
              capturedReferralCode={capturedReferralCode}
            />
          )}

          {activeView === 'auth' && (
            <AuthPanel
              pendingPlan={pendingPlan}
              initialReferralCode={capturedReferralCode}
              isSupabaseConfigured={isSupabaseConfigured}
              onReferralChange={(code) => setCapturedReferralCode(code)}
              onAuthenticated={() => {
                if (!pendingPlan) {
                  navigate('portal');
                }
              }}
              onEnterPreviewMode={() => {
                enterPreviewMode();
                navigate('portal');
              }}
            />
          )}

          {activeView === 'portal' && isSignedIn && (
            <CustomerPortal
              profile={profile}
              orders={orders}
              referrals={referrals}
              messages={messages}
              portalLoading={portalLoading}
              previewMode={previewMode}
              onMessagesChange={setMessages}
              onRefresh={refreshPortal}
              onSelectPlan={(planId) => void launchCheckout(planId)}
              onBrowsePlans={() => navigate('pricing')}
            />
          )}
        </div>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>&copy; {new Date().getFullYear()} PulsePass. All rights reserved.</span>
          <span>Encrypted Stripe Checkout &bull; Automated Service Provisioning</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
