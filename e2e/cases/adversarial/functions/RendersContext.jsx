import * as parts from "./parts.jsx";

export default function RendersContext({ render }) {
  return (
    <parts.Render.Provider value={{ render }}>
      <parts.CallsContext />
    </parts.Render.Provider>
  );
}
