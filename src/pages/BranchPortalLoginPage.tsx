import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useWallpaperStyle } from '@/contexts/WallpaperContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import {
  Building2,
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowLeft,
  FlaskConical,
  ShieldCheck,
} from 'lucide-react';
import { defaultHomePath, ROLE_LABELS } from '@/lib/permissions';
import { getProfile } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import type { Branch } from '@/types/types';

const BRANCH_NAME = 'IMANILAKIZA MAABARA';
const BRANCH_SUBTITLE = 'Branch Laboratory Portal';

export default function BranchPortalLoginPage() {
  const { signInWithUsername } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { bgStyle, hasWallpaper, overlayOpacity } = useWallpaperStyle('login');
  const from = (location.state as { from?: string })?.from;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [branchError, setBranchError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBranchError('');
    if (!agreed) {
      toast.error('Please accept the User Agreement and Privacy Policy');
      return;
    }
    if (!username.trim() || !password.trim()) {
      toast.error('Please enter your username and password');
      return;
    }
    setLoading(true);
    const { error, userId } = await signInWithUsername(username.trim(), password);
    setLoading(false);
    if (error) {
      toast.error('Invalid username or password');
      return;
    }
    if (userId) {
      const profile = await getProfile(userId);
      if (!profile) {
        toast.error('Failed to load profile. Please try again.');
        return;
      }

      // Enforce: only branch_admin and staff roles can use branch portal
      const allowedRoles = ['branch_admin', 'technician', 'receptionist', 'viewer'];
      if (profile.role === 'admin') {
        await supabase.auth.signOut();
        setBranchError(
          'Super Admin accounts must use the main system login. ' +
          'Please visit the main login page.'
        );
        return;
      }
      if (!allowedRoles.includes(profile.role)) {
        await supabase.auth.signOut();
        setBranchError('Your account role does not have access to the branch portal.');
        return;
      }

      // Enforce: user must be assigned to a branch
      if (!profile.branch_id) {
        await supabase.auth.signOut();
        setBranchError(
          'Your account has no branch assigned. ' +
          'Please contact your Super Admin to assign you to a branch.'
        );
        return;
      }

      // Fetch branch name for the welcome message
      let branchName = BRANCH_NAME;
      const { data: branchData } = await supabase
        .from('branches')
        .select('name')
        .eq('id', profile.branch_id)
        .maybeSingle();
      if (branchData) branchName = (branchData as Branch).name;

      const roleLabel = ROLE_LABELS[profile.role] ?? profile.role;
      toast.success(`Welcome to ${branchName}! Signed in as ${roleLabel}`);

      if (from && from !== '/branch-login') {
        navigate(from, { replace: true });
      } else {
        navigate(defaultHomePath(profile.role), { replace: true });
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* ── Left / Top branding panel — teal/green for branch portal ── */}
      <div
        className="relative flex flex-col items-center justify-center gap-4 px-6 py-10 md:py-0 md:w-[42%] md:min-h-screen shrink-0 overflow-hidden"
        style={hasWallpaper ? bgStyle : {
          background: 'linear-gradient(160deg, hsl(165,80%,10%) 0%, hsl(168,72%,18%) 55%, hsl(172,65%,28%) 100%)',
        }}
      >
        {hasWallpaper && overlayOpacity > 0 && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: `rgba(0,0,0,${overlayOpacity.toFixed(2)})` }}
          />
        )}
        {!hasWallpaper && (
          <div
            className="absolute inset-0 opacity-5 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)',
              backgroundSize: '20px 20px',
            }}
          />
        )}

        {/* Branch badge */}
        <div className="relative flex flex-col items-center text-center gap-3 max-w-xs">
          <div className="w-24 h-24 md:w-28 md:h-28 rounded-full bg-white/15 shadow-xl border-4 border-white/30 flex items-center justify-center backdrop-blur-sm">
            <Building2 className="w-12 h-12 md:w-14 md:h-14 text-white" />
          </div>
          <h1 className="text-sm md:text-base font-extrabold text-white uppercase tracking-wide text-balance leading-snug">
            {BRANCH_NAME}
          </h1>
          <div className="flex items-center gap-2">
            <span className="w-6 h-px bg-white/60" />
            <p className="text-xs font-bold text-white/90 tracking-widest uppercase">
              Branch Portal
            </p>
            <span className="w-6 h-px bg-white/60" />
          </div>
          <p className="text-xs font-semibold text-white/80 mt-1">{BRANCH_SUBTITLE}</p>

          {/* Branch ID tag */}
          <div className="mt-2 flex items-center gap-1.5 bg-white/10 rounded-full px-3 py-1 border border-white/20">
            <ShieldCheck className="w-3 h-3 text-white/70" />
            <span className="text-[10px] font-bold text-white/70 uppercase tracking-widest">
              Secure Branch Access
            </span>
          </div>
        </div>

        {/* Features list */}
        <div className="relative mt-6 flex flex-col gap-2 max-w-[220px]">
          {[
            'Patient Registration & Records',
            'Lab Orders & Results',
            'Billing & Payments',
            'Branch Reports',
          ].map(feat => (
            <div key={feat} className="flex items-center gap-2">
              <FlaskConical className="w-3.5 h-3.5 text-white/60 shrink-0" />
              <span className="text-xs text-white/80 font-medium">{feat}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Right / Bottom login form ─────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="w-full max-w-sm">
          <div className="mb-7">
            <div className="flex items-center gap-2 mb-1">
              <Building2 className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-bold text-foreground">Branch Portal Sign In</h2>
            </div>
            <p className="text-sm font-semibold text-foreground">
              Access your branch — {BRANCH_NAME}
            </p>
          </div>

          {/* Branch error banner */}
          {branchError && (
            <div className="flex items-start gap-3 rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 mb-4">
              <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
              <p className="text-sm text-destructive font-medium">{branchError}</p>
            </div>
          )}

          <Card className="border border-border shadow-sm rounded-2xl">
            <CardContent className="pt-6">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="username" className="text-sm font-semibold text-foreground">
                    Username
                  </Label>
                  <Input
                    id="username"
                    type="text"
                    placeholder="Enter branch username"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    autoComplete="username"
                    disabled={loading}
                    className="px-3 h-11"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-sm font-semibold text-foreground">
                    Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      autoComplete="current-password"
                      disabled={loading}
                      className="px-3 pr-10 h-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-2 pt-1">
                  <Checkbox
                    id="agree"
                    checked={agreed}
                    onCheckedChange={v => setAgreed(!!v)}
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor="agree"
                    className="text-xs text-foreground font-semibold leading-relaxed cursor-pointer"
                  >
                    I agree to the{' '}
                    <a href="#" className="text-primary underline underline-offset-2">
                      User Agreement
                    </a>
                    {' '}and{' '}
                    <a href="#" className="text-primary underline underline-offset-2">
                      Privacy Policy
                    </a>
                  </Label>
                </div>

                <Button
                  type="submit"
                  className="w-full h-11 text-base font-semibold"
                  disabled={loading}
                >
                  {loading ? 'Signing in…' : 'Sign In to Branch Portal'}
                </Button>
              </form>

              {/* Info about credentials */}
              <div className="mt-4 pt-4 border-t border-border space-y-2 text-center">
                <p className="text-xs text-muted-foreground font-medium">
                  Branch staff accounts only. Super Admin must use the{' '}
                  <Link to="/login" className="text-primary underline underline-offset-2 font-semibold">
                    main login
                  </Link>.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Back to main login */}
          <div className="mt-4 flex justify-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Main Login
            </Link>
          </div>

          <p className="text-center text-xs font-semibold text-muted-foreground mt-4">
            {new Date().getFullYear()} © ILAKIZA HEALTH LAB SYSTEM
          </p>
        </div>
      </div>
    </div>
  );
}
