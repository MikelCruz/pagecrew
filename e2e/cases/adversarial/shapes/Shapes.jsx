import { useState } from "react";
import {
  LibBareList,
  LibClientProvider,
  LibFallback,
  LibRebuild,
  LibRoute,
  LibTooltip,
  LibVirtualList,
} from "../lib/plain.js";
import Badge from "./Badge.jsx";
import ClientUser from "./ClientUser.jsx";
import Fallback from "./Fallback.jsx";
import Gains from "./Gains.jsx";
import Home from "./Home.jsx";
import Labelled from "./Labelled.jsx";
import MemoPage from "./MemoPage.jsx";
import Noise from "./Noise.jsx";
import RefPage from "./RefPage.jsx";
import Unkeyed from "./Unkeyed.jsx";
import VirtualRow from "./VirtualRow.jsx";
import { adminBadge } from "./adminBadge.jsx";
import { adminConstant } from "./adminConstant.jsx";
import { adminTuned } from "./adminTuned.jsx";
import Aliased from "./aliased.jsx";
import { renderBareRow } from "./bareRow.jsx";
import Both from "./both.jsx";
import { table } from "./columns.jsx";
import Cond from "./cond.jsx";
import { given } from "./given.jsx";
import { repeated } from "./functionChildren.jsx";
import Headless from "./headless.jsx";
import Keyed from "./keyed.jsx";
import KeyedBare from "./keyedBare.jsx";
import Nested from "./nested.jsx";
import { libGiven } from "./libGiven.jsx";
import { nestedKeyedSlot } from "./nestedKeyedSlot.jsx";
import { nestedLibRebuilt } from "./nestedLibRebuilt.jsx";
import { nestedSlot } from "./nestedSlot.jsx";
import Options from "./options.jsx";
import { OwnRebuild } from "./ownRebuild.jsx";
import Picker from "./picker.jsx";
import PickerKeyFirst from "./pickerKeyFirst.jsx";
import PlainFile from "./plainFile.jsx";
import ReactAlias from "./reactAlias.jsx";
import ReactDefault from "./reactDefault.jsx";
import ReactDestructured from "./reactDestructured.jsx";
import ReactNamespace from "./reactNamespace.jsx";
import Rebuilder from "./rebuilder.jsx";
import { userBadge } from "./userBadge.jsx";
import { userConstant } from "./userConstant.jsx";
import { userTuned } from "./userTuned.jsx";
import WrappedTrigger from "./wrappedTrigger.jsx";

const field = { name: "field", items: ["a", "b"] };
const items = [{ id: "1" }, { id: "2" }];
const rest = { title: "rest" };
const client = { name: "client" };

// One component per shape, so what one of them loses cannot hide another.
const SlotUser = () => <LibTooltip>{nestedSlot(field)}</LibTooltip>;
const KeyedSlotUser = () => <LibTooltip>{nestedKeyedSlot(field)}</LibTooltip>;
const LibRebuildUser = () => <LibRebuild>{nestedLibRebuilt(field)}</LibRebuild>;
const ColumnsUser = () => <LibRebuild>{table}</LibRebuild>;
const RepeatUser = () => <LibRebuild>{repeated}</LibRebuild>;
const BadgeSwap = ({ swapped }) => (swapped ? userBadge() : adminBadge());
const TunedSwap = ({ swapped }) => (swapped ? userTuned() : adminTuned());
const ConstantSwap = ({ swapped }) => (swapped ? userConstant : adminConstant);
const FallbackUser = ({ swapped }) => <Fallback given={swapped ? null : given()} />;
const LibFallbackUser = ({ swapped }) => (
  <LibFallback given={swapped ? null : libGiven()} component={Badge} label="library" />
);

// No library provider around it: that alone would make many answers uncertain.
export default function Shapes() {
  const [swapped, setSwapped] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <div id="shapes" data-swapped={swapped}>
      <button id="swap" type="button" onClick={() => setSwapped(true)}>Swap</button>
      <button id="burst" type="button" onClick={() => setBusy(true)}>Burst</button>
      <div id="picker"><Picker field={field} /></div>
      <div id="picker-key-first"><PickerKeyFirst field={field} /></div>
      <div id="own-rebuild"><OwnRebuild /></div>
      <div id="both"><Both rest={rest} /></div>
      <div id="keyed"><Keyed items={items} /></div>
      <div id="keyed-bare"><KeyedBare items={items} /></div>
      <div id="options"><Options items={items} /></div>
      <div id="nested"><Nested field={field} /></div>
      <div id="nested-slot"><SlotUser /></div>
      <div id="nested-keyed-slot"><KeyedSlotUser /></div>
      <div id="nested-rebuilt"><Rebuilder field={field} /></div>
      <div id="nested-lib-rebuilt"><LibRebuildUser /></div>
      <div id="columns"><ColumnsUser /></div>
      <div id="react-default"><ReactDefault field={field} /></div>
      <div id="react-namespace"><ReactNamespace field={field} /></div>
      <div id="react-alias"><ReactAlias field={field} /></div>
      <div id="react-destructured"><ReactDestructured field={field} /></div>
      <div id="function-children"><RepeatUser /></div>
      <div id="aliased"><Aliased field={field} /></div>
      <div id="badge"><BadgeSwap swapped={swapped} /></div>
      <div id="tuned"><TunedSwap swapped={swapped} /></div>
      <div id="swap-constant"><ConstantSwap swapped={swapped} /></div>
      <div id="fallback"><FallbackUser swapped={swapped} /></div>
      <div id="lib-fallback"><LibFallbackUser swapped={swapped} /></div>
      <div id="cond"><Cond /></div>
      <div id="home"><LibRoute component={Home} /></div>
      <div id="memo-page"><LibRoute component={MemoPage} /></div>
      <div id="ref-page"><LibRoute component={RefPage} /></div>
      <div id="virtual"><LibVirtualList count={2} row={VirtualRow} /></div>
      <div id="labelled"><Labelled /></div>
      <div id="headless"><Headless items={items} /></div>
      <div id="bare-rows"><LibBareList items={items} renderItem={renderBareRow} /></div>
      <div id="client"><LibClientProvider client={client}><ClientUser /></LibClientProvider></div>
      <div id="unkeyed"><Unkeyed rest={rest} /></div>
      <div id="gains"><Gains rest={rest} /></div>
      {busy && <div id="late"><Noise /><WrappedTrigger /><PlainFile /></div>}
    </div>
  );
}
