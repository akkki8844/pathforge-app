import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Copy, Download as DownloadIcon, Globe } from "lucide-react";
import { Seo } from "@/components/Seo";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MarkTile } from "@/components/landing/brand";
import { EASE, useCalm } from "@/components/landing/motion";
import { cn } from "@/lib/utils";
import {
  KIND_LABEL,
  OS_NAME,
  OS_ORDER,
  RELEASES,
  RELEASES_URL,
  assetUrl,
  detectOs,
  formatBytes,
  formatDate,
  latestFor,
  type DesktopRelease,
  type OsId,
} from "@/lib/desktopReleases";
import "@/components/landing/download.css";

/*
 * /download, on the landing page's design system (.lp): the dotted grey
 * desk, lower-case headings in the one sans face, aqua pill buttons, each
 * platform in its own mac window, and white rows for the version history.
 * The build that fits the visitor's device gets the blue button and a blue
 * window edge; the others stay white.
 */

const DETAILS: Record<OsId, { requirement: string; blurb: string }> = {
  windows: {
    requirement: "windows 10 or later, 64-bit",
    blurb: "installs like any windows app and keeps itself up to date.",
  },
  mac: {
    requirement: "macos 11 or later, apple silicon and intel",
    blurb: "one universal build that runs natively on m-series chips and on intel macs.",
  },
  linux: {
    requirement: "ubuntu, debian, fedora, arch and other x86-64 distros",
    blurb: "a single appimage that runs on any modern distribution, no package manager involved.",
  },
};

/* ----------------------------------------------------------------- marks -- */

function WindowsMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="#0078D4">
      <path d="M3 5.1 10.4 4v7.3H3zm0 13.8V12h7.4v7.9zM11.3 4.1 21 3v8.3H11.3zm0 15.8v-7.9H21V21z" />
    </svg>
  );
}

function AppleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="#1d1d1f">
      <path d="M16.4 12.7c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.9-3-.8c-1.5 0-2.9.9-3.7 2.2-1.6 2.7-.4 6.8 1.1 9 .8 1.1 1.6 2.3 2.8 2.2 1.1 0 1.6-.7 2.9-.7s1.7.7 2.9.7c1.2 0 2-1.1 2.7-2.2.9-1.2 1.2-2.4 1.2-2.5 0 0-2.4-.9-2.4-3.5zM14.2 5.4c.6-.8 1-1.9.9-3-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.8-.9 2.9 1 0 2-.5 2.7-1.3z" />
    </svg>
  );
}

/** Ubuntu's circle of friends: an orange disc, a white ring, three white heads cut out of it. */
function UbuntuMark({ className }: { className?: string }) {
  const heads = [
    [3.6, 12],
    [16.8, 4.4],
    [16.8, 19.6],
  ] as const;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#E95420" />
      <circle cx="12" cy="12" r="6.4" fill="none" stroke="#FFFFFF" strokeWidth="1.9" />
      {heads.map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="3" fill="#E95420" />
          <circle cx={x} cy={y} r="2.15" fill="#FFFFFF" />
        </g>
      ))}
    </svg>
  );
}

function OsMark({ os, className }: { os: OsId; className?: string }) {
  if (os === "windows") return <WindowsMark className={className} />;
  if (os === "mac") return <AppleMark className={className} />;
  return <UbuntuMark className={className} />;
}

/* ---------------------------------------------------------------- pieces -- */

function WindowBar({ title }: { title: string }) {
  return (
    <div className="dl-bar">
      <span className="dl-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="min-w-0 truncate">{title}</span>
    </div>
  );
}

function CopyButton({ text, label, dark = false }: { text: string; label: string; dark?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      window.setTimeout(() => setDone(false), 1600);
    } catch {
      /* Clipboard blocked: the full text is on screen to select instead. */
    }
  };
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={copy}
      aria-label={done ? `Copied ${label}` : `Copy ${label}`}
      className={cn(
        "h-8 w-8 flex-none rounded-full",
        dark ? "text-white/60 hover:bg-white/10 hover:text-white" : "text-black/45 hover:bg-black/5 hover:text-black",
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={done ? "done" : "copy"}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.14 }}
          className="inline-flex"
        >
          {done ? <Check className="!size-3.5" aria-hidden="true" /> : <Copy className="!size-3.5" aria-hidden="true" />}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

function SectionHead({ pill, id, title, sub }: { pill: string; id: string; title: string; sub?: ReactNode }) {
  return (
    <div className="text-center">
      <span className="dl-pill mb-5">{pill}</span>
      <h2 id={id} className="dl-h2">
        {title}
      </h2>
      {sub && <p className="mx-auto mt-3 max-w-[38rem] text-balance text-[1.05rem] text-[#1d1d1f] sm:text-[1.15rem]">{sub}</p>}
    </div>
  );
}

