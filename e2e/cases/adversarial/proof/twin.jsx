const sharedRow = (text) => (
  <p title="twin">{text}</p>
);

// The same code as in parts.jsx, where the name is an import.
export const CallsShared = () => sharedRow("row");
