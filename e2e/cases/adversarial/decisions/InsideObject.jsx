import Through from "./Through.jsx";

export default function InsideObject({ tabs }) {
  return <Through>{tabs[0].content}</Through>;
}
