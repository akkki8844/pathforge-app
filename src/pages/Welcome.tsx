import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, ArrowRight, AlertCircle, Eye, EyeOff, Lock } from 'lucide-react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordStrength } from '@/components/ui/password-strength';
import { PATHFORGE_PASSWORD_RULES, validStudentPassword } from '@/lib/passwordRules';
import pathforgeLogo from '@/assets/pathforge-logo.webp';
export default function Welcome() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const email = (params.get('e') ?? '').trim().toLowerCase(); const signature = params.get('s') ?? '';
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && /^[a-f0-9]{64}$/.test(signature);
  const [view, setView] = useState<'checking' | 'password' | 'invalid'>(valid ? 'checking' : 'invalid');
  const [busy, setBusy] = useState(false); const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(''); const [show, setShow] = useState(false);
  const [error, setError] = useState(''); const [claimed, setClaimed] = useState(false);
  useEffect(() => {
    if (!valid) return;
    let active = true;
    void supabase.functions.invoke('student-claim', { body: { email, signature } }).then(({ data, error: checkError }) => {
      if (active) setView(!checkError && data?.valid === true ? 'password' : 'invalid');
    }).catch(() => { if (active) setView('invalid'); });
    return () => { active = false; };
  }, [email, signature, valid]);
  async function claim(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!validStudentPassword(password)) { setError('Choose a password between 6 and 128 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      if (!claimed) {
        const { data, error: claimError } = await supabase.functions.invoke('student-claim', { body: { email, signature, password } });
        if (claimError) {
          const detail = claimError instanceof FunctionsHttpError ? await claimError.context.json().catch(() => null) : null;
          if (claimError instanceof FunctionsHttpError && claimError.context.status === 400 && !detail?.passwordError) { setView('invalid'); return; }
          setError(detail?.error || 'Could not finish setting your password. Please try again.'); return;
        }
        if (data?.success !== true) { setView('invalid'); return; }
        setClaimed(true);
      }
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) { setError('Your password is set, but sign-in could not finish. Try again or go to sign in.'); return; }
      setPassword(''); setConfirm('');
      navigate('/dashboard', { replace: true });
    } catch { setError('Could not finish setting your password. Please try again.'); } finally { setBusy(false); }
  }
  return <main className="min-h-[100svh] bg-background flex items-center justify-center p-6">
    <div className="w-full max-w-md space-y-6 text-center">
      <img src={pathforgeLogo} alt="Pathforge" className="h-12 mx-auto" />
      {view === 'invalid' ? <><AlertCircle className="h-10 w-10 mx-auto text-muted-foreground" /><h1 className="text-2xl font-semibold">Invitation unavailable</h1><p className="text-muted-foreground">This link is invalid, already used, or unavailable. Please ask your school or the Pathforge team for help.</p><Button variant="outline" onClick={() => navigate('/auth')}>Go to sign in<ArrowRight className="ml-2 h-4 w-4" /></Button></> : view === 'checking' ? <><h1 className="text-2xl font-semibold">Verifying link…</h1><Loader2 className="h-6 w-6 mx-auto animate-spin text-muted-foreground" /></> : <>
        <div><h1 className="text-2xl font-semibold">Set new password</h1><p className="mt-2 text-muted-foreground">Choose a password for your Pathforge account.</p></div>
        <form onSubmit={claim} className="space-y-4 text-left">
          <div className="space-y-2"><Label htmlFor="welcome-password">New Password</Label><div className="relative"><Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input id="welcome-password" type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy || claimed} maxLength={128} className="pl-10 pr-12" /><Button type="button" variant="ghost" size="icon" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(v => !v)} className="absolute right-1 top-1/2 -translate-y-1/2">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div><PasswordStrength value={password} rules={PATHFORGE_PASSWORD_RULES} showRules={password.length > 0} /></div>
          <div className="space-y-2"><Label htmlFor="welcome-confirm">Confirm New Password</Label><Input id="welcome-confirm" type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} disabled={busy || claimed} maxLength={128} /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}{claimed ? 'Sign in' : 'Update Password'}</Button>
          {claimed && <Button type="button" variant="outline" onClick={() => navigate('/auth')} className="w-full">Go to sign in</Button>}
        </form>
      </>}
    </div>
  </main>;
}
