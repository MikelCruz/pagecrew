import { StrictMode } from "react";

export default function ColumnStrict({ children }) {
  return <StrictMode>{children.props.render("strict")}</StrictMode>;
}
