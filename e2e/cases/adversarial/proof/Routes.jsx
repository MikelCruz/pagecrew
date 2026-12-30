import { Router } from "../lib/proof.js";
import { page } from "./painter.jsx";

const router = { element: page };

export default function Routes({ close }) {
  return <Router router={router} close={close} />;
}
