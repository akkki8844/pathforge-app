import { useState, useCallback, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
// The advisor reads in the system face, as the landing chat does. Mono is
// loaded only on this route, for code and inline identifiers.
import '@fontsource-variable/geist-mono';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { notifyUsageConsumed, useUsage } from '@/contexts/UsageContext';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Lightbulb,
  Lock,
  Mic,
  PanelLeftOpen,
  RotateCcw,
  Square,
  SquarePen,
  Volume2,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { usePlanTier } from '@/hooks/usePlanTier';
import { planForTier } from '@/lib/plans';
import { useAdvisorHistory, type ConversationGroup } from '@/hooks/useAdvisorHistory';
import { useAdvisorArtifacts } from '@/hooks/useAdvisorArtifacts';
import { useAdvisorSettings } from '@/hooks/useAdvisorSettings';
import { useOutcomesData, type OutcomesProfile } from '@/hooks/useOutcomesData';
import { useRoutineTasks, useRoutineEvents } from '@/hooks/routine/useRoutineData';
import { counsellorDb } from '@/integrations/supabase/counsellor';
import { FileUploadButton } from '@/components/advisor/FileUploadButton';
import { AttachmentChips, type Attachment } from '@/components/advisor/AttachmentChips';
import { ArtifactsPanel } from '@/components/advisor/ArtifactsPanel';
import { ArtifactInlineCard } from '@/components/advisor/ArtifactInlineCard';
import { InlineGeneratedImage } from '@/components/advisor/InlineGeneratedImage';
import { SourceList } from '@/components/advisor/SourceList';
import { ImageGeneration } from '@/components/ui/ai-chat-image-generation-1';
import { ChatSidebar } from '@/components/advisor/ChatSidebar';
import { ThinkingBlock, nextThinkingKeyword } from '@/components/advisor/ThinkingBlock';
import { ToolActionCard } from '@/components/advisor/ToolActionCard';
import { AdvisorToolLog } from '@/components/advisor/AdvisorToolLog';
import { advisorMarkdownComponents } from '@/components/advisor/AdvisorCode';
import type { AdvisorArtifact } from '@/hooks/useAdvisorArtifacts';
import { ingestFile } from '@/lib/advisorUploads';
import {
  streamAdvisor,
  stripSuggestionMarker,
  AdvisorLimitError,
  type StreamedToolCall,
  type AdvisorSource,
} from '@/lib/advisorStream';
import {
  ADVISOR_MODELS,
  DEFAULT_ADVISOR_MODEL,
  modelFromGateway,
  readStoredModel,
  writeStoredModel,
  VENDOR_NAMES,
} from '@/lib/advisorModels';
import { ModelLogo } from '@/components/advisor/ModelLogo';
import { validateToolCall, TOOL_SPECS, TOOL_NAMES, type AdvisorToolCall, type AddOutcomeArgs } from '@/lib/advisorTools';
import { contextWindowFor, turnsWithinBudget, SYSTEM_OVERHEAD_TOKENS } from '@/lib/advisorContext';
import ReactMarkdown from 'react-markdown';
// GitHub-flavoured markdown: tables, task lists, strikethrough and autolinks.
// Without this plugin the advisor's tables render as literal pipe characters.
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';
import { Seo } from '@/components/Seo';
import { useKeepAlive } from '@/components/KeepAliveProvider';
import { transition } from '@/lib/motion';
import { SPRING_POP } from '@/components/landing/motion';
import { MarkTile } from '@/components/landing/brand';
import { familyFriendly } from '@/lib/familyFriendly';

/*
 * The advisor, as a chat.
 *
 * It used to be a workspace: slash commands and a command palette, installable
 * skills and plugins, projects, a context-window meter with manual
 * compaction, a reasoning-effort slider with six stations, a global voice
 * toggle. Each was defensible on its own; together they asked a student to
 * learn a tool before they could ask a question. What is left is what a chat
 * needs - a list of past conversations, a reading column, a composer - plus
 * the things that make this advisor worth talking to: answers that stream in,
 * thinking you can watch and open afterwards, files, voice input, sources, and
 * actions it can take in the app with your say-so.
 */

// Three different things can stop a turn, and they have different remedies:
// the allowance refills on a schedule and a rate limit clears on its own.
type LimitKind = 'allowance' | 'rate' | null;

interface Message {
  id: string;
  role: 'user' | 'advisor';
  text: string;
  timestamp: Date;
  /** Streamed chain-of-thought for this turn, when the model emits one. */
  reasoning?: string;
  /** How long the turn took, frozen once it finishes. */
  seconds?: number;
  artifact?: AdvisorArtifact;
  /** Pages the advisor read for this answer. Only set when a web tool ran. */
  sources?: AdvisorSource[];
  toolCalls?: AdvisorToolCall[];
  /** True when the user pressed stop and this is what had arrived. */
  partial?: boolean;
}

/**
 * The opening suggestions: one per Journey phase (Discover, Build, Apply,
 * Decide), each sending that phase's best first question. The label is short
 * enough to scan; the question is what actually gets asked.
 */
const STARTERS: { kicker: string; label: string; prompt: string }[] = [
  {
    kicker: 'Activities',
    label: 'Build my activity list',
    prompt: 'Which extracurriculars actually matter for my intended major?',
  },
  {
    kicker: 'Planning',
    label: 'Plan my week',
    prompt: 'How should I split my hours across what I am working on?',
  },
  {
    kicker: 'Essays',
    label: 'Tighten an essay draft',
    prompt: 'Read my essay and tell me where the argument goes slack.',
  },
  {
    kicker: 'Colleges',
    label: 'Pick target colleges',
    prompt: 'What schools fit my profile and goals?',
  },
];

/*
 * Follow-ups. The model's own suggestions win when it sends them, because they
 * know what was just said; these stand in when it sends none, so there is
 * always somewhere to go next.
 */
const FALLBACK_REPLIES = ['Why do you recommend that?', 'Can you give me an example?', 'What should I do first?'];

/** The model's reasoning effort when "Think" is on. */
const THINK_EFFORT = 'high' as const;

const SIDEBAR_KEY = 'pf.advisor.sidebar';

/** The slice of the Web Speech API the composer uses. Not in TypeScript's DOM lib. */
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function cleanSpeechInput(raw: string): string {
  if (!raw) return raw;
  let text = raw;
  const fillers = ['uh', 'uhh', 'uhhh', 'um', 'umm', 'er', 'erm', 'ah', 'hmm', 'mhm', 'mm'];
  const sorted = [...fillers].sort((a, b) => b.length - a.length);
  for (const f of sorted) {
    text = text.replace(new RegExp(`\\b${f}\\b[,.\\s]*`, 'gi'), ' ');
  }
  text = text.replace(/\b(\w+)(?:\s+\1\b){1,}/gi, '$1');
  text = text.replace(/\s+/g, ' ').trim();
  return text || raw;
}

/** Title for a conversation the server never got to name (e.g. after a stop). */
function localTitle(userMessage: string): string | null {
  const words = userMessage.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  if (words.length === 0) return null;
  return words.join(' ').slice(0, 60);
}

/** "Today 9:41 AM", "Yesterday 4:05 PM" or "Nov 3, 9:41 AM": the day pill over a thread. */
function dayLabel(d: Date): string {
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(new Date()) - startOf(d)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  const date = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${date}, ${time}`;
}

/** Pathforge's round avatar, with the green online dot ringed in the canvas colour. */
function AdvisorAvatar({ size, dot }: { size: number; dot: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <MarkTile className="size-full" rounded="rounded-full" />
      <span
        aria-hidden
        className="absolute bottom-0 right-0 rounded-full bg-[hsl(var(--adv-ok))] ring-2 ring-[hsl(var(--adv-canvas))]"
        style={{ width: dot, height: dot }}
      />
    </span>
  );
}

function greeting(name: string | null): string {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

/**
 * Turn a validated `add_outcome_item` call into the record shape the Outcomes
 * page stores. Every branch fills the same fields the manual "Add" forms do, so
 * an advisor-added row is indistinguishable from a hand-typed one.
 */
function applyOutcomeItem(prev: OutcomesProfile, args: AddOutcomeArgs): OutcomesProfile {
  const id = crypto.randomUUID();
  const org = args.organization;
  const detail = args.detail;
  switch (args.category) {
    case 'project':
      return {
        ...prev,
        projects: [
          ...prev.projects,
          { id, title: args.title, description: detail, duration: '', outcome: '', evidenceState: 'not_started' },
        ],
      };
    case 'leadership':
      return {
        ...prev,
        leadershipRoles: [
          ...prev.leadershipRoles,
          { id, title: args.title, organization: org, duration: '', teamSize: 0, evidenceState: 'not_started' },
        ],
      };
    case 'competition':
      return {
        ...prev,
        competitions: [
          ...prev.competitions,
          { id, name: args.title, level: 'school', result: detail, evidenceState: 'not_started' },
        ],
      };
    case 'service':
      return {
        ...prev,
        serviceRoles: [
          ...prev.serviceRoles,
          { id, role: args.title, organization: org, hours: 0, impact: detail, evidenceState: 'not_started' },
        ],
      };
    case 'internship':
      return {
        ...prev,
        internships: [
          ...prev.internships,
          { id, title: args.title, organization: org, duration: '', outcome: detail, evidenceState: 'not_started' },
        ],
      };
    case 'research':
      return {
        ...prev,
        researchOutputs: [
          ...prev.researchOutputs,
          { id, title: args.title, venue: org, role: detail || 'Contributor', evidenceState: 'not_started' },
        ],
      };
    case 'creative':
      return {
        ...prev,
        creativeWorks: [
          ...prev.creativeWorks,
          { id, title: args.title, platform: org, reach: detail, evidenceState: 'not_started' },
        ],
      };
    default:
      return prev;
  }
}

/** A small round icon button: the chat's secondary controls. */
function IconButton({
  label,
  onClick,
  children,
  className,
  disabled,
  pressed,
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[hsl(var(--adv-ink-3))] transition-colors duration-100',
        'hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))] disabled:pointer-events-none disabled:opacity-40',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]',
        className,
      )}
    >
      {children}
    </button>
  );
}

export default function Advisor() {
  const { user, onboardingData, profile, refreshOnboardingData } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    conversations,
    archivedConversations,
    renameConversation,
    saveMessage,
    deleteConversation,
    archiveConversation,
  } = useAdvisorHistory();

  const [messages, setMessages] = useState<Message[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  // Scope the app-wide keep-alive stack (audio context + worker heartbeat) to
  // only run while a message is actually being generated.
  useKeepAlive(isProcessing);
  const [isListening, setIsListening] = useState(false);
  /** The answer being read aloud, if any. */
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // Phone: the sidebar is a drawer and starts closed.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Desktop: docked by default, remembered per browser.
  const [sidebarDocked, setSidebarDocked] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(SIDEBAR_KEY) !== 'collapsed';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, sidebarDocked ? 'open' : 'collapsed');
    } catch {
      /* private mode: the sidebar still works, it just forgets. */
    }
  }, [sidebarDocked]);

  /*
   * The shell fills whatever is left of the viewport below it, and that has to
   * be measured rather than assumed: Layout stacks announcement, verification,
   * usage and guest banners above the page, and any of them can mount after
   * the first paint. The shell is overflow-hidden by design, so a stale height
   * would push the composer below the fold with no way to scroll to it. So:
   * re-measure on resize, on any size change of the page, and whenever a
   * sibling above <main> mounts, unmounts or rewraps.
   */
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [shellHeight, setShellHeight] = useState<string>('calc(100svh - 4rem)');
  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const top = el.getBoundingClientRect().top;
      // A shell shorter than this is unusable anyway, and letting it collapse
      // to nothing hides the composer.
      setShellHeight(`${Math.max(320, Math.round(window.innerHeight - top))}px`);
    };
    measure();
    window.addEventListener('resize', measure);

    const ro = new ResizeObserver(measure);
    ro.observe(document.body);

    const main = el.closest('main');
    const column = main?.parentElement ?? null;
    const observeSiblings = () => {
      if (!column) return;
      for (const child of Array.from(column.children)) {
        if (child !== main) ro.observe(child);
      }
    };
    observeSiblings();
    // `childList` only, not `subtree`: the streaming reply mutates this tree
    // on every token and none of that moves the shell.
    const mo = column
      ? new MutationObserver(() => {
          observeSiblings();
          measure();
        })
      : null;
    mo?.observe(column!, { childList: true });
    const raf = requestAnimationFrame(measure);

    return () => {
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(raf);
      mo?.disconnect();
      ro.disconnect();
    };
  }, []);

  const [limitHit, setLimitHit] = useState<LimitKind>(null);
  /*
   * A toast per failed turn is easy to miss and says nothing about whether the
   * advisor is actually down. Two failures in a row (not a limit, not a stop)
   * upgrade to a standing notice.
   */
  const [advisorDown, setAdvisorDown] = useState(false);
  const consecutiveFailuresRef = useRef(0);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const [focusArtifactId, setFocusArtifactId] = useState<string | null>(null);

  // Live turn state: one word and one timer per response.
  const [thinkingWord, setThinkingWord] = useState<string>(() => nextThinkingKeyword());
  const [thinkingSeconds, setThinkingSeconds] = useState(0);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  /*
   * What the server is waiting on, when it says. Only images get their own
   * waiting state: generation runs for tens of seconds, and a single status
   * line for that long reads as a stall.
   */
  const [streamStatusKind, setStreamStatusKind] = useState<string | null>(null);
  const [streamingId, setStreamingId] = useState<string | null>(null);

  const {
    artifacts,
    refresh: refreshArtifacts,
    getDownloadUrl: getArtifactDownloadUrl,
    remove: removeArtifact,
  } = useAdvisorArtifacts(currentConversationId);

  const { updateProfile: updateOutcomesProfile } = useOutcomesData();
  // Tasks and events go through the Planner's and Calendar's own mutations, so
  // a row the advisor creates is indistinguishable from one the student typed.
  const { createTask } = useRoutineTasks();
  const { createEvent } = useRoutineEvents();

  const { settings: advisorSettings, loading: settingsLoading, save: saveAdvisorSettings } = useAdvisorSettings();
  const { getResetLabel, getResetTime, refreshUsage } = useUsage();

  const [modelId, setModelId] = useState<string>(() => readStoredModel().id);
  const { has: hasPlan } = usePlanTier();

  // Never leave a gated model selected (e.g. a lapsed subscription): fall back
  // to the model the user can actually use.
  const rawModel = ADVISOR_MODELS.find((m) => m.id === modelId) ?? DEFAULT_ADVISOR_MODEL;
  const activeModel = hasPlan(rawModel.requiredPlan) ? rawModel : DEFAULT_ADVISOR_MODEL;

  // "Think" is one switch over the stored reasoning effort. Any effort above
  // none counts as on, so a setting saved by the old slider still reads right.
  const thinking = advisorSettings.reasoning_effort !== 'none';

  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0] || null;

  // `advisor_settings.model` is the value the edge function reads, so once it
  // has loaded it wins over the browser copy.
  const adoptedServerModel = useRef(false);
  useEffect(() => {
    if (settingsLoading || adoptedServerModel.current) return;
    adoptedServerModel.current = true;
    const fromServer = modelFromGateway(advisorSettings.model);
    if (fromServer.id !== modelId && hasPlan(fromServer.requiredPlan)) {
      setModelId(fromServer.id);
      writeStoredModel(fromServer.id);
    }
  }, [settingsLoading, advisorSettings.model, modelId, hasPlan]);

  const selectModel = useCallback(
    (id: string) => {
      const m = ADVISOR_MODELS.find((o) => o.id === id) ?? DEFAULT_ADVISOR_MODEL;
      if (!hasPlan(m.requiredPlan)) {
        const plan = planForTier(m.requiredPlan);
        toast({
          title: `${m.modelName} comes with ${plan.name}`,
          description: `Upgrade to ${plan.name} ($${plan.priceUSD}/mo) to use ${m.modelName}.`,
          action: (
            <ToastAction altText="Upgrade" onClick={() => navigate('/pricing')}>
              Upgrade
            </ToastAction>
          ),
        });
        return;
      }
      setModelId(m.id);
      writeStoredModel(m.id);
      // The tier maps to a gateway model id, which the edge function
      // re-validates against its own allowlist before using.
      saveAdvisorSettings({ model: m.gateway }).catch(() => {
        toast({ variant: 'destructive', title: "Couldn't switch model", description: 'Please try again.' });
      });
    },
    [hasPlan, navigate, toast, saveAdvisorSettings],
  );

  const toggleThinking = useCallback(() => {
    saveAdvisorSettings({ reasoning_effort: thinking ? 'none' : THINK_EFFORT }).catch(() => {
      toast({ variant: 'destructive', title: "Couldn't change that", description: 'Please try again.' });
    });
  }, [thinking, saveAdvisorSettings, toast]);

  // A new file from the advisor opens the panel that holds it.
  const lastArtifactIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (artifacts.length === 0) return;
    const latest = artifacts[0];
    if (lastArtifactIdRef.current && lastArtifactIdRef.current !== latest.id) {
      setArtifactsOpen(true);
    }
    lastArtifactIdRef.current = latest.id;
  }, [artifacts]);

  /* ------------------------------------------------------------ attachments */

  const handleFilesSelected = useCallback(
    async (files: File[]) => {
      if (!user) {
        toast({ variant: 'destructive', title: 'Sign in to attach files' });
        return;
      }
      const placeholders: Attachment[] = files.map((f) => ({
        id: crypto.randomUUID(),
        name: f.name,
        size: f.size,
        mime: f.type,
        kind: 'other',
        status: 'uploading',
      }));
      setAttachments((prev) => [...prev, ...placeholders]);
      await Promise.all(
        files.map(async (f, i) => {
          const ph = placeholders[i];
          try {
            const result = await ingestFile(f, user.id);
            setAttachments((prev) => prev.map((a) => (a.id === ph.id ? { ...result, id: ph.id } : a)));
          } catch (err) {
            setAttachments((prev) =>
              prev.map((a) => (a.id === ph.id ? { ...a, status: 'error', error: (err as Error).message } : a)),
            );
          }
        }),
      );
    },
    [user, toast],
  );

  const removeAttachment = (id: string) => setAttachments((prev) => prev.filter((a) => a.id !== id));

  const handleComposerDragOver = useCallback((e: React.DragEvent<HTMLFormElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  }, []);

  const handleComposerDragEnter = useCallback((e: React.DragEvent<HTMLFormElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  }, []);

  const handleComposerDragLeave = useCallback((e: React.DragEvent<HTMLFormElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFiles(false);
  }, []);

  const handleComposerDrop = useCallback(
    (e: React.DragEvent<HTMLFormElement>) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length) handleFilesSelected(files);
    },
    [handleFilesSelected],
  );

  /**
   * A large paste (an essay draft, a code dump) becomes a "Pasted" chip instead
   * of filling the box: same path as a real file, without a storage upload.
   */
  const handleComposerPaste = useCallback((e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData('text/plain');
    if (text.length <= 300) return;
    e.preventDefault();
    setAttachments((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: `${text.trim().split(/\s+/).slice(0, 6).join(' ')}...`,
        size: text.length,
        mime: 'text/plain',
        kind: 'text',
        status: 'ready',
        extractedText: text.slice(0, 30000),
        summary: `Pasted text (${text.length} chars).`,
        pasted: true,
      },
    ]);
  }, []);

  /* ----------------------------------------------------------------- scroll */

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<Message[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /*
   * Follow the answer while it streams, but only while the reader is at the
   * bottom. Someone who scrolls up to re-read a paragraph must not be yanked
   * back down by every new token; the jump button brings them back.
   */
  const stickRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const onMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
    stickRef.current = near;
    setAtBottom((prev) => (prev === near ? prev : near));
  }, []);

  const scrollToBottom = useCallback(
    (smooth: boolean) => {
      const el = messagesContainerRef.current;
      if (!el) return;
      stickRef.current = true;
      el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduceMotion ? 'smooth' : 'auto' });
    },
    [reduceMotion],
  );

  // The column shrinks when the composer grows (a pasted file, a long draft);
  // a reader who was at the bottom stays there.
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (stickRef.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Runs on every flush of the stream, and again when the turn settles and the
  // actions and follow-ups appear under it.
  useLayoutEffect(() => {
    if (messages.length === 0) return;
    const el = messagesContainerRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, isProcessing, suggestions]);

  // One word per response, held for the whole response; the timer ticks
  // alongside it. Runs on the false-to-true edge only.
  useEffect(() => {
    if (!isProcessing) return;
    setThinkingWord(nextThinkingKeyword());
    setThinkingSeconds(0);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setThinkingSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isProcessing]);

  // The box grows with what is typed, up to a limit, then scrolls.
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 240)}px`;
  }, [textInput, messages.length]);

  // The composer moves from the middle of the page to its foot when the first
  // message is sent, which remounts it. Keep the cursor in it on desktop.
  const hadMessages = useRef(false);
  useEffect(() => {
    const has = messages.length > 0;
    if (has && !hadMessages.current && window.innerWidth >= 768) textareaRef.current?.focus();
    hadMessages.current = has;
  }, [messages.length]);

  // Abort any in-flight response if the page goes away.
  useEffect(() => () => abortRef.current?.abort(), []);

  // Lets the app's corner buttons step out of the composer's way (index.css).
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-advisor', '');
    return () => root.removeAttribute('data-advisor');
  }, []);

  /* ------------------------------------------------------------------ voice */

  useEffect(() => {
    const SR = speechRecognitionCtor();
    if (!SR) return;
    const recognition = new SR();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    let finalBuffer = '';
    recognition.onresult = (event) => {
      let interim = '';
      finalBuffer = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalBuffer += t;
        else interim += t;
      }
      const live = (finalBuffer || interim).trim();
      if (live) setTextInput(live);
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        toast({
          variant: 'destructive',
          title: 'Microphone blocked',
          description: 'Allow microphone access in your browser, then try again.',
        });
      }
    };
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;

    return () => {
      recognitionRef.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, [toast]);

  const startListening = useCallback(async () => {
    window.speechSynthesis?.cancel();
    setSpeakingId(null);
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      recognitionRef.current?.abort();
      await new Promise((r) => setTimeout(r, 80));
      recognitionRef.current?.start();
      setIsListening(true);
    } catch {
      toast({
        variant: 'destructive',
        title: 'Microphone access required',
        description: 'Please allow microphone access to use voice input.',
      });
    }
  }, [toast]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const voiceSupported = speechRecognitionCtor() !== null;

  /** Read one answer aloud, or stop if it is the one already being read. */
  const toggleSpeak = useCallback(
    (id: string, text: string) => {
      if (!speechSupported) return;
      window.speechSynthesis.cancel();
      if (speakingId === id) {
        setSpeakingId(null);
        return;
      }
      const clean = text
        .replace(/\*+/g, '')
        .replace(/#+\s*/g, '')
        .replace(/`+/g, '')
        .replace(/\|/g, ' ')
        .replace(/\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = 1.05;
      utterance.onend = () => setSpeakingId((cur) => (cur === id ? null : cur));
      utterance.onerror = () => setSpeakingId((cur) => (cur === id ? null : cur));
      setSpeakingId(id);
      window.speechSynthesis.speak(utterance);
    },
    [speakingId, speechSupported],
  );

  /* ------------------------------------------------------------- tool calls */

  const patchToolCall = useCallback((messageId: string, toolId: string, patch: Partial<AdvisorToolCall>) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, toolCalls: (m.toolCalls || []).map((t) => (t.id === toolId ? { ...t, ...patch } : t)) }
          : m,
      ),
    );
  }, []);

  /**
   * Run one validated tool call. This is the only place a model-originated
   * action reaches the app, and it only ever sees calls that already passed
   * `validateToolCall`: unknown names and out-of-allowlist routes never get here.
   */
  const executeToolCall = useCallback(
    async (messageId: string, tool: AdvisorToolCall) => {
      patchToolCall(messageId, tool.id, { status: 'running' });
      try {
        if (tool.call.name === 'navigate') {
          patchToolCall(messageId, tool.id, { status: 'done', summary: tool.call.args.path });
          navigate(tool.call.args.path);
          return;
        }
        // add_task / schedule_event: the same mutations the Planner and the
        // Calendar use, so the row lands under RLS with the owner derived from
        // the session. Both required a click to get here.
        if (tool.call.name === 'add_task') {
          const t = tool.call.args;
          await createTask({
            title: t.title,
            description: t.description || null,
            due_at: t.dueAt || null,
            priority: t.priority,
          } as never);
          patchToolCall(messageId, tool.id, {
            status: 'done',
            summary: t.dueAt ? 'Added to your tasks, with its due date.' : 'Added to your tasks.',
          });
          return;
        }
        if (tool.call.name === 'schedule_event') {
          const e = tool.call.args;
          await createEvent({
            title: e.title,
            description: e.description || null,
            category: e.category,
            starts_at: e.startsAt,
            ends_at: e.endsAt || null,
            all_day: false,
          } as never);
          patchToolCall(messageId, tool.id, { status: 'done', summary: 'Added to your calendar.' });
          return;
        }
        if (tool.call.name === 'add_application') {
          const a = tool.call.args;
          // `student_id` is not sent: the column defaults to auth.uid() and RLS
          // checks it, so the browser has no say in whose list this lands on.
          const { error } = await counsellorDb.from('student_applications').insert({
            college_name: a.collegeName,
            country: a.country || null,
            application_round: a.round || null,
            deadline: a.deadline || null,
            status: a.status,
          } as never);
          if (error) throw error;
          patchToolCall(messageId, tool.id, { status: 'done', summary: `${a.collegeName} added to your college list.` });
          return;
        }
        if (tool.call.name !== 'add_outcome_item') {
          // Skills are no longer part of the advisor; nothing to run.
          patchToolCall(messageId, tool.id, { status: 'dismissed', summary: 'Nothing was changed.' });
          return;
        }
        // add_outcome_item goes through the same RLS-scoped hook the Outcomes
        // page writes with. No user id crosses the wire.
        const args = tool.call.args;
        updateOutcomesProfile((prev) => applyOutcomeItem(prev, args));
        patchToolCall(messageId, tool.id, { status: 'done', summary: 'Saved to your Outcomes profile.' });
      } catch (e) {
        patchToolCall(messageId, tool.id, {
          status: 'failed',
          error: e instanceof Error ? e.message : 'The action could not be completed.',
        });
      }
    },
    [createEvent, createTask, navigate, patchToolCall, updateOutcomesProfile],
  );

  const confirmToolCall = useCallback(
    (messageId: string, toolId: string) => {
      const msg = messagesRef.current.find((m) => m.id === messageId);
      const tool = msg?.toolCalls?.find((t) => t.id === toolId);
      if (!tool || tool.status !== 'pending') return;
      void executeToolCall(messageId, tool);
    },
    [executeToolCall],
  );

  const dismissToolCall = useCallback(
    (messageId: string, toolId: string) => {
      patchToolCall(messageId, toolId, { status: 'dismissed', summary: 'Nothing was changed.' });
    },
    [patchToolCall],
  );

  /* ---------------------------------------------------------------- sending */

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const sendMessage = useCallback(
    async (raw: string, fromVoice = false) => {
      const cleaned = fromVoice ? cleanSpeechInput(raw) : raw.trim();
      if ((!cleaned && attachments.length === 0) || isProcessing) return;
      // A file still uploading would be dropped silently by the payload below.
      if (attachments.some((a) => a.status === 'uploading' || a.status === 'processing')) return;

      if (isListening) stopListening();
      setIsProcessing(true);
      setLimitHit(null);
      setTextInput('');
      setStreamStatus(null);
      setStreamStatusKind(null);
      // Stale follow-ups belong to the previous answer.
      setSuggestions([]);

      const readyAttachments = attachments.filter((a) => a.status === 'ready');
      const attachmentsPayload = readyAttachments.map((a) => ({
        name: a.name,
        mime: a.mime,
        kind: a.kind,
        summary: a.summary,
        extractedText: a.extractedText,
        dataUrl: a.kind === 'image' ? a.dataUrl : undefined,
      }));
      setAttachments([]);

      const displayText =
        cleaned ||
        (readyAttachments.length
          ? `(Sent ${readyAttachments.length} attachment${readyAttachments.length > 1 ? 's' : ''})`
          : '');

      const userMsg: Message = {
        id: crypto.randomUUID(),
        role: 'user',
        text: displayText,
        timestamp: new Date(),
      };
      const answerId = crypto.randomUUID();
      const answerMsg: Message = {
        id: answerId,
        role: 'advisor',
        text: '',
        timestamp: new Date(),
        reasoning: '',
        toolCalls: [],
      };
      const historyForServer = [...messagesRef.current, userMsg];
      stickRef.current = true;
      setMessages([...messagesRef.current, userMsg, answerMsg]);
      setStreamingId(answerId);

      /*
       * How much transcript to send. A quarter of the window is held back for
       * the answer itself; anything older than the remainder is dropped whole
       * rather than cut mid-message.
       */
      const windowTokens = contextWindowFor(activeModel);
      const historyBudget = Math.max(
        2_000,
        windowTokens - SYSTEM_OVERHEAD_TOKENS - Math.round(windowTokens * 0.25),
      );
      const historyPayload = turnsWithinBudget(
        historyForServer.map((m) => ({ role: m.role, text: m.text })),
        historyBudget,
      );

      const isFirstInConversation = !currentConversationId;
      const startedAt = Date.now();

      // Tokens land far faster than React should re-render, so they buffer in
      // refs and flush once per animation frame.
      const textBuf = { current: '' };
      const reasonBuf = { current: '' };
      let flushQueued = false;
      const flush = () => {
        flushQueued = false;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === answerId
              ? { ...m, text: stripSuggestionMarker(textBuf.current), reasoning: reasonBuf.current }
              : m,
          ),
        );
      };
      const scheduleFlush = () => {
        if (flushQueued) return;
        flushQueued = true;
        requestAnimationFrame(flush);
      };

      const controller = new AbortController();
      abortRef.current = controller;

      const autoRun: AdvisorToolCall[] = [];

      const registerTool = (t: StreamedToolCall) => {
        // Skills are gone from the advisor. A deployment that still offers the
        // model these tools gets its calls ignored rather than shown.
        if (t.name === 'install_skill' || t.name === 'remove_skill') return;
        const verdict = validateToolCall(t.name, t.args);
        if (!verdict.ok) {
          const rejected: AdvisorToolCall = {
            id: t.id,
            // Name only selects the card's icon and labels. A name we don't
            // recognise at all borrows navigate's.
            name: (TOOL_NAMES as readonly string[]).includes(t.name)
              ? (t.name as AdvisorToolCall['name'])
              : 'navigate',
            call: { name: 'navigate', args: { path: '/advisor', label: 'Blocked action' } },
            status: 'rejected',
            summary: verdict.reason,
          };
          setMessages((prev) =>
            prev.map((m) => (m.id === answerId ? { ...m, toolCalls: [...(m.toolCalls || []), rejected] } : m)),
          );
          return;
        }
        const spec = TOOL_SPECS[verdict.call.name];
        const entry: AdvisorToolCall = {
          id: t.id,
          name: verdict.call.name,
          call: verdict.call,
          status: 'pending',
          summary: spec.requiresConfirmation ? 'Waiting for you to confirm.' : '',
        };
        setMessages((prev) =>
          prev.map((m) => (m.id === answerId ? { ...m, toolCalls: [...(m.toolCalls || []), entry] } : m)),
        );
        // Auto-run tools wait until the answer is on screen and saved:
        // navigating away mid-stream would kill the response being written.
        if (!spec.requiresConfirmation) autoRun.push(entry);
      };

      try {
        const result = await streamAdvisor(
          {
            message: cleaned || 'Please review the attached files.',
            onboardingData: {
              ...(onboardingData || {}),
              full_name: profile?.full_name || null,
              current_page: 'Advisor',
            },
            conversationHistory: historyPayload,
            generateTitle: isFirstInConversation,
            attachments: attachmentsPayload,
            conversationId: currentConversationId,
            language: (typeof window !== 'undefined' && localStorage.getItem('pf_language')) || 'en',
          },
          {
            onReasoning: (d) => {
              reasonBuf.current += d;
              scheduleFlush();
            },
            onText: (d) => {
              textBuf.current += d;
              scheduleFlush();
            },
            onStatus: (label, kind) => {
              setStreamStatus(label);
              setStreamStatusKind(kind ?? null);
            },
            onTool: registerTool,
            onArtifact: () => void refreshArtifacts(),
            // Attached the moment the search returns, so the pages being read
            // are on screen while the answer is still being written from them.
            onSources: (sources) =>
              setMessages((prev) => prev.map((m) => (m.id === answerId ? { ...m, sources } : m))),
          },
          controller.signal,
        );

        notifyUsageConsumed();
        const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const finalText = result.response || textBuf.current.trim();

        setMessages((prev) =>
          prev.map((m) =>
            m.id === answerId
              ? {
                  ...m,
                  text: finalText,
                  reasoning: result.reasoning || reasonBuf.current,
                  seconds,
                  artifact: (result.artifact as AdvisorArtifact) || undefined,
                  sources: result.sources.length ? result.sources : m.sources,
                }
              : m,
          ),
        );

        setSuggestions(result.suggestions);
        if (result.artifact) void refreshArtifacts();
        if (result.action?.type === 'update_major') {
          void refreshOnboardingData();
          toast({ title: 'Major updated', description: `Your intended major is now ${result.action.value}.` });
        }

        if (user && finalText) {
          const savedId = await saveMessage(
            cleaned,
            finalText,
            currentConversationId || undefined,
            result.topics,
            result.title,
          );
          if (savedId && !currentConversationId) setCurrentConversationId(savedId);
        }

        // Now that the answer is rendered and persisted, act on it.
        for (const tool of autoRun) {
          await executeToolCall(answerId, tool);
        }

        consecutiveFailuresRef.current = 0;
        setAdvisorDown(false);
      } catch (error) {
        const isAbort = error instanceof DOMException && error.name === 'AbortError';

        if (isAbort) {
          // Stopping keeps what arrived: the turn was already charged.
          notifyUsageConsumed();
          const partialText = stripSuggestionMarker(textBuf.current).trim();
          const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
          setMessages((prev) =>
            prev.flatMap((m) => {
              if (m.id !== answerId) return [m];
              if (!partialText && !reasonBuf.current) return [];
              return [{ ...m, text: partialText, reasoning: reasonBuf.current, seconds, partial: true }];
            }),
          );
          if (user && partialText) {
            const savedId = await saveMessage(
              cleaned,
              partialText,
              currentConversationId || undefined,
              [],
              isFirstInConversation ? localTitle(cleaned) : null,
            );
            if (savedId && !currentConversationId) setCurrentConversationId(savedId);
          }
        } else if (error instanceof AdvisorLimitError) {
          notifyUsageConsumed();
          void refreshUsage();
          setLimitHit(error.kind);
          setMessages((prev) => prev.filter((m) => m.id !== answerId && m.id !== userMsg.id));
          setTextInput(cleaned);
        } else {
          toast({
            variant: 'destructive',
            title: 'The advisor could not answer',
            description:
              error instanceof Error ? error.message : 'We could not reach the advisor. Please try again in a moment.',
          });
          setMessages((prev) => prev.filter((m) => m.id !== answerId && m.id !== userMsg.id));
          // The composer cleared the question on send; put it back so a
          // service hiccup never costs the student what they typed.
          setTextInput(cleaned);
          consecutiveFailuresRef.current += 1;
          if (consecutiveFailuresRef.current >= 2) setAdvisorDown(true);
        }
      } finally {
        abortRef.current = null;
        setStreamingId(null);
        setStreamStatus(null);
        setStreamStatusKind(null);
        setIsProcessing(false);
      }
    },
    [
      isProcessing,
      isListening,
      stopListening,
      onboardingData,
      profile,
      user,
      toast,
      currentConversationId,
      saveMessage,
      refreshOnboardingData,
      attachments,
      refreshArtifacts,
      executeToolCall,
      refreshUsage,
      activeModel,
    ],
  );

  const copyMessageText = useCallback(
    async (id: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(id);
        window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
      } catch {
        toast({ variant: 'destructive', title: 'Could not copy to clipboard' });
      }
    },
    [toast],
  );

  /** Drops this answer and re-sends the question that produced it. */
  const retryMessage = useCallback(
    (answerIndex: number) => {
      if (isProcessing) return;
      let userIndex = -1;
      for (let i = answerIndex - 1; i >= 0; i -= 1) {
        if (messagesRef.current[i].role === 'user') {
          userIndex = i;
          break;
        }
      }
      if (userIndex < 0) return;
      const userText = messagesRef.current[userIndex].text;
      // The question goes out again as a new turn, so it and everything after
      // it leave the thread rather than appearing twice.
      const kept = messagesRef.current.slice(0, userIndex);
      messagesRef.current = kept;
      setMessages(kept);
      sendMessage(userText);
    },
    [isProcessing, sendMessage],
  );

  // Auto-send a prompt handed over from another page (`/advisor?prompt=`).
  const autoSentRef = useRef(false);
  useEffect(() => {
    if (autoSentRef.current) return;
    const prompt = searchParams.get('prompt');
    if (!prompt || isProcessing) return;
    autoSentRef.current = true;
    const next = new URLSearchParams(searchParams);
    next.delete('prompt');
    setSearchParams(next, { replace: true });
    sendMessage(prompt);
  }, [searchParams, setSearchParams, sendMessage, isProcessing]);

  const startNewChat = useCallback(() => {
    stopStreaming();
    window.speechSynthesis?.cancel();
    setSpeakingId(null);
    setMessages([]);
    setCurrentConversationId(null);
    setTextInput('');
    setAttachments([]);
    setLimitHit(null);
    setSuggestions([]);
  }, [stopStreaming]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isProcessing) return;
    if (textInput.trim() || attachments.some((a) => a.status === 'ready')) {
      sendMessage(textInput.trim(), isListening);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter is a new line. An IME composition (Japanese,
    // Chinese, Korean input) uses Enter to confirm a word, not to send.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const loadConversation = (conv: ConversationGroup) => {
    stopStreaming();
    window.speechSynthesis?.cancel();
    setSpeakingId(null);
    stickRef.current = true;
    setMessages(
      conv.messages.map((m) => ({
        id: crypto.randomUUID(),
        role: m.role,
        text: m.text,
        timestamp: new Date(m.timestamp),
      })),
    );
    setCurrentConversationId(conv.conversation_id);
    setLimitHit(null);
    setSuggestions([]);
  };

  const handleDeleteConversation = useCallback(
    async (conversationId: string) => {
      const ok = await deleteConversation(conversationId);
      if (ok && conversationId === currentConversationId) {
        setMessages([]);
        setCurrentConversationId(null);
      }
    },
    [deleteConversation, currentConversationId],
  );

  const handleArchiveConversation = useCallback(
    (conversationId: string, archived: boolean) => {
      archiveConversation(conversationId, archived);
      if (archived && conversationId === currentConversationId) startNewChat();
    },
    [archiveConversation, currentConversationId, startNewChat],
  );

  const canSend =
    (textInput.trim().length > 0 || attachments.some((a) => a.status === 'ready')) &&
    !attachments.some((a) => a.status === 'uploading' || a.status === 'processing');

  const empty = messages.length === 0;

  /*
   * Follow-ups under the last answer: the model's own when it sent some,
   * otherwise three that fit almost any answer. Only once the last thing said
   * was a finished answer.
   */
  const lastMessage = messages[messages.length - 1];
  const quickReplies = useMemo(() => {
    if (!lastMessage || lastMessage.role !== 'advisor' || !lastMessage.text.trim() || lastMessage.partial) return [];
    if (suggestions.length > 0) return suggestions.map(familyFriendly);
    return FALLBACK_REPLIES;
  }, [suggestions, lastMessage]);

  const openSidebar = () => {
    if (window.innerWidth >= 768) setSidebarDocked(true);
    else setSidebarOpen(true);
  };

  /* --------------------------------------------------------------- composer */

  const composer = (
    <div>
      <AnimatePresence initial={false}>
        {(advisorDown || limitHit) && (
          <motion.div
            key={advisorDown ? 'down' : 'limit'}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={transition.base}
            role="status"
            className="mb-2.5 flex items-start gap-3 rounded-[18px] border border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-card))] px-4 py-3"
          >
            <span
              className={cn(
                'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                advisorDown ? 'bg-destructive/10 text-destructive' : 'bg-[hsl(var(--adv-accent-soft))] text-[hsl(var(--adv-accent))]',
              )}
            >
              {advisorDown ? <WifiOff size={16} strokeWidth={1.75} /> : <Zap size={16} strokeWidth={1.75} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium text-[hsl(var(--adv-ink))]">
                {advisorDown
                  ? "The advisor can't reach its AI service right now"
                  : limitHit === 'allowance'
                    ? "You've used all of your allowance"
                    : 'Too many messages at once'}
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-[hsl(var(--adv-ink-3))]">
                {advisorDown
                  ? "It's an outage on our side, not your account. Try again in a minute."
                  : limitHit === 'allowance'
                    ? `${getResetLabel()} in ${getResetTime()}. Upgrade for more sooner.`
                    : 'Wait a few seconds and send it again.'}
              </p>
              {!advisorDown && limitHit === 'allowance' && (
                <button
                  type="button"
                  onClick={() => navigate('/pricing')}
                  className="aq-btn aq-gloss aq-raise mt-2 inline-flex h-8 items-center rounded-full bg-[hsl(var(--adv-ink))] px-3 text-[13px] font-medium text-[hsl(var(--adv-canvas))] transition-opacity hover:opacity-90"
                >
                  See plans
                </button>
              )}
            </div>
            <IconButton
              label="Dismiss"
              onClick={() => {
                if (advisorDown) {
                  consecutiveFailuresRef.current = 0;
                  setAdvisorDown(false);
                } else setLimitHit(null);
              }}
              className="-mr-1.5 -mt-1"
            >
              <X size={15} strokeWidth={1.75} />
            </IconButton>
          </motion.div>
        )}
      </AnimatePresence>

      <form
        onSubmit={handleSubmit}
        onDragEnter={handleComposerDragEnter}
        onDragOver={handleComposerDragOver}
        onDragLeave={handleComposerDragLeave}
        onDrop={handleComposerDrop}
        onClick={(e) => {
          // The whole card is the writing surface: a click on its padding
          // lands the cursor in the box rather than doing nothing.
          if (e.target === e.currentTarget) textareaRef.current?.focus();
        }}
        className={cn(
          'relative flex cursor-text flex-col rounded-[22px] border bg-[hsl(var(--adv-field))] transition-[border-color,box-shadow] duration-150',
          'border-[hsl(var(--adv-line))] shadow-[0_1px_2px_hsl(var(--adv-shadow)/0.04)]',
          'focus-within:border-[hsl(var(--adv-accent)/0.4)] focus-within:shadow-[0_0_0_4px_hsl(var(--adv-accent)/0.12)]',
          isListening && 'border-destructive/50 focus-within:border-destructive/60',
        )}
      >
        {isDraggingFiles && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[22px] border-2 border-dashed border-[hsl(var(--adv-accent)/0.6)] bg-[hsl(var(--adv-field)/0.95)]">
            <span className="text-[14px] font-medium text-[hsl(var(--adv-accent))]">Drop files to add them</span>
          </div>
        )}
        <AttachmentChips items={attachments} onRemove={removeAttachment} />
        <Textarea
          ref={textareaRef}
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handleComposerPaste}
          placeholder={isListening ? 'Listening...' : empty ? 'Ask Pathforge anything' : 'Reply to Pathforge'}
          rows={1}
          aria-label="Message Pathforge"
          className="min-h-[52px] w-full min-w-0 resize-none border-0 bg-transparent px-5 pb-1 pt-4 text-[15.5px] leading-[1.55] text-[hsl(var(--adv-ink))] shadow-none placeholder:text-[hsl(var(--adv-ink-3))] focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        <div className="flex items-center gap-1.5 px-2.5 pb-2.5 pt-1">
          <FileUploadButton onFiles={handleFilesSelected} disabled={isProcessing} />
          <button
            type="button"
            onClick={toggleThinking}
            aria-pressed={thinking}
            title={thinking ? 'Thinking before answering. Slower, more careful.' : 'Think before answering'}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] transition-colors duration-100',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]',
              thinking
                ? 'bg-[hsl(var(--adv-accent-soft))] font-semibold text-[hsl(var(--adv-accent))]'
                : 'font-medium text-[hsl(var(--adv-ink-2))] hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))]',
            )}
          >
            <Lightbulb size={16} strokeWidth={1.75} />
            Think
          </button>

          <div className="ml-auto flex items-center gap-1.5">
            {voiceSupported && !isProcessing && (
              <button
                type="button"
                onClick={isListening ? stopListening : startListening}
                aria-label={isListening ? 'Stop dictation' : 'Dictate'}
                title={isListening ? 'Stop dictation' : 'Dictate'}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-100',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]',
                  isListening
                    ? 'bg-destructive/10 text-destructive'
                    : 'text-[hsl(var(--adv-ink-2))] hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))]',
                )}
              >
                {isListening ? (
                  <span className="relative flex h-3 w-3">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive/50 motion-reduce:animate-none" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-destructive" />
                  </span>
                ) : (
                  <Mic size={17} strokeWidth={1.75} />
                )}
              </button>
            )}
            {isProcessing ? (
              <button
                type="button"
                onClick={stopStreaming}
                aria-label="Stop generating"
                title="Stop generating"
                className="aq-btn aq-gloss aq-raise flex h-9 w-9 items-center justify-center rounded-full bg-[hsl(var(--adv-ink))] text-[hsl(var(--adv-canvas))] transition-transform duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))] focus-visible:ring-offset-2"
              >
                <Square size={12} className="fill-current" strokeWidth={0} />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                title="Send"
                className={cn(
                  'aq-btn flex h-9 w-9 items-center justify-center rounded-full',
                  canSend
                    ? 'aq-gloss aq-blue'
                    : 'cursor-default bg-[hsl(var(--adv-active))] text-[hsl(var(--adv-ink-3))]',
                )}
              >
                <ArrowUp size={18} strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      </form>
      <p className="mt-2.5 text-center text-[12px] text-[hsl(var(--adv-ink-3))]">
        Pathforge can make mistakes. Check important dates.
      </p>
    </div>
  );

  /* ------------------------------------------------------------------ page */

  return (
    <div
      ref={shellRef}
      style={{ height: shellHeight }}
      className="advisor-shell flex min-h-0 overflow-hidden bg-[hsl(var(--adv-canvas))]"
    >
      <Seo
        title="Advisor"
        description="Chat with your Pathforge AI advisor for personalized college application guidance."
        path="/advisor"
      />

      <ChatSidebar
        conversations={conversations}
        archivedConversations={archivedConversations}
        currentConversationId={currentConversationId}
        onNewChat={startNewChat}
        onSelect={loadConversation}
        onRename={renameConversation}
        onDelete={handleDeleteConversation}
        onArchive={handleArchiveConversation}
        open={sidebarDocked}
        onOpenChange={setSidebarDocked}
        mobileOpen={sidebarOpen}
        onMobileOpenChange={setSidebarOpen}
      />

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Title bar: the same one the landing chat shows. */}
        <div className="flex h-14 shrink-0 items-center gap-1 border-b border-[hsl(var(--adv-line))] px-3">
          <div className={cn('flex items-center gap-0.5', sidebarDocked && 'md:hidden')}>
            <IconButton label="Open sidebar" onClick={openSidebar} className="h-9 w-9">
              <PanelLeftOpen size={17} strokeWidth={1.75} />
            </IconButton>
            <IconButton label="New chat" onClick={startNewChat} className="h-9 w-9">
              <SquarePen size={17} strokeWidth={1.75} />
            </IconButton>
          </div>

          <div className="ml-1 flex min-w-0 items-center gap-2.5">
            <AdvisorAvatar size={34} dot={11} />
            <div className="min-w-0 leading-tight">
              <div className="text-[15px] font-semibold tracking-[-0.01em] text-[hsl(var(--adv-ink))]">Pathforge</div>
              <div className="relative h-[17px] overflow-hidden text-[12px]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={isProcessing ? 'busy' : 'idle'}
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    className={cn(
                      'truncate',
                      isProcessing ? 'text-[hsl(var(--adv-accent))]' : 'text-[hsl(var(--adv-ink-3))]',
                    )}
                  >
                    {isProcessing ? streamStatus || 'Thinking' : 'AI college guide \u00b7 online'}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          <div className="ml-auto shrink-0">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="aq-btn inline-flex h-8 items-center gap-1.5 rounded-full px-2 text-[13px] font-medium text-[hsl(var(--adv-ink-2))] transition-colors hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))] data-[state=open]:bg-[hsl(var(--adv-hover))]"
              >
                <ModelLogo vendor={activeModel.vendor} className="h-4 w-4" />
                {activeModel.modelName}
                <ChevronDown size={14} strokeWidth={1.75} className="text-[hsl(var(--adv-ink-3))]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="advisor-shell w-[19rem] rounded-2xl p-1.5">
              <DropdownMenuLabel className="px-2.5 pb-1.5 pt-1 text-[12px] font-medium text-muted-foreground">
                Model
              </DropdownMenuLabel>
              {ADVISOR_MODELS.map((m) => {
                const locked = !hasPlan(m.requiredPlan);
                const active = m.id === activeModel.id;
                return (
                  <DropdownMenuItem
                    key={m.id}
                    onSelect={() => selectModel(m.id)}
                    className="flex items-start gap-3 rounded-xl px-2.5 py-2.5"
                  >
                    <span className="mt-px flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                      <ModelLogo vendor={m.vendor} className="h-[18px] w-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[14px] font-medium">
                        {m.modelName}
                        <span className="text-[12px] font-normal text-muted-foreground">{VENDOR_NAMES[m.vendor]}</span>
                        {locked && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-px text-[11px] font-medium text-muted-foreground">
                            <Lock className="h-2.5 w-2.5" />
                            {planForTier(m.requiredPlan).name}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{m.blurb}</div>
                    </div>
                    {active && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
        </div>

        {/* Conversation */}
        <div
          ref={messagesContainerRef}
          onScroll={onMessagesScroll}
          className="relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
        >
          {empty ? (
            <div className="flex min-h-full flex-col items-center justify-center px-4 pb-10 pt-4 sm:px-6">
              <div className="w-full max-w-[44rem]">
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={transition.slow}
                  className="mb-8 flex flex-col items-center text-center"
                >
                  <AdvisorAvatar size={56} dot={16} />
                  <h1 className="mt-5 text-balance text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-[hsl(var(--adv-ink))] sm:text-[34px]">
                    {greeting(firstName)}
                  </h1>
                  <p className="mx-auto mt-3 max-w-[30rem] text-balance text-[15.5px] leading-[1.55] text-[hsl(var(--adv-ink-3))]">
                    Your college guide. I already know your profile, so ask about your list, essays, activities or week.
                  </p>
                </motion.div>
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...transition.slow, delay: 0.05 }}
                >
                  {composer}
                </motion.div>
                {/* Starters, as cards: the question each one sends is readable
                    before it is sent. */}
                <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {STARTERS.map((s, i) => (
                    <motion.button
                      key={s.label}
                      type="button"
                      onClick={() => sendMessage(s.prompt)}
                      initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ ...SPRING_POP, delay: 0.12 + i * 0.06 }}
                      className="aq-row flex min-w-0 flex-col items-start rounded-[18px] border border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-card))] px-4 py-3 text-left transition-[background-color,border-color] duration-150 hover:border-[hsl(var(--adv-line-strong))] hover:bg-[hsl(var(--adv-field))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
                    >
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[hsl(var(--adv-ink-3))]">
                        {s.kicker}
                      </span>
                      <span className="mt-1 text-[14px] font-semibold tracking-[-0.006em] text-[hsl(var(--adv-ink))]">
                        {s.label}
                      </span>
                      <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-[hsl(var(--adv-ink-3))]">
                        {s.prompt}
                      </span>
                    </motion.button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-[46rem] px-4 pb-8 pt-4 sm:px-6">
              <div className="mb-5 flex justify-center">
                <span className="rounded-full bg-[hsl(var(--adv-bubble))] px-3 py-1 text-[11px] text-[hsl(var(--adv-ink-3))]">
                  {dayLabel(messages[0].timestamp)}
                </span>
              </div>
              {messages.map((msg, msgIndex) => {
                const isStreamingThis = streamingId === msg.id;
                const isLast = msgIndex === messages.length - 1;
                // Close together within one speaker's run, further apart between speakers.
                const gap =
                  msgIndex === 0 ? '' : messages[msgIndex - 1].role === msg.role ? 'mt-1.5' : 'mt-5';

                if (msg.role === 'user') {
                  return (
                    <motion.div
                      key={msg.id}
                      initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={SPRING_POP}
                      style={{ transformOrigin: 'bottom right' }}
                      className={cn('flex justify-end', gap)}
                    >
                      <div className="adv-b adv-b-me adv-tail max-w-[80%] whitespace-pre-wrap break-words text-[15.5px] leading-[1.5] sm:max-w-[70%]">
                        {msg.text}
                      </div>
                    </motion.div>
                  );
                }

                const shown = familyFriendly(msg.text);
                const hasText = shown.trim().length > 0;
                const showThinking = isStreamingThis || !!msg.reasoning?.trim();

                return (
                  <motion.div
                    key={msg.id}
                    initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={transition.base}
                    className={cn('group/answer flex min-w-0 items-start gap-2.5', gap)}
                  >
                    <div className="mt-0.5 shrink-0">
                      <MarkTile className="size-7" rounded="rounded-full" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {showThinking && (
                        <ThinkingBlock
                          reasoning={msg.reasoning || ''}
                          streaming={isStreamingThis}
                          seconds={isStreamingThis ? thinkingSeconds : msg.seconds ?? 0}
                          keyword={thinkingWord}
                          status={isStreamingThis ? streamStatus : null}
                          hasAnswer={hasText}
                        />
                      )}

                      {hasText && (
                        <div className={cn('adv-b adv-b-ai w-fit max-w-full', showThinking && 'mt-2')}>
                          <div className={cn('adv-prose', isStreamingThis && 'adv-streaming')}>
                            <ReactMarkdown remarkPlugins={[remarkGfm]} components={advisorMarkdownComponents}>
                              {shown}
                            </ReactMarkdown>
                          </div>
                        </div>
                      )}

                      {msg.partial && (
                        <p className="mt-1.5 pl-1 text-[13px] text-[hsl(var(--adv-ink-3))]">You stopped this answer.</p>
                      )}

                      {/* Calls still waiting on the student, or still running,
                          keep their full card: that is where the choice is
                          made. Settled ones fold into one "Used N tools" line. */}
                      {(msg.toolCalls || []).some((t) => t.status !== 'pending' && t.status !== 'running') && (
                        <AdvisorToolLog
                          className="mt-1.5"
                          calls={(msg.toolCalls || []).filter((t) => t.status !== 'pending' && t.status !== 'running')}
                        />
                      )}

                      {(msg.toolCalls || []).some((t) => t.status === 'pending' || t.status === 'running') && (
                        <div className="mt-2 flex flex-col gap-2">
                          {(msg.toolCalls || []).filter((t) => t.status === 'pending' || t.status === 'running').map((t) => (
                            <ToolActionCard
                              key={t.id}
                              call={t}
                              onConfirm={(id) => confirmToolCall(msg.id, id)}
                              onDismiss={(id) => dismissToolCall(msg.id, id)}
                            />
                          ))}
                        </div>
                      )}

                      {/* The image does not exist yet, so the reveal stays shut
                          over a plain surface and the line above says what is
                          happening. The real picture replaces it on arrival. */}
                      {isStreamingThis && streamStatusKind === 'image' && !msg.artifact && (
                        <ImageGeneration
                          className="mt-3 w-full max-w-sm"
                          done={false}
                          labels={{
                            starting: 'Setting up.',
                            generating: 'Creating your image. This takes a moment.',
                            completed: 'Image ready.',
                          }}
                        >
                          <div className="aspect-[4/3] w-full bg-[hsl(var(--adv-bubble))]" />
                        </ImageGeneration>
                      )}

                      {msg.artifact &&
                        (msg.artifact.kind === 'image' ? (
                          <InlineGeneratedImage artifact={msg.artifact} />
                        ) : (
                          <ArtifactInlineCard
                            artifact={msg.artifact}
                            onOpen={() => {
                              setFocusArtifactId(msg.artifact!.id);
                              setArtifactsOpen(true);
                            }}
                          />
                        ))}

                      {msg.sources && msg.sources.length > 0 && <SourceList sources={msg.sources} />}

                      {/* Actions once the turn has settled: mid-stream text is
                          still moving and there is nothing to retry yet. The
                          latest answer keeps them visible; older ones show
                          them on hover. */}
                      {!isStreamingThis && hasText && (
                        <div
                          className={cn(
                            'mt-1 flex items-center gap-0.5 transition-opacity duration-150',
                            isLast
                              ? 'opacity-100'
                              : 'opacity-100 md:opacity-0 md:group-hover/answer:opacity-100 md:focus-within:opacity-100',
                          )}
                        >
                          <IconButton
                            label={copiedId === msg.id ? 'Copied' : 'Copy'}
                            onClick={() => copyMessageText(msg.id, shown)}
                          >
                            {copiedId === msg.id ? (
                              <Check size={15} strokeWidth={2} />
                            ) : (
                              <Copy size={15} strokeWidth={1.75} />
                            )}
                          </IconButton>
                          <IconButton
                            label="Try again"
                            onClick={() => retryMessage(msgIndex)}
                            disabled={isProcessing}
                          >
                            <RotateCcw size={15} strokeWidth={1.75} />
                          </IconButton>
                          {speechSupported && (
                            <IconButton
                              label={speakingId === msg.id ? 'Stop reading' : 'Read aloud'}
                              onClick={() => toggleSpeak(msg.id, shown)}
                              pressed={speakingId === msg.id}
                              className={cn(speakingId === msg.id && 'text-[hsl(var(--adv-accent))]')}
                            >
                              {speakingId === msg.id ? (
                                <Square size={11} className="fill-current" strokeWidth={0} />
                              ) : (
                                <Volume2 size={15} strokeWidth={1.75} />
                              )}
                            </IconButton>
                          )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* Docked composer, once there is a conversation above it. */}
        {!empty && (
          <div className="relative shrink-0 bg-[hsl(var(--adv-canvas))] px-4 pb-3 pt-1 sm:px-6">
            <AnimatePresence>
              {!atBottom && (
                <motion.button
                  type="button"
                  key="jump"
                  onClick={() => scrollToBottom(true)}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={transition.fast}
                  aria-label="Jump to latest"
                  className="aq-btn aq-gloss aq-white absolute -top-12 left-1/2 z-10 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-field))] text-[hsl(var(--adv-ink-2))] shadow-[0_4px_14px_-4px_hsl(var(--adv-shadow)/0.25)] hover:text-[hsl(var(--adv-ink))]"
                >
                  <ArrowDown size={16} strokeWidth={1.75} />
                </motion.button>
              )}
            </AnimatePresence>
            {/* Follow-ups sit just above the box, where the next message starts. */}
            {!isProcessing && quickReplies.length > 0 && (
              <div className="mx-auto mb-3 flex w-full max-w-[46rem] flex-wrap justify-center gap-2">
                {quickReplies.map((s, k) => (
                  <motion.button
                    key={s}
                    type="button"
                    onClick={() => sendMessage(s)}
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.85, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ ...SPRING_POP, delay: 0.08 * k }}
                    className="inline-flex min-h-8 items-center rounded-full border border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-field))] px-3.5 py-1.5 text-left text-[13px] text-[hsl(var(--adv-ink-2))] shadow-[0_1px_2px_hsl(var(--adv-shadow)/0.06)] transition-colors duration-100 hover:border-[hsl(var(--adv-line-strong))] hover:text-[hsl(var(--adv-ink))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
                  >
                    {s}
                  </motion.button>
                ))}
              </div>
            )}
            <div className="mx-auto w-full max-w-[46rem]">{composer}</div>
          </div>
        )}
      </div>

      <ArtifactsPanel
        open={artifactsOpen}
        onOpenChange={(v) => {
          setArtifactsOpen(v);
          if (!v) setFocusArtifactId(null);
        }}
        artifacts={artifacts}
        getDownloadUrl={getArtifactDownloadUrl}
        remove={removeArtifact}
        focusArtifactId={focusArtifactId}
      />
    </div>
  );
}
