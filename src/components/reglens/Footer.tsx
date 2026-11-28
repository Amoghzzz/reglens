import Link from 'next/link';
import s from './reglens.module.css';

/** Site footer: who built RegLens, where the code is, how it is tested, and the not-legal-advice line. */
export default function Footer() {
  return (
    <footer className={s.footer}>
      <div className={s.footerInner}>
        <p>
          <strong>RegLens</strong> is built by Amogh Chowdhary as an independent project. It is not affiliated with the
          Reserve Bank of India. Information only, not legal advice.
        </p>
        <nav className={s.footerLinks} aria-label="More about RegLens">
          <Link href="/quality">How accurate is it?</Link>
          <Link href="/audit">Audit log</Link>
          <a href="https://github.com/Amoghzzz/reglens" target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
