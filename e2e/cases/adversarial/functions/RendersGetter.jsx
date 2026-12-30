import * as parts from "./parts.jsx";

export default function RendersGetter({ api }) {
  return <parts.CallsApi api={api} />;
}
