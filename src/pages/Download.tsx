import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, Download as DownloadIcon } from "lucide-react";
import { Seo } from "@/components/Seo";
import { useAuth } from "@/contexts/AuthContext";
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

/*
 * /download - one page for every build of the desktop app.
 *
 * Each platform is one solid block in its own colour: Windows blue, Apple
 * graphite, Ubuntu orange. No gradients, and every text and background pair
 * was checked for WCAG AA (white on #0078D4 is 4.5:1, #A1A1A6 on #1D1D1F is
 * 6.5:1, #2C001E on #E95420 is 5.1:1). Corners are 16px on blocks and 10px on
 * buttons, everywhere on the page.
 */

interface Theme {
  bg: string;
  fg: string;
  muted: string;
  btnBg: string;
  btnFg: string;
  /** The colour this OS carries into the install steps. */
  accent: string;
  requirement: string;
  blurb: string;
}

const THEME: Record<OsId, Theme> = {
  windows: {
    bg: "#0078D4",
    fg: "#FFFFFF",
    muted: "#FFFFFF",
    btnBg: "#FFFFFF",
    btnFg: "#005A9E",
    accent: "#0078D4",
    requirement: "Windows 10 or later, 64-bit",
    blurb: "Installs like any Windows app and keeps itself up to date.",
  },
  mac: {
    bg: "#1D1D1F",
    fg: "#FFFFFF",
    muted: "#A1A1A6",
    btnBg: "#FFFFFF",
    btnFg: "#1D1D1F",
    accent: "#1D1D1F",
    requirement: "macOS 11 or later, Apple silicon and Intel",
    blurb: "One universal build. It runs natively on M-series chips and on Intel Macs.",
  },
  linux: {
    bg: "#E95420",
    fg: "#2C001E",
    muted: "#2C001E",
    btnBg: "#2C001E",
    btnFg: "#FFFFFF",
    accent: "#E95420",
    requirement: "Ubuntu, Debian, Fedora, Arch and other x86-64 distros",
    blurb: "A single AppImage that runs on any modern distribution, with no package manager involved.",
  },
};

/* ----------------------------------------------------------------- marks -- */

function WindowsMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M3 5.1 10.4 4v7.3H3zm0 13.8V12h7.4v7.9zM11.3 4.1 21 3v8.3H11.3zm0 15.8v-7.9H21V21z" />
    </svg>
  );
}

function AppleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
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

/* ------------------------------------------------------------- copy hash -- */

