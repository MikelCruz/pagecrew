import Shell from "./Shell.jsx";

export const nestedSlot = (field) => <Shell {...field} renderItem={(item) => <li key={item}>{item}</li>} />;
