import { LogOut, ShieldCheck, Sparkles, UserCheck, Zap } from 'lucide-react';

export type ActiveView = 'pricing' | 'auth' | 'portal';

interface NavbarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  isSignedIn: boolean;
  previewMode: boolean;
  isSupabaseConfigured: boolean;
  userLabel: string | null;
  onSignOut: () => void;
}

export function Navbar({
  activeView,
  onNavigate,
  isSignedIn,
  previewMode,
  isSupabaseConfigured,
  userLabel,
  onSignOut,
}: NavbarProps) {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <button type="button" className="brand-mark" onClick={() => onNavigate('pricing')}>
          <span className="brand-icon" aria-hidden="true">
            <Zap size={18} strokeWidth={2.5} />
          </span>
          <span>PulsePass</span>
        </button>

        <nav className="nav-links" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-pill ${activeView === 'pricing' ? 'active' : ''}`}
            onClick={() => onNavigate('pricing')}
          >
            Pricing
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'portal' ? 'active' : ''}`}
            onClick={() => onNavigate(isSignedIn ? 'portal' : 'auth')}
          >
            Customer Portal
          </button>
        </nav>

        <div className="nav-actions">
          {!isSupabaseConfigured && (
            <span className="mode-badge preview" title="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect live backend">
              {previewMode ? 'DEMO PREVIEW' : 'ENV SETUP NEEDED'}
            </span>
          )}
          {isSignedIn ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate('portal')}
              >
                <UserCheck size={15} />
                <span>{userLabel || 'Portal'}</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onSignOut}
                title="Sign out"
              >
                <LogOut size={15} />
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigate('auth')}
            >
              {isSupabaseConfigured ? (
                <>
                  <ShieldCheck size={15} />
                  <span>Sign In / Join</span>
                </>
              ) : (
                <>
                  <Sparkles size={15} />
                  <span>Sign In / Demo</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
