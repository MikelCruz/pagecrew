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
import LocalMap from "./LocalMap.jsx";
import ImportedViews from "./ImportedViews.jsx";
import ImportedIcons from "./ImportedIcons.jsx";
import ImportedFirst from "./ImportedFirst.jsx";
import ImportedAll from "./ImportedAll.jsx";
import StaticMethod from "./StaticMethod.jsx";
import SplitHelper from "./SplitHelper.jsx";
import SplitKeyed from "./SplitKeyed.jsx";
import StaticCalls from "./StaticCalls.jsx";
import MenuUser from "./MenuUser.jsx";
import RouteUser from "./RouteUser.jsx";
import SameView from "./SameView.jsx";
import TwoRoutes from "./TwoRoutes.jsx";
import TwoRoutesConstant from "./TwoRoutesConstant.jsx";
import PlainComponent from "./PlainComponent.jsx";
import LiteralKey from "./LiteralKey.jsx";
import OtherEntry from "./OtherEntry.jsx";
import OtherPicked from "./OtherPicked.jsx";
import SplitUser from "./SplitUser.jsx";
import { Column } from "./Column.jsx";
import { ICONS, ROUTES, VIEWS } from "./maps.jsx";
import { page, paint } from "./painter.jsx";
import { Handed, keep, Painter, ShowsPage } from "./parts.jsx";
import { paintPlain } from "./plain.js";
import { shared, sharedRow } from "./shared.jsx";
import { store } from "./store.js";
// The text of a file must not take the place of the file.
import text from "./parts.jsx?raw";

keep(paint);
store.set(paint);
const handed = { icon: ICONS.user, view: VIEWS.grid, page: ROUTES[0].element, constant: shared, make: (label) => sharedRow(label) };
const close = location.search === "?close" ? () => {} : undefined;

export default function Proof() {
  return (
    <Handed.Provider value={handed}><Painter.Provider value={paint}>
      <ShowsPage value={page}>
        <div id="proof" data-length={text.length > 0}>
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
          <div id="LocalMap"><LocalMap close={close} /></div>
          <div id="ImportedViews"><ImportedViews close={close} /></div>
          <div id="ImportedIcons"><ImportedIcons close={close} /></div>
          <div id="ImportedFirst"><ImportedFirst close={close} /></div>
          <div id="ImportedAll"><ImportedAll close={close} /></div>
          <div id="StaticMethod"><StaticMethod close={close} /></div>
          <div id="SplitHelper"><SplitHelper close={close} /></div>
          <div id="SplitKeyed"><SplitKeyed close={close} /></div>
          <div id="StaticCalls"><StaticCalls render={paintPlain} /></div>
          <div id="MenuUser"><MenuUser /></div>
          <div id="RouteUser"><RouteUser /></div>
          <div id="SameView"><SameView render={VIEWS.list} /></div>
          <div id="TwoRoutes"><TwoRoutes /></div>
          <div id="TwoRoutesConstant"><TwoRoutesConstant /></div>
          <div id="PlainComponent"><PlainComponent render={paintPlain} /></div>
          <div id="LiteralKey"><LiteralKey close={close} /></div>
          <div id="OtherEntry"><OtherEntry /></div>
          <div id="OtherPicked"><OtherPicked /></div>
          <div id="SplitUser"><SplitUser close={close} /></div>
        </div>
      </ShowsPage>
    </Painter.Provider></Handed.Provider>
  );
}
