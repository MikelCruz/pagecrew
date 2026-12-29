import Shell from "./Shell.jsx";

export const nestedKeyedSlot = (field) => <Shell {...field} key="shell" renderItem={(item) => <li key={item}>{item}</li>} />;
