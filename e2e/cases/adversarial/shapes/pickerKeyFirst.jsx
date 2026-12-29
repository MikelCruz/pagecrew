import List from "./List.jsx";

export default function PickerKeyFirst({ field }) {
  return <List key={field.name} {...field} renderItem={(item) => <li key={item}>{item}</li>} />;
}
