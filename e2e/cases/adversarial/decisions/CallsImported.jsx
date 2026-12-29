import Through from "./Through.jsx";

export default function CallsImported({ render }) {
  return <Through>{render("called")}</Through>;
}
