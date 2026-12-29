import List from "./List.jsx";

// With the key after a spread, compilers emit createElement instead of the JSX runtime.
export default function Picker({ field }) {
  return <List {...field} key={field.name} renderItem={(item) => <li key={item}>{item}</li>} />;
}
