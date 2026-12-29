import { cloneElement, useRef, useState } from "react";
import Chip from "./Chip.jsx";
import HelperUser from "./HelperUser.jsx";
import HolderUser from "./HolderUser.jsx";
import Inside from "./Inside.jsx";
import OwnClone from "./OwnClone.jsx";
import PairUser from "./PairUser.jsx";
import PlainHelperUser from "./PlainHelperUser.jsx";
import RowCard from "./RowCard.jsx";
import RowsUser from "./RowsUser.jsx";
import SharedUser from "./SharedUser.jsx";
import StarUser from "./StarUser.jsx";
import TriggerUser from "./TriggerUser.jsx";
import { notice } from "./constant.jsx";
import { framed } from "./framedConstant.jsx";
import { LibFrame, LibList, LibProvider, LibRebuild, LibRefill, LibReplace, LibTooltip } from "./lib/plain.js";
import { RuntimeFrame, RuntimeList } from "./lib/runtime.js";
import { renderPanel } from "./panelHelper.jsx";
import { renderRebuilt } from "./rebuilt.jsx";
import { Inner as RebuiltInner, wrap as rebuiltWrap } from "./rebuiltWrapper.jsx";
import { Inner as RefilledInner, wrapped as refilled } from "./refilledWrapper.jsx";
import { Inner as ReplacedInner, wrapped as replaced } from "./replacedWrapper.jsx";
import { renderRow as renderRuntimeRow } from "./runtimeRows.jsx";
import { starred } from "./starred.jsx";
import { Inner, wrap } from "./wrapper.jsx";

// Every case sits in its own container, so selectors never depend on another case.
export default function Page() {
  const [items, setItems] = useState(["one", "two"]);
  const ref = useRef(null);

  return (
    <LibProvider>
      <div id="page">
        <button id="empty" type="button" onClick={() => setItems([])}>Empty the lists</button>
        <div id="helper"><HelperUser /></div>
        <div id="own-clone"><OwnClone /></div>
        <div id="panel"><LibTooltip>{renderPanel()}</LibTooltip></div>
        <div id="constant"><LibTooltip>{notice}</LibTooltip></div>
        <div id="trigger"><TriggerUser /></div>
        <div id="pair"><PairUser /></div>
        <div id="shared"><SharedUser /></div>
        <div id="plain-helper"><PlainHelperUser /></div>
        <div id="stars"><StarUser /><StarUser /></div>
        <div id="framed-constant"><LibFrame>{framed}</LibFrame></div>
        <div id="wrapper">{cloneElement(wrap(<Inner />), { ref })}</div>
        <div id="rebuilt-wrapper"><LibRebuild>{rebuiltWrap(<RebuiltInner />)}</LibRebuild></div>
        <div id="replaced-wrapper"><LibReplace content={<ReplacedInner />}>{replaced}</LibReplace></div>
        <div id="refilled-wrapper"><LibRefill content={<RefilledInner />}>{refilled}</LibRefill></div>
        <div id="starred"><LibTooltip>{starred}</LibTooltip></div>
        <div id="rebuilt"><LibRebuild>{renderRebuilt()}</LibRebuild></div>
        <div id="rows"><RowsUser items={items} /></div>
        <div id="runtime-rows"><RuntimeList items={items} renderRow={renderRuntimeRow} /></div>
        <div id="cards"><LibList items={["a", "b"]} renderRow={(text) => <RowCard key={text} text={text} />} /></div>
        <div id="inside"><LibFrame><Inside title="Plain" /></LibFrame></div>
        <div id="inside-runtime"><RuntimeFrame><Inside title="Runtime" /></RuntimeFrame></div>
        <div id="chip"><LibTooltip><Chip /></LibTooltip></div>
        <div id="holder"><HolderUser /></div>
      </div>
    </LibProvider>
  );
}
