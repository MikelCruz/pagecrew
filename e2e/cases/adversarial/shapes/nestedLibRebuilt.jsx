import Shell from "./Shell.jsx";

export const nestedLibRebuilt = (field) => <Shell {...field} renderItem={(item) => <li key={item}>{item}</li>} />;