function CopyHash({ hash, label }: { hash: string; label: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(hash);
      setDone(true);
      window.setTimeout(() => setDone(false), 1600);
    } catch {
      /* Clipboard blocked: the full hash is on screen to select instead. */
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy SHA-256 of ${label}`}
      className="aq-btn aq-gloss aq-white inline-flex h-7 w-7 flex-none items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
    </button>
  );
}

/* ---------------------------------------------------------- platform card -- */

function PlatformCard({ os, isYours }: { os: OsId; isYours: boolean }) {
  const t = THEME[os];
  const hit = latestFor(os);
  if (!hit) return null;
  const { release, asset } = hit;
  const others = release.assets.filter((a) => a.os === os && a !== asset);

  return (
    <article
      aria-labelledby={`dl-${os}`}
      style={{ backgroundColor: t.bg, color: t.fg }}
      className="relative flex flex-col rounded-2xl p-7 sm:p-8 motion-safe:transition-transform motion-safe:duration-300 motion-safe:hover:-translate-y-1"
    >
      <div className="flex items-start justify-between gap-3">
        {os === "linux" ? (
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white">
            <UbuntuMark className="h-9 w-9" />
          </span>
        ) : (
          <OsMark os={os} className="h-11 w-11" />
        )}
        {isYours && (
          <span
            className="rounded-md px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-[0.12em]"
            style={{ backgroundColor: t.btnBg, color: t.btnFg }}
          >
            Your device
          </span>
        )}
      </div>

      <h2 id={`dl-${os}`} className="mt-8 font-display text-4xl font-semibold tracking-tight">
        {OS_NAME[os]}
      </h2>
      <p className="mt-2 text-[15px] leading-snug" style={{ color: t.muted }}>
        {t.requirement}
      </p>
      <p className="mt-4 flex-1 text-[15px] leading-relaxed" style={{ color: t.muted }}>
        {t.blurb}
      </p>

      <a
        href={assetUrl(release.version, asset.file)}
        className="mt-8 flex items-center justify-center gap-3 rounded-[10px] px-5 py-4 font-display text-[15px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:transition-transform motion-safe:active:scale-[0.98]"
        style={{ backgroundColor: t.btnBg, color: t.btnFg }}
      >
        <span className="inline-flex items-center gap-2.5">
          <DownloadIcon className="h-[18px] w-[18px]" aria-hidden="true" />
          Download for {OS_NAME[os]}
        </span>
      </a>

      <dl
        className="mt-6 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 border-t pt-5 text-sm"
        style={{ borderColor: `${t.fg}33` }}
      >
        <dt style={{ color: t.muted }}>Version</dt>
        <dd className="text-right font-mono tabular-nums">{release.version}</dd>
        <dt style={{ color: t.muted }}>Released</dt>
        <dd className="text-right tabular-nums">{formatDate(release.date)}</dd>
        <dt style={{ color: t.muted }}>Size</dt>
        <dd className="text-right font-mono tabular-nums">{formatBytes(asset.bytes)}</dd>
        <dt style={{ color: t.muted }}>File</dt>
        <dd className="text-right font-mono text-[13px]">{asset.file}</dd>
      </dl>

      {others.length > 0 && (
        <ul className="mt-4 space-y-1.5 text-sm">
          {others.map((a) => (
            <li key={a.file}>
              <a
                href={assetUrl(release.version, a.file)}
                className="inline-flex items-center gap-2 underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
              >
                {KIND_LABEL[a.kind]}
                <span className="font-mono text-xs tabular-nums" style={{ color: t.muted }}>
                  {formatBytes(a.bytes)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/* ---------------------------------------------------------- install steps -- */

const CODE = "rounded-md bg-muted px-1.5 py-0.5 font-mono text-[13px] text-foreground";

function Steps({ os }: { os: OsId }) {
  const accent = THEME[os].accent;
  const steps: Record<OsId, React.ReactNode[]> = {
    windows: [
      <>
        Download <code className={CODE}>Pathforge-Setup.exe</code> and run it.
      </>,
      <>
        If SmartScreen says it protected your PC, choose <strong>More info</strong>, then{" "}
        <strong>Run anyway</strong>. Pathforge is not code-signed yet.
      </>,
      <>Pick a folder or keep the default. Pathforge opens when it finishes and updates itself from then on.</>,
    ],
    mac: [
      <>
        Open <code className={CODE}>Pathforge.dmg</code> and drag Pathforge into Applications.
      </>,
      <>
        The first time, Control-click the app and choose <strong>Open</strong>. macOS asks because the app is not
        notarized yet. Or use System Settings, Privacy &amp; Security, <strong>Open Anyway</strong>.
      </>,
      <>
        Automatic updates on macOS need a signed build, which we do not have yet. To update, download the newest
        version here.
      </>,
    ],
    linux: [
      <>
        Download <code className={CODE}>Pathforge.AppImage</code>, then make it executable:{" "}
        <code className={CODE}>chmod +x Pathforge.AppImage</code>
      </>,
      <>
        Run <code className={CODE}>./Pathforge.AppImage</code>. On Ubuntu 22.04 install FUSE first with{" "}
        <code className={CODE}>sudo apt install libfuse2</code>; on 24.04 the package is{" "}
        <code className={CODE}>libfuse2t64</code>.
      </>,
      <>
        No FUSE? Take the tar.gz, extract it and run the <code className={CODE}>pathforge</code> file inside. The
        tar.gz does not update itself; the AppImage does.
      </>,
    ],
  };
  return (
    <div>
      <div className="flex items-center gap-3 border-t-2 pt-4" style={{ borderColor: accent }}>
        <OsMark os={os} className="h-5 w-5 text-foreground" />
        <h3 className="font-display text-lg font-semibold tracking-tight text-foreground">{OS_NAME[os]}</h3>
      </div>
      <ol className="mt-4 space-y-3.5 text-[15px] leading-relaxed text-muted-foreground">
        {steps[os].map((s, i) => (
          <li key={i} className="grid grid-cols-[1.5rem_1fr] gap-2">
            <span className="font-mono text-xs font-medium leading-[1.7] tabular-nums text-foreground">{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------- version list -- */

type Filter = OsId | "all";
const INITIAL_VISIBLE = 5;

function VersionRow({ release, filter, isLatest }: { release: DesktopRelease; filter: Filter; isLatest: boolean }) {
  const assets = release.assets.filter((a) => filter === "all" || a.os === filter);
  return (
    <li className="grid gap-x-10 gap-y-5 border-t border-border py-8 md:grid-cols-[10rem_minmax(0,1fr)_minmax(0,21rem)]">
      <div>
        <div className="flex items-center gap-2.5">
          <h3 className="font-mono text-2xl font-medium tabular-nums tracking-tight text-foreground">
            {release.version}
          </h3>
          {isLatest && (
            <span className="rounded-md bg-foreground px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-[0.12em] text-background">
              Latest
            </span>
          )}
        </div>
        <p className="mt-1.5 text-sm tabular-nums text-muted-foreground">{formatDate(release.date)}</p>
      </div>

      <ul className="space-y-2 text-[15px] leading-relaxed text-muted-foreground">
        {release.notes.map((n) => (
          <li
            key={n}
            className="relative pl-4 before:absolute before:left-0 before:top-[0.7em] before:h-1 before:w-1 before:rounded-full before:bg-foreground/40"
          >
            {n}
          </li>
        ))}
      </ul>

      <div>
        <ul className="divide-y divide-border rounded-[10px] border border-border">
          {assets.map((a) => (
            <li key={a.file}>
              <a
                href={assetUrl(release.version, a.file)}
                className="group flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 flex-none rounded-full"
                  style={{ backgroundColor: THEME[a.os].bg }}
                />
                <span className="min-w-0 flex-1 truncate text-foreground">
                  {OS_NAME[a.os]} <span className="text-muted-foreground">{KIND_LABEL[a.kind]}</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{formatBytes(a.bytes)}</span>
                <DownloadIcon
                  className="h-4 w-4 flex-none text-muted-foreground group-hover:text-foreground"
                  aria-hidden="true"
                />
              </a>
            </li>
          ))}
        </ul>
        <details className="mt-2.5">
          <summary className="cursor-pointer list-none text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline [&::-webkit-details-marker]:hidden">
            SHA-256 checksums
          </summary>
          <ul className="mt-2 space-y-2">
            {assets.map((a) => (
              <li key={a.file} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{a.file}</p>
                  <p className="break-all font-mono text-[11px] leading-snug text-foreground">{a.sha256}</p>
                </div>
                <CopyHash hash={a.sha256} label={a.file} />
              </li>
            ))}
          </ul>
        </details>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ page -- */

const VERIFY: [string, string][] = [
  ["Windows", "certutil -hashfile Pathforge-Setup.exe SHA256"],
  ["macOS", "shasum -a 256 Pathforge.dmg"],
  ["Linux", "sha256sum Pathforge.AppImage"],
];

export default function Download() {
  const { user, loading } = useAuth();
  const signedIn = !loading && !!user;
  const workspaceHref = signedIn ? "/dashboard" : "/auth?role=student&view=signup";

  // "pending" on the server and on first paint, so hydration matches; the real
  // answer arrives in the effect and only adds a badge or a note.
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

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All platforms" },
    ...OS_ORDER.map((os) => ({ id: os as Filter, label: OS_NAME[os] })),
  ];

  return (
    <div className="pb-24 pt-10 sm:pt-16">
      <Seo
        title="Download Pathforge for Windows, Mac and Linux"
        description="Download the Pathforge desktop app for Windows, macOS or Linux, with every past version, release notes and SHA-256 checksums."
        path="/download"
      />

      <div className="section-container max-w-6xl">
        <header className="max-w-3xl">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-accent">Download</p>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-foreground sm:text-6xl sm:leading-[1.02]">
            Pathforge for desktop
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            The whole workspace in its own window on Windows, Mac and Linux, and the only place
            connectors live: GitHub, Google Calendar, your Google account and Gmail for the
            Advisor connect here, not in the browser. Version{" "}
            <span className="font-mono tabular-nums text-foreground">{newest.version}</span> is the latest, released{" "}
            {formatDate(newest.date)}.
          </p>
          {device === "other" && (
            <p className="mt-4 text-sm text-muted-foreground">
              This device cannot install a desktop build.{" "}
              <Link to={workspaceHref} className="font-medium text-foreground underline underline-offset-4">
                Open the workspace in your browser
              </Link>{" "}
              instead.
            </p>
          )}
        </header>

        <section aria-label="Downloads by platform" className="mt-12 grid gap-5 md:grid-cols-2">
          {OS_ORDER.map((os) => (
            // Windows and Mac sit side by side; Linux drops below, centred, at the same width.
            <div key={os} className={`flex min-w-0 [&>article]:flex-1 ${os === "linux" ? "md:col-span-2 md:mx-auto md:w-[calc(50%-0.625rem)]" : ""}`}>
              <PlatformCard os={os} isYours={device === os} />
            </div>
          ))}
        </section>

        <section aria-labelledby="install-h" className="mt-24">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-accent">Install</p>
          <h2
            id="install-h"
            className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
          >
            Three minutes, any platform
          </h2>
          <div className="mt-10 grid gap-10 md:grid-cols-3">
            {OS_ORDER.map((os) => (
              <Steps key={os} os={os} />
            ))}
          </div>
        </section>

        <section aria-labelledby="verify-h" className="mt-24 grid gap-8 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div>
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-accent">Verify</p>
            <h2 id="verify-h" className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground">
              Check your download
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              Every file in the version list shows its SHA-256 checksum. Compute the same value on your machine; if
              it differs, download the file again.
            </p>
          </div>
          <div className="space-y-3 font-mono text-[13px]">
            {VERIFY.map(([os, cmd]) => (
              <div
                key={os}
                className="flex flex-col gap-1 rounded-[10px] border border-border px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
              >
                <span className="w-20 flex-none font-sans text-xs font-medium text-muted-foreground">{os}</span>
                <code className="overflow-x-auto whitespace-nowrap text-foreground">{cmd}</code>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="versions-h" className="mt-24">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-accent">Version history</p>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
            <h2
              id="versions-h"
              className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
            >
              Every version of Pathforge
            </h2>
            <div role="group" aria-label="Filter versions by platform" className="flex flex-wrap gap-1.5">
              {filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => {
                    setFilter(f.id);
                    setShowAll(false);
                  }}
                  className={
                    "rounded-[10px] border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
                    (filter === f.id
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground")
                  }
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <ol className="mt-8 border-b border-border">
            {shown.map((r) => (
              <VersionRow key={r.version} release={r} filter={filter} isLatest={r.version === newest.version} />
            ))}
          </ol>

          {visible.length > INITIAL_VISIBLE && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="aq-btn aq-gloss aq-white mt-6 px-4 py-2.5 text-sm font-medium"
            >
              {showAll ? "Show fewer versions" : `Show all ${visible.length} versions`}
            </button>
          )}

          <p className="mt-8 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            Versions 1.0.3, 1.0.6 and 1.0.8 are not listed: 1.0.3 was built as a draft that was never public, and
            1.0.6 and 1.0.8 were internal builds. Their changes ship in the next version above. Every build is also
            on{" "}
            <a href={RELEASES_URL} className="font-medium text-foreground underline underline-offset-4">
              GitHub Releases
            </a>
            .
          </p>
        </section>

        <section className="mt-20 flex flex-col gap-5 rounded-2xl border border-border p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground">
              Prefer not to install anything?
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
              Pathforge runs in any modern browser, on any device, with the same account.
            </p>
          </div>
          <Link
            to={workspaceHref}
            className="inline-flex flex-none items-center justify-center rounded-[10px] bg-foreground px-6 py-3.5 font-display text-[15px] font-semibold text-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-safe:transition-transform motion-safe:active:scale-[0.98]"
          >
            {signedIn ? "Open your workspace" : "Open the workspace"}
          </Link>
        </section>
      </div>
    </div>
  );
}
