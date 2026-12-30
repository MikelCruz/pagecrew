import * as parts from "./parts.jsx";

export default function RendersClosure({ renderItem }) {
  return <parts.Calls render={(text) => renderItem(text)} />;
}
