import { createRoot } from "react-dom/client";
import Banner from "./Banner.jsx";
import Page from "./Page.jsx";

createRoot(document.getElementById("first")).render(<Page />);
createRoot(document.getElementById("second")).render(<Banner text="Second root" />);
