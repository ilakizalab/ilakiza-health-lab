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
import { FlaskConical, Eye, EyeOff, Building2 } from 'lucide-react';
import { LAB_CONFIG } from '@/lib/labConfig';
import { defaultHomePath, ROLE_LABELS } from '@/lib/permissions';
import { getProfile } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import type { Branch } from '@/types/types';

export default function LoginPage() {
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

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed) {
      toast.error('Please accept the User Agreement and Privacy Policy');
      return;
    }
    if (!username.trim() || !password.trim()) {
      toast.error('Please enter username and password');
      return;
    }
    setLoading(true);
    const { error, userId } = await signInWithUsername(username.trim(), password);
    setLoading(false);
    if (error) {
      // Show the real error — covers "Account not fully set up" and other descriptive messages
      const msg = error.message?.toLowerCase();
      if (msg?.includes('invalid') || msg?.includes('credentials') || msg?.includes('password')) {
        toast.error('Invalid username or password');
      } else {
        toast.error(error.message || 'Login failed');
      }
    } else {
      if (userId) {
        const profile = await getProfile(userId);
        // Show role + branch name in login toast
        if (profile) {
          let branchName = '';
          if (profile.branch_id) {
            const { data: branch } = await supabase
              .from('branches').select('name').eq('id', profile.branch_id).maybeSingle();
            branchName = (branch as Branch | null)?.name ?? '';
          }
          const roleLabel = ROLE_LABELS[profile.role] ?? profile.role;
          const msg = branchName
            ? `Welcome! Signed in as ${roleLabel} — ${branchName}`
            : `Welcome! Signed in as ${roleLabel}`;
          toast.success(msg);
        } else {
          toast.success('Login successful');
        }
        if (from && from !== '/login') {
          navigate(from, { replace: true });
        } else {
          navigate(defaultHomePath(profile?.role), { replace: true });
        }
      } else {
        toast.success('Login successful');
        navigate(from && from !== '/login' ? from : '/', { replace: true });
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* ── Left / Top branding panel ──────────────────────────────── */}
      <div
        className="relative flex flex-col items-center justify-center gap-4 px-6 py-10 md:py-0 md:w-[42%] md:min-h-screen shrink-0 overflow-hidden"
        style={hasWallpaper ? bgStyle : {
          background: 'linear-gradient(160deg, hsl(210,100%,12%) 0%, hsl(207,90%,20%) 60%, hsl(204,82%,32%) 100%)',
        }}
      >
        {/* Dark overlay (wallpaper mode) */}
        {hasWallpaper && overlayOpacity > 0 && (
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: `rgba(0,0,0,${overlayOpacity.toFixed(2)})` }}
          />
        )}
        {/* Dot pattern (default mode only) */}
        {!hasWallpaper && (
          <div
            className="absolute inset-0 opacity-5 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)',
              backgroundSize: '20px 20px',
            }}
          />
        )}
        <div className="relative flex flex-col items-center text-center gap-3 max-w-xs">
          <div className="w-24 h-24 md:w-28 md:h-28 rounded-full bg-white shadow-xl border-4 border-white/40 overflow-hidden flex items-center justify-center">
            <img
              src={LAB_CONFIG.logo}
              alt={LAB_CONFIG.shortName}
              className="w-full h-full object-cover"
            />
          </div>
          <h1 className="text-sm md:text-base font-extrabold text-white uppercase tracking-wide text-balance leading-snug">
            ILAKIZA HEALTH DIAGNOSTIC LABORATORY
          </h1>
          <div className="flex items-center gap-2">
            <span className="w-6 h-px bg-white/60" />
            <p className="text-xs font-bold text-white tracking-widest uppercase">
              {LAB_CONFIG.motto}
            </p>
            <span className="w-6 h-px bg-white/60" />
          </div>
          <p className="text-xs font-semibold text-white/90 mt-1">Lab Information Management System</p>
        </div>
      </div>

      {/* ── Right / Bottom login form ────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="w-full max-w-sm">
          <div className="mb-7">
            <div className="flex items-center gap-2 mb-1">
              <FlaskConical className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-bold text-foreground">Sign In</h2>
            </div>
            <p className="text-sm font-semibold text-foreground">
              Enter your credentials to access the system
            </p>
          </div>

          <Card className="border border-border shadow-sm rounded-2xl">
            <CardContent className="pt-6">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="username" className="text-sm font-semibold text-foreground">Username</Label>
                  <Input
                    id="username"
                    type="text"
                    placeholder="Enter username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    disabled={loading}
                    className="px-3 h-11"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-sm font-semibold text-foreground">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      disabled={loading}
                      className="px-3 pr-10 h-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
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
                    onCheckedChange={(v) => setAgreed(!!v)}
                    className="mt-0.5"
                  />
                  <Label htmlFor="agree" className="text-xs text-foreground font-semibold leading-relaxed cursor-pointer">
                    I agree to the{' '}
                    <a href="#" className="text-primary underline underline-offset-2">User Agreement</a>
                    {' '}and{' '}
                    <a href="#" className="text-primary underline underline-offset-2">Privacy Policy</a>
                  </Label>
                </div>

                <Button type="submit" className="w-full h-11 text-base font-semibold" disabled={loading}>
                  {loading ? 'Signing in…' : 'Sign In'}
                </Button>
              </form>

              <div className="mt-4 pt-4 border-t border-border text-center">
                <p className="text-sm font-bold text-foreground">
                  Contact administrator to create an account
                </p>
                <Link
                  to="/branch-login"
                  className="inline-flex items-center gap-1.5 mt-3 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Go to Branch Portal (IMANILAKIZA MAABARA)
                </Link>
              </div>
            </CardContent>
          </Card>

          <p className="text-center text-xs font-semibold text-foreground mt-6">
            {new Date().getFullYear()} © {LAB_CONFIG.name}
          </p>
        </div>
      </div>
    </div>
  );
}
