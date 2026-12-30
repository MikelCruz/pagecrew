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
const close = () => {};

export default function Proof() {
  return (
    <Painter.Provider value={paint}>
      <ShowsPage value={page}>
        <div id="proof">
          <div id="ChildHelper"><ChildHelper /></div>
          <div id="ChildHelperClose"><ChildHelper close={close} /></div>
          <div id="ChildLibrary"><ChildLibrary /></div>
          <div id="ChildLibraryClose"><ChildLibrary close={close} /></div>
          <div id="ClassMethod"><ClassMethod /></div>
          <div id="ClassMethodClose"><ClassMethod close={close} /></div>
          <div id="Clone"><Clone /></div>
          <div id="CloneClose"><Clone close={close} /></div>
          <div id="ColumnBelow"><ColumnBelow><Column render={paint} /></ColumnBelow></div>
          <div id="ColumnLibrary"><ColumnLibrary><Column render={paint} /></ColumnLibrary></div>
          <div id="ColumnPassed"><ColumnPassed><Column render={paint} /></ColumnPassed></div>
          <div id="ColumnStrict"><ColumnStrict><Column render={paint} /></ColumnStrict></div>
          <div id="Constant"><Constant /></div>
          <div id="ConstantClose"><Constant close={close} /></div>
          <div id="ContextBelow"><ContextBelow /></div>
          <div id="ContextPassed"><ContextPassed /></div>
          <div id="EqualCode"><EqualCode /></div>
          <div id="EqualCodeClose"><EqualCode close={close} /></div>
          <div id="Helper"><Helper /></div>
          <div id="HelperClose"><Helper close={close} /></div>
          <div id="HelperTwice"><HelperTwice /></div>
          <div id="HelperTwiceClose"><HelperTwice close={close} /></div>
          <div id="ImportedChain"><ImportedChain /></div>
          <div id="ImportedChainClose"><ImportedChain close={close} /></div>
          <div id="ImportedConstant"><ImportedConstant /></div>
          <div id="ImportedConstantClose"><ImportedConstant close={close} /></div>
          <div id="ImportedHelper"><ImportedHelper /></div>
          <div id="ImportedHelperClose"><ImportedHelper close={close} /></div>
          <div id="ImportedHook"><ImportedHook /></div>
          <div id="ImportedHookClose"><ImportedHook close={close} /></div>
          <div id="ImportedMember"><ImportedMember /></div>
          <div id="ImportedMemberClose"><ImportedMember close={close} /></div>
          <div id="ImportedNamespace"><ImportedNamespace /></div>
          <div id="ImportedNamespaceClose"><ImportedNamespace close={close} /></div>
          <div id="KeyedFirst"><KeyedFirst /></div>
          <div id="KeyedFirstClose"><KeyedFirst close={close} /></div>
          <div id="KeyedSecond"><KeyedSecond /></div>
          <div id="KeyedSecondClose"><KeyedSecond close={close} /></div>
          <div id="LayoutUser"><LayoutUser /></div>
          <div id="LibraryElement"><LibraryElement /></div>
          <div id="LibraryElementClose"><LibraryElement close={close} /></div>
          <div id="LibraryList"><LibraryList /></div>
          <div id="LibraryListClose"><LibraryList close={close} /></div>
          <div id="List"><List /></div>
          <div id="ListClose"><List close={close} /></div>
          <div id="Mode"><Mode /></div>
          <div id="ModeClose"><Mode close={close} /></div>
          <div id="ModuleKept"><ModuleKept /></div>
          <div id="ObjectMethod"><ObjectMethod /></div>
          <div id="ObjectMethodClose"><ObjectMethod close={close} /></div>
          <div id="PlainToMethod"><PlainToMethod render={paintPlain} /></div>
          <div id="Routes"><Routes /></div>
          <div id="RoutesClose"><Routes close={close} /></div>
          <div id="SameHelper"><SameHelper render={sharedRow} /></div>
          <div id="SameName"><SameName render={paint} /></div>
          <div id="State"><State /></div>
          <div id="StateClose"><State close={close} /></div>
          <div id="StoreKept"><StoreKept /></div>
          <div id="Views"><Views /></div>
          <div id="ViewsClose"><Views close={close} /></div>
        </div>
      </ShowsPage>
    </Painter.Provider>
  );
}
