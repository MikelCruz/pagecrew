import { createRoot } from "react-dom/client";
import Functions from "./Functions.jsx";
import Rows from "./Rows.jsx";

const shape = new URLSearchParams(location.search).get("rows");

createRoot(document.getElementById("app")).render(shape ? <Rows shape={shape} /> : <Functions />);
