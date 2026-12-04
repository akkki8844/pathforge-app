import { Link } from "react-router-dom";
import HalftoneWordmarkFooter from "@/components/ui/halftone-wordmark-footer";

type FootLink = { href: string; label: string; external?: boolean };

const COLUMNS: { title: string; links: FootLink[] }[] = [
  {
    title: "product",
    links: [
      { href: "#departments", label: "features" },
      { href: "/pricing", label: "pricing" },
      { href: "/download", label: "download" },
      { href: "/faq", label: "faq" },
    ],
  },
  {
    title: "resources",
    links: [
      { href: "/privacy", label: "privacy" },
      { href: "/terms", label: "terms" },
      { href: "/about", label: "about" },
      { href: "/teacher/auth", label: "counsellors" },
    ],
  },
  {
    title: "connect",
    links: [
      { href: "https://instagram.com/pathforge.co.in", label: "instagram", external: true },
      { href: "https://linkedin.com/company/pathforge-tech", label: "linkedin", external: true },
      { href: "mailto:pathforge.co@gmail.com", label: "email us" },
      { href: "/contact", label: "contact" },
    ],
  },
];

const NOTO_URL = "https://googlefonts.github.io/noto-emoji-animation/";

/** En spaces either side give the dotted word a margin inside the blue panel. */
const WORDMARK = "\u2002pathforge\u2002";

// Styles live here, scoped under .lf, so the footer needs nothing from index.css.
const LF_CSS = `
.lf { position: relative; padding-top: clamp(64px, 9vw, 120px); }
.lf-cols {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 31px;
  width: min(1090px, calc(100% - 40px)); margin: 0 auto;
}
.lf-col h3 { margin: 0; font-size: 14px; font-weight: 500; line-height: 1.5; letter-spacing: -0.02em; color: #000; }
.lf-col ul { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.lf-col a {
  display: inline-block; font-size: 14px; line-height: 1.5; letter-spacing: -0.02em;
  color: rgba(0, 0, 0, 0.55); text-decoration: none; transition: color .15s, transform .12s;
}
.lf-col a:hover { color: #000; }
.lf-col a:active { transform: scale(0.97); }
.lf-col a:focus-visible { outline: 2px solid #0b84ff; outline-offset: 2px; border-radius: 4px; }
.lf-disc { margin: 12px 0 0; max-width: 240px; font-size: 14px; line-height: 1.5; letter-spacing: -0.02em; color: rgba(0, 0, 0, 0.55); }
.lf-mark {
  width: min(1140px, calc(100% - 40px)); margin: clamp(28px, 4vw, 44px) auto 0;
  border-radius: 16px; overflow: hidden;
}
.lf-mark .hwf-top, .lf-mark .hwf-rule { display: none; }
.lf-meta {
  margin: 0; padding: 18px 20px 22px; text-align: center;
  font-size: 12px; line-height: 1.6; letter-spacing: -0.01em; color: rgba(0, 0, 0, 0.45);
}
.lf-meta a { color: inherit; text-decoration: underline; text-underline-offset: 2px; text-decoration-color: rgba(0, 0, 0, 0.2); }
.lf-meta a:hover { color: #000; }
@media (max-width: 767px) {
  .lf-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 32px; width: calc(100% - 32px); }
  .lf-mark { width: calc(100% - 32px); border-radius: 12px; }
}
`;

function FootAnchor({ link }: { link: FootLink }) {
  if (link.href.startsWith("/")) return <Link to={link.href}>{link.label}</Link>;
  if (link.external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer">
        {link.label}
      </a>
    );
  }
  return <a href={link.href}>{link.label}</a>;
}

/**
 * The landing page's footer, laid out like heyclicky's: four quiet columns on
 * the grey desk, then the wordmark printed in halftone dots on deep blue, then
 * the copyright and the emoji credit.
 */
export function LandingFooter() {
  const year = new Date().getFullYear();
  return (
    <div className="lf">
      <style>{LF_CSS}</style>
      <nav className="lf-cols" aria-label="Footer">
        {COLUMNS.map((col) => (
          <div className="lf-col" key={col.title}>
            <h3>{col.title}</h3>
            <ul>
              {col.links.map((l) => (
                <li key={l.label}>
                  <FootAnchor link={l} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="lf-col">
          <h3>disclaimer</h3>
          <p className="lf-disc">*pathforge never writes your essays for you. your essays stay yours.*</p>
        </div>
      </nav>

      <div className="lf-mark">
        <HalftoneWordmarkFooter
          wordmark={WORDMARK}
          label="Pathforge"
          columns={[]}
          backToTop={false}
          palette={{ background: "#0b3fcf", ink: "#e8efff", warm: "#8fd8ff" }}
          height="clamp(80px, 17vw, 250px)"
          crop={-0.42}
          dotGap={6}
        />
      </div>

      <p className="lf-meta">
        {"\u00a9"} Pathforge {year}
        <br />
        animated emoji:{" "}
        <a href={NOTO_URL} target="_blank" rel="noopener noreferrer">
          Noto Emoji Animation by Google
        </a>
        , CC BY 4.0
        <br />
        clips: Steamboat Bill, Jr. (1928), A Dog&apos;s Life (1918), Eadweard Muybridge (1878-1887), public domain;{" "}
        <a href="https://commons.wikimedia.org/wiki/File:Cat_funny_gif.gif" target="_blank" rel="noopener noreferrer">
          cat by Amrutha Unni
        </a>
        {" "}and{" "}
        <a href="https://commons.wikimedia.org/wiki/File:Dog_wiggling_tail.gif" target="_blank" rel="noopener noreferrer">
          puppy by Nicoletse1992
        </a>
        , CC BY-SA 4.0
        <br />
        Common App is a trademark of The Common Application, Inc. Bluebook is a trademark of College Board. Pathforge is not
        affiliated with or endorsed by either.
      </p>
    </div>
  );
}
