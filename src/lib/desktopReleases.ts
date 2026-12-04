/**
 * Every published desktop build of Pathforge, newest first.
 *
 * This is the page's source of truth for /download, and it is data rather than
 * a live GitHub call on purpose: the sizes and SHA-256 digests below are read
 * from the release assets themselves, so a checksum shown next to a link is
 * always the checksum of exactly that file. A live fetch would add a rate
 * limit and a loading state to a page that has to work for a crawler and for
 * someone whose network blocks api.github.com.
 *
 * To add a release: publish the tag, then add one entry at the top with its
 * notes and the assets the release page lists (size in bytes, and the sha256
 * that GitHub prints as the asset digest).
 *
 * Not listed, because they never had public installers: 1.0.3 was built as a
 * draft release that nobody could see, and 1.0.6 and 1.0.8 were internal
 * builds. Their changes ship in the next version listed here.
 */
export type OsId = "windows" | "mac" | "linux";
export type AssetKind = "installer" | "portable" | "dmg" | "zip" | "appimage" | "tar";

export interface ReleaseAsset {
  os: OsId;
  kind: AssetKind;
  file: string;
  bytes: number;
  sha256: string;
}

export interface DesktopRelease {
  version: string;
  /** ISO date the release was published (UTC). */
  date: string;
  notes: string[];
  assets: ReleaseAsset[];
}

const REPO_RELEASES = "https://github.com/akkki8844/pathforge-app/releases";

export const RELEASES_URL = REPO_RELEASES;

/** The exact file of one version. Versioned so the link and the checksum beside it never disagree. */
export const assetUrl = (version: string, file: string) => `${REPO_RELEASES}/download/v${version}/${file}`;

export const KIND_LABEL: Record<AssetKind, string> = {
  installer: "Installer (.exe)",
  portable: "Portable (.exe)",
  dmg: "Disk image (.dmg)",
  zip: "ZIP archive (.zip)",
  appimage: "AppImage",
  tar: "tar.gz archive",
};

export const OS_NAME: Record<OsId, string> = { windows: "Windows", mac: "macOS", linux: "Linux" };
export const OS_ORDER: OsId[] = ["windows", "mac", "linux"];

