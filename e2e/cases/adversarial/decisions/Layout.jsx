import Nav from "./Nav.jsx";

export function Layout({ children }) {
  return <Nav>{children}</Nav>;
}

export function Footer() {
  return <footer>Footer</footer>;
}
