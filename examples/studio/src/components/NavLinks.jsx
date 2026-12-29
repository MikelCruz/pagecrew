import { links } from "../data/studio.js";

export default function NavLinks() {
  return (
    <nav className="nav" aria-label="Main">
      {links.map((link) => (
        <a key={link.href} href={link.href}>{link.label}</a>
      ))}
    </nav>
  );
}
