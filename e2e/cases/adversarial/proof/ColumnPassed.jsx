import { Calls } from "./parts.jsx";

export default function ColumnPassed({ children }) {
  return <Calls render={children.props.render} />;
}
