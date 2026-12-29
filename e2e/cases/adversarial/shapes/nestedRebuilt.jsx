import Shell from "./Shell.jsx";

export const nestedRebuilt = (field) => <Shell {...field} renderItem={(item) => <li key={item}>{item}</li>} />;
