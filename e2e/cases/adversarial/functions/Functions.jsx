import CallsPlain from "./CallsPlain.jsx";
import GetsClose from "./GetsClose.jsx";
import GetsDispatch from "./GetsDispatch.jsx";
import GetsIcon from "./GetsIcon.jsx";
import GetsInstance from "./GetsInstance.jsx";
import GetsOnClose from "./GetsOnClose.jsx";
import GetsRemoveItem from "./GetsRemoveItem.jsx";
import GetsT from "./GetsT.jsx";
import GetsToggle from "./GetsToggle.jsx";
import OnRender from "./OnRender.jsx";
import OnRenderNext from "./OnRenderNext.jsx";
import RendersBare from "./RendersBare.jsx";
import RendersClosure from "./RendersClosure.jsx";
import RendersConstant from "./RendersConstant.jsx";
import RendersContext from "./RendersContext.jsx";
import RendersDeeper from "./RendersDeeper.jsx";
import RendersGetter from "./RendersGetter.jsx";
import RendersGiven from "./RendersGiven.jsx";
import RendersHeadless from "./RendersHeadless.jsx";
import RendersInLibrary from "./RendersInLibrary.jsx";
import RendersInstance from "./RendersInstance.jsx";
import RendersKeyed from "./RendersKeyed.jsx";
import RendersNext from "./RendersNext.jsx";
import RendersPlain from "./RendersPlain.jsx";
import RendersPlainInLibrary from "./RendersPlainInLibrary.jsx";
import RendersText from "./RendersText.jsx";
import RendersThird from "./RendersThird.jsx";
import ToAnonymous from "./ToAnonymous.jsx";
import ToAnonymousClass from "./ToAnonymousClass.jsx";
import ToAnonymousMemo from "./ToAnonymousMemo.jsx";
import ToClass from "./ToClass.jsx";
import ToCompared from "./ToCompared.jsx";
import ToDeeper from "./ToDeeper.jsx";
import ToEnv from "./ToEnv.jsx";
import ToHelper from "./ToHelper.jsx";
import ToInner from "./ToInner.jsx";
import ToKeyed from "./ToKeyed.jsx";
import ToLibWrapped from "./ToLibWrapped.jsx";
import ToLibrary from "./ToLibrary.jsx";
import ToLoader from "./ToLoader.jsx";
import ToLogged from "./ToLogged.jsx";
import ToMemo from "./ToMemo.jsx";
import ToMixed from "./ToMixed.jsx";
import ToRef from "./ToRef.jsx";
import { useRows } from "./headless.jsx";
import { keyedRow } from "./keyedRow.jsx";
import { plainRow } from "./plainRow.js";
import { Api, row, showConstant, Star, useRow } from "./third.jsx";

const noop = () => {};
const api = new Api();
const bare = Object.assign(Object.create(null), { render: api.render });
const getter = {
  get render() {
    return api.render;
  },
};

// Hands functions of other files to every component. Each one passes them on.
export default function Functions() {
  const third = useRow();
  const rows = useRows();
  const given = <p>Given</p>;

  return (
    <div id="functions">
      <div id="GetsClose"><GetsClose close={noop} /></div>
      <div id="GetsToggle"><GetsToggle toggle={noop} /></div>
      <div id="GetsDispatch"><GetsDispatch dispatch={noop} /></div>
      <div id="GetsRemoveItem"><GetsRemoveItem removeItem={noop} /></div>
      <div id="GetsOnClose"><GetsOnClose onClose={noop} /></div>
      <div id="GetsT"><GetsT t={(text) => text} /></div>
      <div id="GetsIcon"><GetsIcon icon={Star} /></div>
      <div id="GetsInstance"><GetsInstance api={api} /></div>
      <div id="ToMemo"><ToMemo close={noop} /></div>
      <div id="ToCompared"><ToCompared close={noop} /></div>
      <div id="ToRef"><ToRef close={noop} /></div>
      <div id="ToClass"><ToClass close={noop} /></div>
      <div id="ToEnv"><ToEnv close={noop} /></div>
      <div id="ToLoader"><ToLoader close={noop} /></div>
      <div id="ToKeyed"><ToKeyed close={noop} /></div>
      <div id="ToDeeper"><ToDeeper close={noop} /></div>
      <div id="ToAnonymous"><ToAnonymous close={noop} /></div>
      <div id="ToAnonymousMemo"><ToAnonymousMemo close={noop} /></div>
      <div id="ToAnonymousClass"><ToAnonymousClass close={noop} /></div>
      <div id="ToLogged"><ToLogged close={noop} /></div>
      <div id="ToLibWrapped"><ToLibWrapped close={noop} /></div>
      <div id="ToHelper"><ToHelper close={noop} /></div>
      <div id="ToInner"><ToInner close={noop} /></div>
      <div id="ToMixed"><ToMixed close={noop} /></div>
      <div id="ToLibrary"><ToLibrary close={noop} /></div>
      <div id="OnRender"><OnRender onRenderRow={row} /></div>
      <div id="OnRenderNext"><OnRenderNext onRenderRow={row} /></div>
      <div id="RendersThird"><RendersThird render={third} /></div>
      <div id="RendersNext"><RendersNext render={third} /></div>
      <div id="RendersClosure"><RendersClosure renderItem={third} /></div>
      <div id="RendersDeeper"><RendersDeeper render={third} /></div>
      <div id="RendersContext"><RendersContext render={third} /></div>
      <div id="RendersInstance"><RendersInstance api={api} /></div>
      <div id="RendersBare"><RendersBare api={bare} /></div>
      <div id="RendersGetter"><RendersGetter api={getter} /></div>
      <div id="RendersGiven"><RendersGiven render={() => given} /></div>
      <div id="RendersConstant"><RendersConstant render={showConstant} /></div>
      <div id="RendersText"><RendersText render={(text) => text} /></div>
      <div id="RendersPlain"><RendersPlain render={plainRow} /></div>
      <div id="CallsPlain"><CallsPlain render={plainRow} /></div>
      <div id="RendersPlainInLibrary"><RendersPlainInLibrary render={plainRow} /></div>
      <div id="RendersInLibrary"><RendersInLibrary render={third} /></div>
      <div id="RendersHeadless"><RendersHeadless renderRow={rows.renderRow} /></div>
      <div id="RendersKeyed"><RendersKeyed render={keyedRow} /></div>
    </div>
  );
}
