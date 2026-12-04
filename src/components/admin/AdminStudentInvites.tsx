import { useMemo, useRef, useState } from 'react';
import { Upload, Send, Loader2 } from 'lucide-react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { parseStudentCsv, type InviteStudent } from '@/lib/studentInvites/parse';
interface InviteResult { email: string; status: 'sent' | 'failed' | 'skipped'; error?: string }
const invitationsReady = true;
export function AdminStudentInvites() {
  const [csv, setCsv] = useState('');
  const parsed = useMemo(() => parseStudentCsv(csv), [csv]);
  const [testEmail, setTestEmail] = useState(''); const [reset, setReset] = useState(false);
  const [testSent, setTestSent] = useState(false); const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false); const [results, setResults] = useState<InviteResult[]>([]);
  const [progress, setProgress] = useState(0); const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  async function invoke(students: InviteStudent[], test = false): Promise<InviteResult[]> {
    const { data, error: callError } = await supabase.functions.invoke('admin-invite-students', { body: { students, ...(test ? { testEmail: testEmail.trim(), resetOnboarding: reset } : {}) } });
    if (callError) {
      const detail = callError instanceof FunctionsHttpError ? await callError.context.json().catch(() => null) : null;
      throw new Error(detail?.error || 'Invitations could not be processed. Check history before retrying.');
    }
    if (!Array.isArray(data?.results)) throw new Error('No invitation results were returned. Check history before retrying.');
    return data.results;
  }
  async function send(test: boolean) {
    setConfirmed(false); setBusy(true); setError(''); setResults([]); setProgress(0);
    try {
      if (test) {
        setTestSent(false);
        const rows = await invoke(parsed.students, true); setResults(rows); setProgress(100);
        setTestSent(rows.some(r => r.status === 'sent'));
      } else {
        for (let index = 0; index < parsed.students.length; index += 50) {
          const rows = await invoke(parsed.students.slice(index, index + 50));
          setResults(previous => [...previous, ...rows]);
          setProgress(Math.min(100, (index + 50) / parsed.students.length * 100));
        }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Invitations failed'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-6 py-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Invite students</h2>
      <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]; if (!file) return;
        if (file.size > 2_000_000) { setError('Choose a CSV smaller than 2 MB.'); return; }
        setCsv(await file.text()); setError(''); e.target.value = '';
      }} />
      <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={busy}><Upload className="mr-2 h-4 w-4" />Upload CSV</Button>
    </div>
    <p className="text-sm text-muted-foreground">Paste Name, Grade, Email rows or upload a CSV, send a test first, then Send to all.</p>
    <div className="space-y-2"><Label htmlFor="student-csv">Students · Name, Grade, Email</Label><Textarea id="student-csv" rows={7} placeholder="Name,Grade,Email" value={csv} onChange={e => setCsv(e.target.value)} disabled={busy} className="font-mono text-sm" /></div>
    <div className="flex flex-wrap gap-4 text-sm"><span className="font-medium">{parsed.students.length} students</span>{parsed.duplicates > 0 && <span className="text-muted-foreground">{parsed.duplicates} duplicates removed</span>}<span className="text-muted-foreground">Free Pro · 365 days · 100 credits</span></div>
    {parsed.errors.length > 0 && <div role="alert" className="text-sm text-destructive">{parsed.errors.slice(0, 8).map(e => <p key={e}>{e}</p>)}{parsed.errors.length > 8 && <p>{parsed.errors.length - 8} more invalid rows</p>}</div>}
    {parsed.students.length > 0 && <div className="overflow-x-auto max-h-64 border-y border-border"><table className="w-full text-sm text-left"><thead><tr><th className="py-2 pr-4">Name</th><th className="py-2 pr-4">Grade</th><th className="py-2">Email</th></tr></thead><tbody>{parsed.students.slice(0, 50).map(s => <tr key={s.email} className="border-t border-border"><td className="py-2 pr-4">{s.name || '—'}</td><td className="py-2 pr-4">{s.grade || '—'}</td><td className="py-2 break-all">{s.email}</td></tr>)}</tbody></table></div>}
    <div className="grid gap-4 sm:grid-cols-[1fr_auto] items-end border-t border-border pt-5">
      <div className="space-y-2"><Label htmlFor="student-test-email">Send test to</Label><Input id="student-test-email" type="email" value={testEmail} onChange={e => { setTestEmail(e.target.value); setTestSent(false); }} disabled={busy} /></div>
      <Button variant="outline" disabled={!invitationsReady || busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail.trim()) || parsed.errors.length > 0} onClick={() => send(true)}><Send className="mr-2 h-4 w-4" />Send test</Button>
      <div className="flex items-center gap-2 sm:col-span-2"><Checkbox id="reset-test-onboarding" checked={reset} onCheckedChange={v => { setReset(v === true); setTestSent(false); }} disabled={busy} /><Label htmlFor="reset-test-onboarding">Reset onboarding for this test address</Label></div>
    </div>
    <div className="flex flex-wrap items-center gap-4"><Button disabled={!invitationsReady || busy || !testSent || !parsed.students.length || parsed.errors.length > 0} onClick={() => setConfirmed(true)}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send to all</Button>{testSent && <span className="text-sm text-success">Test sent</span>}</div>
    {(busy || progress > 0) && <div className="space-y-2"><Progress value={progress} /><p className="text-sm text-muted-foreground">{Math.round(progress)}% processed</p></div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {results.length > 0 && <div className="space-y-3"><h3 className="font-medium">Results</h3><p className="text-sm">{results.filter(r => r.status === 'sent').length} sent · {results.filter(r => r.status === 'failed').length} failed · {results.filter(r => r.status === 'skipped').length} skipped</p><div className="max-h-80 overflow-auto"><table className="w-full text-sm text-left"><tbody>{results.map(r => <tr key={r.email} className="border-b border-border"><td className="py-2 pr-3 break-all">{r.email}</td><td className="py-2 pr-3">{r.status}</td><td className="py-2 text-muted-foreground">{r.error}</td></tr>)}</tbody></table></div></div>}
    <Dialog open={confirmed} onOpenChange={setConfirmed}><DialogContent><DialogHeader><DialogTitle>Invite {parsed.students.length} students?</DialogTitle><DialogDescription>Each student will get a personal invitation and free Pro access for 365 days. Already-sent addresses will be skipped. This cannot recall emails.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setConfirmed(false)}>Cancel</Button><Button onClick={() => send(false)} disabled={!testSent || !invitationsReady}>Confirm send</Button></DialogFooter></DialogContent></Dialog>
  </section>;
}
