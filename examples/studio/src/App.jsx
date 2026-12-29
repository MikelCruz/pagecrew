import { lazy, Suspense, useState } from "react";
import Footer from "./components/Footer.jsx";
import Header from "./components/Header.jsx";
import Modal from "./components/Modal.jsx";
import { CartProvider } from "./context/CartContext.jsx";
import Classes from "./sections/Classes.jsx";
import Hero from "./sections/Hero.jsx";
import Process from "./sections/Process.jsx";
import Shop from "./sections/Shop.jsx";
import Testimonials from "./sections/Testimonials.jsx";

const Visit = lazy(() => import("./sections/Visit.jsx"));

export default function App() {
  const [selected, setSelected] = useState(null);

  return (
    <CartProvider>
      <Header />
      <main>
        <Hero />
        <Shop onSelect={setSelected} />
        <Process />
        <Classes />
        <Testimonials />
        <Suspense fallback={<p className="section">Loading…</p>}>
          <Visit />
        </Suspense>
      </main>
      <Footer />
      {selected && (
        <Modal title={selected.name} onClose={() => setSelected(null)}>
          <p>{selected.description}</p>
        </Modal>
      )}
    </CartProvider>
  );
}
