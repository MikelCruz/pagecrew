import { cloneElement, useRef, useState } from "react";
import Chip from "./Chip.jsx";
import HelperUser from "./HelperUser.jsx";
import HolderUser from "./HolderUser.jsx";
import Inside from "./Inside.jsx";
import Outer from "./Outer.jsx";
import OwnClone from "./OwnClone.jsx";
import PairUser from "./PairUser.jsx";
import PlainHelperUser from "./PlainHelperUser.jsx";
import RebuiltPairUser from "./RebuiltPairUser.jsx";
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
import { content, holder } from "./refilledOwn.jsx";
import { Inner as RefilledInner, wrapped as refilled } from "./refilledWrapper.jsx";
import { Inner as ReplacedInner, wrapped as replaced } from "./replacedWrapper.jsx";
import { renderRow as renderRuntimeRow } from "./runtimeRows.jsx";
import { starred } from "./starred.jsx";
import { Inner, wrap } from "./wrapper.jsx";

// One component per shape, so what one of them loses cannot hide another.
const PanelUser = () => <LibTooltip>{renderPanel()}</LibTooltip>;
const ConstantUser = () => <LibTooltip>{notice}</LibTooltip>;

function WrapperUser() {
  const ref = useRef(null);
  return cloneElement(wrap(<Inner />), { ref });
}

const RebuiltWrapperUser = () => <LibRebuild>{rebuiltWrap(<RebuiltInner />)}</LibRebuild>;
const ReplacedWrapperUser = () => <LibReplace content={<ReplacedInner />}>{replaced}</LibReplace>;
const RefilledWrapperUser = () => <LibRefill content={<RefilledInner />}>{refilled}</LibRefill>;
const RefilledOwnUser = () => <LibRefill content={content}>{holder}</LibRefill>;
const StarredUser = () => <LibTooltip>{starred}</LibTooltip>;
const ForwardUser = () => <LibRebuild><Outer><b>One</b><i>Two</i></Outer></LibRebuild>;
const RebuiltUser = () => <LibRebuild>{renderRebuilt()}</LibRebuild>;

// Every case sits in its own container, so selectors never depend on another case.
export default function Page() {
  const [items, setItems] = useState(["one", "two"]);

  return (
    <LibProvider>
      <div id="page">
        <button id="empty" type="button" onClick={() => setItems([])}>Empty the lists</button>
        <div id="helper"><HelperUser /></div>
        <div id="own-clone"><OwnClone /></div>
        <div id="panel"><PanelUser /></div>
        <div id="constant"><ConstantUser /></div>
        <div id="trigger"><TriggerUser /></div>
        <div id="pair"><PairUser /></div>
        <div id="shared"><SharedUser /></div>
        <div id="plain-helper"><PlainHelperUser /></div>
        <div id="stars"><StarUser /><StarUser /></div>
        <div id="framed-constant"><LibFrame>{framed}</LibFrame></div>
        <div id="wrapper"><WrapperUser /></div>
        <div id="rebuilt-wrapper"><RebuiltWrapperUser /></div>
        <div id="replaced-wrapper"><ReplacedWrapperUser /></div>
        <div id="refilled-wrapper"><RefilledWrapperUser /></div>
        <div id="refilled-own"><RefilledOwnUser /></div>
        <div id="rebuilt-pair"><RebuiltPairUser /></div>
        <div id="starred"><StarredUser /></div>
        <div id="rebuilt"><RebuiltUser /></div>
        <div id="rows"><RowsUser items={items} /></div>
        <div id="runtime-rows"><RuntimeList items={items} renderRow={renderRuntimeRow} /></div>
        <div id="cards"><LibList items={["a", "b"]} renderRow={(text) => <RowCard key={text} text={text} />} /></div>
        <div id="inside"><LibFrame><Inside title="Plain" /></LibFrame></div>
        <div id="inside-runtime"><RuntimeFrame><Inside title="Runtime" /></RuntimeFrame></div>
        <div id="chip"><LibTooltip><Chip /></LibTooltip></div>
        <div id="forward"><ForwardUser /></div>
        <div id="holder"><HolderUser /></div>
      </div>
    </LibProvider>
  );
}