export const RELEASES: DesktopRelease[] = [
  {
    version: "1.0.13",
    date: "2026-12-04",
    notes: [
      "The app opens straight to your workspace; the website's landing page is no longer part of the desktop build.",
      "The welcome screen plays the Pathforge film, with a click for the full version with sound.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "Pathforge-Setup.exe", bytes: 119969509, sha256: "aaeafa5fb4e1f60af160eeb84c702204162249f0d97524644c57bcb89f23d3c2" },
      { os: "windows", kind: "portable", file: "Pathforge-Portable.exe", bytes: 119641937, sha256: "b76bf9eef467de7a4771767c25bafa98daa223da070a45d42bc4ee10535cc803" },
      { os: "mac", kind: "dmg", file: "Pathforge.dmg", bytes: 220743668, sha256: "e24b1798461602767514e1cde949ac9567e5a883d6c6610c91ff1b3998ca9c83" },
      { os: "mac", kind: "zip", file: "Pathforge.zip", bytes: 213802153, sha256: "49ef92b28737468c3a71bae0e143af6b1e6279349a1d83a2687ba584e0c3b34f" },
      { os: "linux", kind: "appimage", file: "Pathforge.AppImage", bytes: 148278277, sha256: "1a0fdccd596cd9bcfd73fd5dee35d862159b67869303153b81a8fc511b98eff7" },
      { os: "linux", kind: "tar", file: "Pathforge.tar.gz", bytes: 141853577, sha256: "39ed525631c8098579074a1754fe25e1dee602f3cfca1f2b8d61cdf2a5d7cb28" },
    ],
  },
  {
    version: "1.0.12",
    date: "2026-12-04",
    notes: [
      "The app now matches the website: the new Aqua look and liquid-glass navigation throughout.",
      "Chats rebuilt as a messenger, with Pathbot inside it.",
      "Outcomes is a profile page, with organisation logos filled in automatically.",
      "Your profile picture is set in Settings: a photo, an avatar or your initials.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "Pathforge-Setup.exe", bytes: 119972145, sha256: "28c691da7fd4ba310ee02a8b1e92aa9dc03159c5dad2f632dd095547ffaa5c9e" },
      { os: "windows", kind: "portable", file: "Pathforge-Portable.exe", bytes: 119644624, sha256: "610aaab3ec4e2b347221c8b6994a4bf2146051ee79d2117a23cb1002112fe99d" },
      { os: "mac", kind: "dmg", file: "Pathforge.dmg", bytes: 220747619, sha256: "1f13e743859a6b9642d7527d441bdcb1bfdd924e5e716f384ed98c1da61a9d45" },
      { os: "mac", kind: "zip", file: "Pathforge.zip", bytes: 213801861, sha256: "ad3aa44cec2b1d1f62ab1e3f010f6c763c115323e260c784cf0cf9cb090ca0c5" },
      { os: "linux", kind: "appimage", file: "Pathforge.AppImage", bytes: 148278629, sha256: "b4fb5f0118e032c9f386cecd6cb5bc4f6c81306d8bcbbb2ac4955b45a6046d8b" },
      { os: "linux", kind: "tar", file: "Pathforge.tar.gz", bytes: 141853264, sha256: "62b472370495ba470fee3b64bd1916e96b616acdd64c90cbe399ae504d8d97d0" },
    ],
  },
  {
    version: "1.0.11",
    date: "2026-09-29",
    notes: [
      "First Linux build: a standard x86-64 AppImage, plus a tar.gz for machines without FUSE.",
      "The AppImage updates itself in the background, as the Windows and macOS builds do.",
      "The app's Downloads link opens this page.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "Pathforge-Setup.exe", bytes: 101583066, sha256: "3725832f33580dc4bde9a7770dba0861b220b143a2e0ad9431f44fa58a1a34ef" },
      { os: "windows", kind: "portable", file: "Pathforge-Portable.exe", bytes: 101255543, sha256: "863fec9e05bfb1a48977d69f6f77dad7c4cf9308a8275556fdd02eae224fa974" },
      { os: "mac", kind: "dmg", file: "Pathforge.dmg", bytes: 202137475, sha256: "12c7592a6aa14ad5e5a346312b64691a69b2d1528ce297dbb00fb0ea89c1368c" },
      { os: "mac", kind: "zip", file: "Pathforge.zip", bytes: 195291757, sha256: "57570e9c506d96d3bfee5b01f0c1ccc72aeb7f4847f93d7397e796e93c1cb614" },
      { os: "linux", kind: "appimage", file: "Pathforge.AppImage", bytes: 129700739, sha256: "b836b69688016414c8757b669fcaef34f97544c49c92d4daed4fec2c23739a2b" },
      { os: "linux", kind: "tar", file: "Pathforge.tar.gz", bytes: 123360858, sha256: "1ef9dd7923af28aed9dcdbb2ec046897a811cca6b81607f036e4035775a436e7" },
    ],
  },
  {
    version: "1.0.10",
    date: "2026-09-29",
    notes: [
      "Zen is a building you can go all the way round: drag to orbit, press F to walk, take the stair up to a loft, a lounge and a terrace.",
      "A walnut library wall with several hundred books, and a rebuilt phone, prep books and trophy.",
      "Ambient motion: wind in the leaves, birds, fireflies and a drifting sun.",
      "A slim dot rail replaces the station index, and Zen renders at the screen's native pixel density, so it is no longer soft on scaled displays.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "Pathforge-Setup.exe", bytes: 101582562, sha256: "3561a074c820e221fb5ef48f70a1de3ef37eca82d12b3c30347872cec5badd41" },
      { os: "windows", kind: "portable", file: "Pathforge-Portable.exe", bytes: 101255053, sha256: "8f02e9f265b1e338b12dbaa7a695a29811560cf5c98c73731892f89957697e98" },
      { os: "mac", kind: "dmg", file: "Pathforge.dmg", bytes: 202110532, sha256: "ac94c81d1efa92e748d8d21b3239ee2c5cea2c6bb05689446d4d41a3f273dda0" },
      { os: "mac", kind: "zip", file: "Pathforge.zip", bytes: 195291906, sha256: "51454ad006cc605fc59bf808706d361f9dde9f120a95b4ecb9dd1c86d3620c32" },
    ],
  },
  {
    version: "1.0.9",
    date: "2026-09-29",
    notes: [
      "Zen mode is a 3D study that doubles as a simplified dashboard: Today, the college list, progress, documents, news and the weekly check-in are objects in the room.",
      "Test Prep is open for SAT, PSAT, ACT, PreACT and CLT.",
      "The Journey's dream college is rebuilt, with a campus fly-in and a camera dive into each stage.",
      "Page-shaped loading skeletons across the app, and an interactive 404.",
      "Every country, and the world's universities and high schools.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "Pathforge-Setup.exe", bytes: 98817631, sha256: "ab475438a978f34b0c64548981ba0556ea7e58a4d98779f8aa7c3f9f1c9f9712" },
      { os: "windows", kind: "portable", file: "Pathforge-Portable.exe", bytes: 98490116, sha256: "6b379394fdcf5caa9af5efd190c045f1da9c064c8bd1e603916e66c12ea0d7a0" },
      { os: "mac", kind: "dmg", file: "Pathforge.dmg", bytes: 199318773, sha256: "58ebab3711ee010c283bd8ed25c5060fd501b3a11a8812b5008186cded232cde" },
      { os: "mac", kind: "zip", file: "Pathforge.zip", bytes: 192500308, sha256: "5db56e768760822d95d4736cd9422f9a716beb728bc5a852b1221427b60faa01" },
    ],
  },
  {
    version: "1.0.7",
    date: "2026-09-22",
    notes: [
      "The interface caught up with the web app: 254 files that had drifted since the last release.",
      "A full document editor with a ribbon, ruler, find and replace, and resizable tables.",
      "In-app bug reporting, stamped so a report from the desktop app is told apart from one from the web.",
      "Reworked Outcomes, Professors and Advisor pages, smoother tabs and stacked notifications.",
      "A smaller download: the Windows installer is 90.6 MB, down from 154.8 MB.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "Pathforge-Setup.exe", bytes: 90641541, sha256: "24b3db7f2f249bf94afa272c9f38f3f9a2398fd05efa5429d9c20ef868533c1b" },
      { os: "windows", kind: "portable", file: "Pathforge-Portable.exe", bytes: 90314018, sha256: "30e4f796b482a7500671082679838713fa2d9c5c09d4b6bce6f92fa214e2aed4" },
      { os: "mac", kind: "dmg", file: "Pathforge.dmg", bytes: 190883510, sha256: "8fc958a9bfe65fa93759abc41baa273e96a4cbb3f339ece0012374f24239964a" },
      { os: "mac", kind: "zip", file: "Pathforge.zip", bytes: 184145330, sha256: "50fed16ba4295a0023a8b5009afcbf0f48bc0c14eceff2c77c509a61e1ecd796" },
    ],
  },
  {
    version: "1.0.5",
    date: "2026-08-24",
    notes: [
      "The app is called Pathforge everywhere, including the window title, the Start menu shortcut and the installer file names. Existing installs upgrade in place.",
      "Releases publish the moment they are built, so download links and auto-update see them straight away.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "Pathforge-Setup.exe", bytes: 154834816, sha256: "4a985f9a151a569d66144e1f2ff8567e1809c3b40e0892b026540ff78c834c90" },
      { os: "windows", kind: "portable", file: "Pathforge-Portable.exe", bytes: 154507292, sha256: "54a9a9ee63de86fe4431db3168418c55a653a5b7efb9b154ad538e2e7abdb02d" },
      { os: "mac", kind: "dmg", file: "Pathforge.dmg", bytes: 289089277, sha256: "c277d5dc71aa5d600c1a7135094069473b81cfa6510e138bb84febb81325a68d" },
      { os: "mac", kind: "zip", file: "Pathforge.zip", bytes: 278154267, sha256: "61130cf63279b542bc0c311367bb4903d5dfc59905134ab8458c7d678979cbd5" },
    ],
  },
  {
    version: "1.0.4",
    date: "2026-08-24",
    notes: [
      "First macOS build: a universal disk image for Apple Silicon and Intel, plus a ZIP that auto-update uses.",
      "Auto-update corrected on macOS, and skipped for the portable Windows build, which has nothing to replace.",
      "The custom cursor no longer disappears under update notifications.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "PathForge-Setup.exe", bytes: 154840787, sha256: "a58c8d66222832350475fe98aa56c6deda482449fd5f3d87e441172bf8fd0db3" },
      { os: "windows", kind: "portable", file: "PathForge-Portable.exe", bytes: 154513316, sha256: "a0e711af20da714fbaf9c8d9dd0408d74025d215323db73dbdf6ae24e17a0f20" },
      { os: "mac", kind: "dmg", file: "PathForge.dmg", bytes: 289092218, sha256: "ede03c93aae4a7e810361a2e931431c7f4a72d432d9bf76a10d3b53330b67a5c" },
      { os: "mac", kind: "zip", file: "PathForge.zip", bytes: 278155596, sha256: "3949294434c87babe04a90489a68a4a0188d12262826840cc1df3c0b8cd3f75a" },
    ],
  },
  {
    version: "1.0.2",
    date: "2026-08-23",
    notes: [
      "Interface synced with the website: Routine, Chats and Teams, a rewritten Advisor, more Journey levels and shorter tab titles.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "PathForge-Setup.exe", bytes: 154839003, sha256: "d79d68cca9895dc3c6df2bc8c97f7c1abdaa32635b6e5671aa291a2ae3785c0b" },
      { os: "windows", kind: "portable", file: "PathForge-Portable.exe", bytes: 154511522, sha256: "26f26ca28f9cb1d2465d677bc0d8d445fd265bd3c0efe4cbab56b981e79ff655" },
    ],
  },
  {
    version: "1.0.1",
    date: "2026-08-22",
    notes: [
      "A welcome screen and browser sign-in. Continue opens your own browser, so the Google session you already have works, and returns you to the app.",
      "Silent auto-update: checks at launch and hourly, downloads in the background and installs on restart.",
      "The Journey grows from 10 to 15 levels.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "PathForge-Setup.exe", bytes: 145983779, sha256: "f620fe8d8c5fff7e74ffe5b6ec6fdd7d0f6601163ec16a6a76c6b703a9145c4c" },
      { os: "windows", kind: "portable", file: "PathForge-Portable.exe", bytes: 145656308, sha256: "ea5c52060ed24877b5defb6f1ee2b2c6cd532191ec8fae84b3bf38891737fa20" },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-08-20",
    notes: [
      "The first Windows installer: a setup program and a portable .exe.",
      "The full Pathforge workspace in a native window.",
    ],
    assets: [
      { os: "windows", kind: "installer", file: "PathForge-Setup.exe", bytes: 142137100, sha256: "ccea72c315c7f18ecfecbbc2e6dc56af90af86c66b6dcc31defe8bab8e93dc07" },
      { os: "windows", kind: "portable", file: "PathForge-Portable.exe", bytes: 141809635, sha256: "dfa630b39e9e205a5d2d4c8229cdfdbf2cb235e019e7d603f4f81d30a759ce41" },
    ],
  },
];

/** The asset a person should get for an OS: the first one listed, which is always the installer-style build. */
export function primaryAsset(release: DesktopRelease, os: OsId): ReleaseAsset | undefined {
  return release.assets.find((a) => a.os === os);
}

/** The newest release that ships a build for this OS. */
export function latestFor(os: OsId): { release: DesktopRelease; asset: ReleaseAsset } | undefined {
  for (const release of RELEASES) {
    const asset = primaryAsset(release, os);
    if (asset) return { release, asset };
  }
  return undefined;
}

/** 98817631 -> "98.8 MB". Decimal megabytes, as the download pages people compare it with use. */
export function formatBytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

/** "2026-09-29" -> "Sep 29, 2026". Fixed to UTC so the server and the browser print the same day. */
export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Which desktop OS this device is, or "other" for one that cannot install any
 * of the builds (phones, tablets, Chromebooks) or for a server render.
 *
 * iPadOS reports itself as a Mac; a touch screen is what gives it away, since
 * no Mac has one.
 */
export function detectOs(): OsId | "other" {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Android|CrOS/i.test(ua)) return "other";
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return "other";
  if (/Windows/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "mac";
  if (/Linux|X11/i.test(ua)) return "linux";
  return "other";
}
