import * as parts from "./parts.jsx";

export default function RowsGiven({ children, close }) {
  return (
    <parts.Pass>
      <i onClick={close}>Own</i>
      {children}
    </parts.Pass>
  );
}