/** Rises into place once, as the landing's sections do. */
function Rise({ children, i = 0, className }: { children: ReactNode; i?: number; className?: string }) {
  const calm = useCalm();
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: calm ? 0 : 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.55, delay: i * 0.07, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/* ---------------------------------------------------------- platform card -- */

function PlatformWindow({ os, isYours, i }: { os: OsId; isYours: boolean; i: number }) {
  const hit = latestFor(os);
  if (!hit) return null;
  const { release, asset } = hit;
  const others = release.assets.filter((a) => a.os === os && a !== asset);
  const d = DETAILS[os];

  return (
    <Rise i={i} className="flex min-w-0">
      <article aria-labelledby={`dl-${os}`} className={cn("dl-win w-full", isYours && "dl-win-yours")}>
        <WindowBar title={asset.file} />
        <div className="dl-body flex flex-col p-6 text-left sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <OsMark os={os} className="h-10 w-10" />
            {isYours && (
              <span className="rounded-full bg-[#0b84ff]/10 px-2.5 py-1 text-[12px] font-medium text-[#0b6bd6]">
                your device
              </span>
            )}
          </div>
          <h3 id={`dl-${os}`} className="mt-6 text-[2rem] font-medium leading-none tracking-[-0.035em] text-black">
            {OS_NAME[os].toLowerCase()}
          </h3>
          <p className="mt-2.5 text-[14px] leading-snug text-black/55">{d.requirement}</p>
          <p className="mt-3 flex-1 text-[15px] leading-relaxed text-[#1d1d1f]">{d.blurb}</p>

          <a
            href={assetUrl(release.version, asset.file)}
            className={cn("lp-aqua dl-btn mt-7 w-full", !isYours && "lp-aqua-white")}
          >
            <DownloadIcon
              aria-hidden="true"
              className={cn("size-[18px]", isYours ? "text-white" : "text-[#0b84ff]")}
              strokeWidth={2.2}
            />
            <span>download for {OS_NAME[os].toLowerCase()}</span>
          </a>

          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 border-t border-black/10 pt-5 text-[13px]">
            <dt className="text-black/50">version</dt>
            <dd className="text-right font-mono tabular-nums text-black">{release.version}</dd>
            <dt className="text-black/50">released</dt>
            <dd className="text-right tabular-nums text-black">{formatDate(release.date)}</dd>
            <dt className="text-black/50">size</dt>
            <dd className="text-right font-mono tabular-nums text-black">{formatBytes(asset.bytes)}</dd>
          </dl>

          {others.length > 0 && (
            <ul className="mt-4 space-y-1 text-[13px]">
              {others.map((a) => (
                <li key={a.file}>
                  <a href={assetUrl(release.version, a.file)} className="dl-link inline-flex items-baseline gap-2">
                    {KIND_LABEL[a.kind].toLowerCase()}
                    <span className="font-mono text-[12px] tabular-nums text-black/45">{formatBytes(a.bytes)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </article>
    </Rise>
  );
}

/* ---------------------------------------------------------- install steps -- */

const STEPS: Record<OsId, ReactNode[]> = {
  windows: [
    <>
      download <code className="dl-code">Pathforge-Setup.exe</code> and run it.
    </>,
    <>
      if smartscreen says it protected your pc, choose <strong>More info</strong>, then <strong>Run anyway</strong>.
      pathforge is not code-signed yet.
    </>,
    <>pick a folder or keep the default. pathforge opens when it finishes and updates itself from then on.</>,
  ],
  mac: [
    <>
      open <code className="dl-code">Pathforge.dmg</code> and drag pathforge into applications.
    </>,
    <>
      the first time, control-click the app and choose <strong>Open</strong>; macos asks because the app is not
      notarized yet. or use system settings, privacy &amp; security, <strong>Open Anyway</strong>.
    </>,
    <>
      automatic updates on macos need a signed build, which we do not have yet. to update, download the newest
      version here.
    </>,
  ],
  linux: [
    <>
      download <code className="dl-code">Pathforge.AppImage</code>, then make it executable:{" "}
      <code className="dl-code">chmod +x Pathforge.AppImage</code>
    </>,
    <>
      run <code className="dl-code">./Pathforge.AppImage</code>. on ubuntu 22.04 install fuse first with{" "}
      <code className="dl-code">sudo apt install libfuse2</code>; on 24.04 the package is{" "}
      <code className="dl-code">libfuse2t64</code>.
    </>,
    <>
      no fuse? take the tar.gz, extract it and run the <code className="dl-code">pathforge</code> file inside. the
      tar.gz does not update itself; the appimage does.
    </>,
  ],
};

function Steps({ os, i }: { os: OsId; i: number }) {
  return (
    <Rise i={i} className="dl-row p-6">
      <div className="flex items-center gap-3">
        <OsMark os={os} className="h-6 w-6" />
        <h3 className="text-[1.2rem] font-medium tracking-[-0.02em] text-black">{OS_NAME[os].toLowerCase()}</h3>
      </div>
      <ol className="mt-5 space-y-3.5 text-[15px] leading-relaxed text-[#1d1d1f]">
        {STEPS[os].map((s, n) => (
          <li key={n} className="grid grid-cols-[1.6rem_1fr] gap-2">
            <span
              aria-hidden="true"
              className="mt-[0.2rem] flex h-[1.3rem] w-[1.3rem] items-center justify-center rounded-full bg-black text-[11px] font-medium tabular-nums text-white"
            >
              {n + 1}
            </span>
            <span>
              <span className="sr-only">Step {n + 1}: </span>
              {s}
            </span>
          </li>
        ))}
      </ol>
    </Rise>
  );
}

/* ---------------------------------------------------------- version list -- */

type Filter = OsId | "all";
const INITIAL_VISIBLE = 5;

function VersionRow({ release, filter, isLatest }: { release: DesktopRelease; filter: Filter; isLatest: boolean }) {
  const [open, setOpen] = useState(false);
  const assets = release.assets.filter((a) => filter === "all" || a.os === filter);
  return (
    <div className="dl-row grid gap-x-10 gap-y-5 p-6 md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,20rem)]">
      <div>
        <div className="flex items-center gap-2.5">
          <h3 className="font-mono text-[1.4rem] font-medium tabular-nums tracking-tight text-black">{release.version}</h3>
          {isLatest && (
            <span className="rounded-full bg-[#0b84ff] px-2 py-0.5 text-[11px] font-medium text-white">latest</span>
          )}
        </div>
        <p className="mt-1 text-[13px] tabular-nums text-black/50">{formatDate(release.date)}</p>
      </div>

      <ul className="space-y-2 text-[15px] leading-relaxed text-[#1d1d1f]">
        {release.notes.map((n) => (
          <li
            key={n}
            className="relative pl-4 before:absolute before:left-0 before:top-[0.7em] before:h-1 before:w-1 before:rounded-full before:bg-black/35"
          >
            {n}
          </li>
        ))}
      </ul>

      <div>
        <ul className="divide-y divide-black/[0.07] overflow-hidden rounded-[0.55rem] border border-black/10">
          {assets.map((a) => (
            <li key={a.file}>
              <a
                href={assetUrl(release.version, a.file)}
                className="group flex items-center gap-3 px-3.5 py-2.5 text-[13px] transition-colors hover:bg-black/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0b84ff]"
              >
                <OsMark os={a.os} className="h-3.5 w-3.5 flex-none" />
                <span className="min-w-0 flex-1 truncate text-black">
                  {OS_NAME[a.os].toLowerCase()}{" "}
                  <span className="text-black/50">{KIND_LABEL[a.kind].toLowerCase()}</span>
                </span>
                <span className="font-mono text-[12px] tabular-nums text-black/45">{formatBytes(a.bytes)}</span>
                <DownloadIcon className="h-4 w-4 flex-none text-black/35 group-hover:text-[#0b84ff]" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <Collapsible open={open} onOpenChange={setOpen} className="mt-2">
          <CollapsibleTrigger className="dl-focus inline-flex items-center gap-1 text-[12px] font-medium text-black/50 hover:text-black">
            sha-256 checksums
            <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2, ease: EASE }} className="inline-flex">
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </motion.span>
          </CollapsibleTrigger>
          <CollapsibleContent forceMount className="data-[state=closed]:hidden">
            <motion.ul
              initial={false}
              animate={open ? { opacity: 1, y: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease: EASE }}
              className="mt-2 space-y-2"
            >
              {assets.map((a) => (
                <li key={a.file} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] text-black/50">{a.file}</p>
                    <p className="break-all font-mono text-[11px] leading-snug text-black">{a.sha256}</p>
                  </div>
                  <CopyButton text={a.sha256} label={`SHA-256 of ${a.file}`} />
                </li>
              ))}
            </motion.ul>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ page -- */

const VERIFY: [string, string][] = [
  ["windows", "certutil -hashfile Pathforge-Setup.exe SHA256"],
  ["macos", "shasum -a 256 Pathforge.dmg"],
  ["linux", "sha256sum Pathforge.AppImage"],
];

export default function Download() {
  const calm = useCalm();
  const { user, loading } = useAuth();
  const signedIn = !loading && !!user;
  const workspaceHref = signedIn ? "/dashboard" : "/auth?role=student&view=signup";

  // "pending" on the server and on first paint, so hydration matches; the real
  // answer arrives in the effect and only changes which button is blue.
  const [device, setDevice] = useState<OsId | "other" | "pending">("pending");
  useEffect(() => setDevice(detectOs()), []);

  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);

  const visible = useMemo(
    () => RELEASES.filter((r) => filter === "all" || r.assets.some((a) => a.os === filter)),
    [filter],
  );
  const shown = showAll ? visible : visible.slice(0, INITIAL_VISIBLE);
  const newest = RELEASES[0];
  const mine = device !== "pending" && device !== "other" ? latestFor(device) : undefined;

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "all platforms" },
    ...OS_ORDER.map((os) => ({ id: os as Filter, label: OS_NAME[os].toLowerCase() })),
  ];

  const rise = (i: number) => ({
    initial: { opacity: 0, y: calm ? 0 : 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.45, delay: 0.05 + i * 0.06, ease: "easeOut" as const },
  });

  return (
    <div className="lp relative overflow-x-clip antialiased">
      <Seo
        title="Download Pathforge for Windows, Mac and Linux"
        description="Download the Pathforge desktop app for Windows, macOS or Linux, with every past version, release notes and SHA-256 checksums."
        path="/download"
      />

      <section
        aria-labelledby="dl-title"
        className="lp-desk px-5 pb-16 pt-[4.5rem] text-center sm:pt-[6.5rem]"
      >
        <motion.span className="dl-pill mb-6" {...rise(0)}>
          download
        </motion.span>
        <motion.h1 id="dl-title" className="dl-title mx-auto max-w-[14ch] text-balance" {...rise(0)}>
          pathforge for desktop
        </motion.h1>
        <motion.p className="dl-sub mx-auto mt-4 max-w-[36rem] text-balance" {...rise(1)}>
          the whole workspace in its own window on windows, mac and linux, with the same account you use in the
          browser.
        </motion.p>

        <motion.div
          className="mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row sm:items-start"
          {...rise(2)}
        >
          {mine ? (
            <div className="flex flex-col items-center gap-2">
              <a href={assetUrl(mine.release.version, mine.asset.file)} className="lp-aqua dl-btn !h-[3.1rem] !text-[1.08rem]">
                <DownloadIcon aria-hidden="true" className="size-5 text-white" strokeWidth={2.2} />
                <span>download for {OS_NAME[device as OsId].toLowerCase()}</span>
              </a>
              <span className="dl-note">
                {`version ${mine.release.version} \u00b7 ${formatBytes(mine.asset.bytes)} \u00b7 ${formatDate(mine.release.date).toLowerCase()}`}
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <a href="#dl-platforms" className="lp-aqua dl-btn !h-[3.1rem] !text-[1.08rem]">
                <DownloadIcon aria-hidden="true" className="size-5 text-white" strokeWidth={2.2} />
                <span>choose your platform</span>
              </a>
              <span className="dl-note">{`latest is ${newest.version}, released ${formatDate(newest.date).toLowerCase()}`}</span>
            </div>
          )}
          <div className="flex flex-col items-center gap-2">
            <Link to={workspaceHref} className="lp-aqua lp-aqua-white dl-btn !h-[3.1rem] !text-[1.08rem]">
              <MarkTile className="size-6 ring-1 ring-black/10" rounded="rounded-full" />
              <span>{signedIn ? "open your workspace" : "use it in the browser"}</span>
            </Link>
            <span className="dl-note">nothing to install</span>
          </div>
        </motion.div>
        {device === "other" && (
          <p className="dl-note mt-5">this device cannot install a desktop build; the browser version works the same.</p>
        )}

        <section
          id="dl-platforms"
          aria-label="Downloads by platform"
          className="mx-auto mt-16 grid max-w-[72rem] scroll-mt-24 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {OS_ORDER.map((os, i) => (
            <PlatformWindow key={os} os={os} isYours={device === os} i={i} />
          ))}
        </section>
      </section>

      <section aria-labelledby="install-h" className="mx-auto mt-[6rem] max-w-[72rem] px-5 sm:px-6">
        <SectionHead pill="install" id="install-h" title="three minutes, any platform" />
        <div className="mt-12 grid gap-3 md:grid-cols-3">
          {OS_ORDER.map((os, i) => (
            <Steps key={os} os={os} i={i} />
          ))}
        </div>
      </section>

      <section aria-labelledby="verify-h" className="mx-auto mt-[6rem] max-w-[72rem] px-5 sm:px-6">
        <SectionHead
          pill="verify"
          id="verify-h"
          title="check your download"
          sub="every file below shows its sha-256 checksum. compute the same value on your machine; if it differs, download the file again."
        />
        <Rise className="mx-auto mt-12 max-w-[46rem]">
          <div className="dl-win">
            <WindowBar title="terminal" />
            <div className="dl-term px-4 py-3 font-mono text-[13px]">
              {VERIFY.map(([os, cmd]) => (
                <div key={os} className="flex items-center gap-3 py-1.5">
                  <span className="w-16 flex-none font-sans text-[12px] text-white/45">{os}</span>
                  <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap">
                    <span className="text-[#28c840]" aria-hidden="true">
                      ${" "}
                    </span>
                    {cmd}
                  </code>
                  <CopyButton text={cmd} label={`the ${os} command`} dark />
                </div>
              ))}
            </div>
          </div>
        </Rise>
      </section>

      <section aria-labelledby="versions-h" className="mx-auto mt-[6rem] max-w-[72rem] px-5 sm:px-6">
        <SectionHead pill="version history" id="versions-h" title="every version of pathforge" />

        <div className="mt-10 flex justify-center">
          <ToggleGroup
            type="single"
            value={filter}
            onValueChange={(v) => {
              if (!v) return;
              setFilter(v as Filter);
              setShowAll(false);
            }}
            aria-label="Filter versions by platform"
            className="flex-nowrap gap-0.5 rounded-full bg-white p-1 sm:gap-1 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]"
          >
            {filters.map((f) => (
              <ToggleGroupItem
                key={f.id}
                value={f.id}
                className="relative h-9 whitespace-nowrap rounded-full px-3 text-[13px] font-medium sm:px-4 sm:text-[14px] text-black/55 hover:bg-transparent hover:text-black data-[state=on]:bg-transparent data-[state=on]:text-white"
              >
                {filter === f.id && (
                  <motion.span
                    layoutId="dl-filter-pick"
                    className="absolute inset-0 rounded-full bg-black"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative">{f.label}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <ol className="mx-auto mt-8 flex max-w-[64rem] flex-col gap-2">
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((r) => (
              <motion.li
                key={`${filter}-${r.version}`}
                layout={calm ? false : "position"}
                initial={{ opacity: 0, y: calm ? 0 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35, ease: EASE }}
              >
                <VersionRow release={r} filter={filter} isLatest={r.version === newest.version} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>

        {visible.length > INITIAL_VISIBLE && (
          <div className="mt-6 flex justify-center">
            <Button
              type="button"
              variant="link"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="lp-aqua lp-aqua-white dl-btn hover:no-underline"
            >
              <ChevronDown
                aria-hidden="true"
                className={cn("size-[18px] text-[#0b84ff] transition-transform duration-200", showAll && "rotate-180")}
                strokeWidth={2.2}
              />
              <span>{showAll ? "show fewer versions" : `show all ${visible.length} versions`}</span>
            </Button>
          </div>
        )}

        <p className="mx-auto mt-8 max-w-[46rem] text-center text-[14px] leading-relaxed text-black/50">
          versions 1.0.3, 1.0.6 and 1.0.8 are not listed: 1.0.3 was a draft that was never public, and 1.0.6 and 1.0.8
          were internal builds. their changes ship in the next version above. every build is also on{" "}
          <a href={RELEASES_URL} className="dl-link">
            github releases
          </a>
          .
        </p>
      </section>

      <section aria-labelledby="browser-h" className="lp-desk mt-[6rem] px-5 pb-24 pt-20 text-center">
        <Rise>
          <Globe aria-hidden="true" className="mx-auto size-9 text-[#0b84ff]" strokeWidth={1.8} />
          <h2 id="browser-h" className="dl-h2 mt-5">
            prefer not to install anything?
          </h2>
          <p className="mx-auto mt-3 max-w-[32rem] text-balance text-[1.05rem] text-[#1d1d1f] sm:text-[1.15rem]">
            pathforge runs in any modern browser, on any device, with the same account.
          </p>
          <Link to={workspaceHref} className="lp-aqua mt-8">
            <MarkTile className="size-7 ring-1 ring-white/40" rounded="rounded-full" />
            <span>{signedIn ? "open your workspace" : "open the workspace"}</span>
          </Link>
        </Rise>
      </section>
    </div>
  );
}
