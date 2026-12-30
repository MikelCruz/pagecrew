import { useState } from "react";
import * as parts from "./parts.jsx";
import RowsGiven from "./RowsGiven.jsx";
import RowsGivenLibrary from "./RowsGivenLibrary.jsx";
import RowsHelped from "./RowsHelped.jsx";
import RowsLibrary from "./RowsLibrary.jsx";
import RowsMemo from "./RowsMemo.jsx";
import RowsPlain from "./RowsPlain.jsx";
import RowsShared from "./RowsShared.jsx";

const rows = Array.from({ length: 3000 }, (_, id) => ({ id, name: `Row ${id}`, tags: ["a", { b: 1 }] }));
const shapes = { RowsGiven, RowsGivenLibrary, RowsHelped, RowsLibrary, RowsMemo, RowsPlain, RowsShared };
const noop = () => {};

// Large lists, to time the resolver.
export default function Rows({ shape }) {
  const [updates, setUpdates] = useState(0);
  const Shape = shapes[shape] ?? RowsGiven;

  return (
    <div id="rows" data-updates={updates}>
      <button id="update" type="button" onClick={() => setUpdates(updates + 1)}>Update</button>
      <Shape rows={rows} close={noop}>
        {shape === "RowsGivenMemo"
          ? rows.map((row) => <parts.Memoed key={row.id} label={row.name} act={noop} />)
          : rows.map((row) => <p key={row.id}>{row.name}</p>)}
      </Shape>
    </div>
  );
}
