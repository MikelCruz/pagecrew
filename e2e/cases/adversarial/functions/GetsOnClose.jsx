import * as parts from "./parts.jsx";

export default function GetsOnClose({ onClose }) {
  return <parts.Plain act={onClose} />;
}
