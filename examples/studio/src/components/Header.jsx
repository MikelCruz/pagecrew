import CartBadge from "./CartBadge.jsx";
import Logo from "./Logo.jsx";
import NavLinks from "./NavLinks.jsx";

export default function Header() {
  return (
    <header className="header">
      <Logo />
      <NavLinks />
      <CartBadge />
    </header>
  );
}
