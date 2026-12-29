import Through from "./Through.jsx";

export default function CallsRender({ render }) {
  return <Through>{render()}</Through>;
}
