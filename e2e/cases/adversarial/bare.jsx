import { createRoot } from "react-dom/client";
import { bare } from "./bareConstant.jsx";

const Bare = () => bare;

createRoot(document.getElementById("bare")).render(<Bare />);
