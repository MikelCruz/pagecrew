import ChildHelper from "./ChildHelper.jsx";
import ChildLibrary from "./ChildLibrary.jsx";
import ClassMethod from "./ClassMethod.jsx";
import Clone from "./Clone.jsx";
import ColumnBelow from "./ColumnBelow.jsx";
import ColumnLibrary from "./ColumnLibrary.jsx";
import ColumnPassed from "./ColumnPassed.jsx";
import ColumnStrict from "./ColumnStrict.jsx";
import Constant from "./Constant.jsx";
import ContextBelow from "./ContextBelow.jsx";
import ContextPassed from "./ContextPassed.jsx";
import EqualCode from "./EqualCode.jsx";
import Helper from "./Helper.jsx";
import HelperTwice from "./HelperTwice.jsx";
import ImportedChain from "./ImportedChain.jsx";
import ImportedConstant from "./ImportedConstant.jsx";
import ImportedHelper from "./ImportedHelper.jsx";
import ImportedHook from "./ImportedHook.jsx";
import ImportedMember from "./ImportedMember.jsx";
import ImportedNamespace from "./ImportedNamespace.jsx";
import KeyedFirst from "./KeyedFirst.jsx";
import KeyedSecond from "./KeyedSecond.jsx";
import LayoutUser from "./LayoutUser.jsx";
import LibraryElement from "./LibraryElement.jsx";
import LibraryList from "./LibraryList.jsx";
import List from "./List.jsx";
import Mode from "./Mode.jsx";
import ModuleKept from "./ModuleKept.jsx";
import ObjectMethod from "./ObjectMethod.jsx";
import PassesImported from "./PassesImported.jsx";
import PartGivesImported from "./PartGivesImported.jsx";
import PartGivesClosure from "./PartGivesClosure.jsx";
import PlainToMethod from "./PlainToMethod.jsx";
import Routes from "./Routes.jsx";
import SameHelper from "./SameHelper.jsx";
import SameName from "./SameName.jsx";
import State from "./State.jsx";
import StoreKept from "./StoreKept.jsx";
import Views from "./Views.jsx";
import { Column } from "./Column.jsx";
import { page, paint } from "./painter.jsx";
import { keep, Painter, ShowsPage } from "./parts.jsx";
import { paintPlain } from "./plain.js";
import { sharedRow } from "./shared.jsx";
import { store } from "./store.js";

keep(paint);
store.set(paint);
const close = location.search === "?close" ? () => {} : undefined;

export default function Proof() {
  return (
    <Painter.Provider value={paint}>
      <ShowsPage value={page}>
        <div id="proof">
          <div id="ChildHelper"><ChildHelper close={close} /></div>
          <div id="ChildLibrary"><ChildLibrary close={close} /></div>
          <div id="ClassMethod"><ClassMethod close={close} /></div>
          <div id="Clone"><Clone close={close} /></div>
          <div id="ColumnBelow"><ColumnBelow><Column render={paint} /></ColumnBelow></div>
          <div id="ColumnLibrary"><ColumnLibrary><Column render={paint} /></ColumnLibrary></div>
          <div id="ColumnPassed"><ColumnPassed><Column render={paint} /></ColumnPassed></div>
          <div id="ColumnStrict"><ColumnStrict><Column render={paint} /></ColumnStrict></div>
          <div id="Constant"><Constant close={close} /></div>
          <div id="ContextBelow"><ContextBelow /></div>
          <div id="ContextPassed"><ContextPassed /></div>
          <div id="EqualCode"><EqualCode close={close} /></div>
          <div id="Helper"><Helper close={close} /></div>
          <div id="HelperTwice"><HelperTwice close={close} /></div>
          <div id="ImportedChain"><ImportedChain close={close} /></div>
          <div id="ImportedConstant"><ImportedConstant close={close} /></div>
          <div id="ImportedHelper"><ImportedHelper close={close} /></div>
          <div id="ImportedHook"><ImportedHook close={close} /></div>
          <div id="ImportedMember"><ImportedMember close={close} /></div>
          <div id="ImportedNamespace"><ImportedNamespace close={close} /></div>
          <div id="KeyedFirst"><KeyedFirst close={close} /></div>
          <div id="KeyedSecond"><KeyedSecond close={close} /></div>
          <div id="LayoutUser"><LayoutUser /></div>
          <div id="LibraryElement"><LibraryElement close={close} /></div>
          <div id="LibraryList"><LibraryList close={close} /></div>
          <div id="List"><List close={close} /></div>
          <div id="Mode"><Mode close={close} /></div>
          <div id="ModuleKept"><ModuleKept /></div>
          <div id="ObjectMethod"><ObjectMethod close={close} /></div>
          <div id="PassesImported"><PassesImported close={close} /></div>
          <div id="PartGivesImported"><PartGivesImported close={close} /></div>
          <div id="PartGivesClosure"><PartGivesClosure close={close} /></div>
          <div id="PlainToMethod"><PlainToMethod render={paintPlain} /></div>
          <div id="Routes"><Routes close={close} /></div>
          <div id="SameHelper"><SameHelper render={sharedRow} /></div>
          <div id="SameName"><SameName render={paint} /></div>
          <div id="State"><State close={close} /></div>
          <div id="StoreKept"><StoreKept /></div>
          <div id="Views"><Views close={close} /></div>
        </div>
      </ShowsPage>
    </Painter.Provider>
  );
}
