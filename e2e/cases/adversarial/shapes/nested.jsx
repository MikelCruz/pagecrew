import Shell from "./Shell.jsx";

export default function Nested({ field }) {
  return <Shell {...field} key="shell" renderItem={(item) => <li key={item}>{item}</li>} />;
}
