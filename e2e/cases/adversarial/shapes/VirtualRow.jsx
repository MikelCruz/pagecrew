export default function VirtualRow({ index, onSelect }) {
  return (
    <button type="button" onClick={onSelect}>
      {index}
    </button>
  );
}
