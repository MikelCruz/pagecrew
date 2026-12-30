import * as parts from "./parts.jsx";

export default function CallsPlain({ render }) {
  return <parts.Pass>{render("own call")}</parts.Pass>;
}
