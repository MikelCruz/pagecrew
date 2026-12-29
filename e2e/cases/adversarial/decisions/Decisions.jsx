import { lazy, Suspense, useState } from "react";
import AroundLazy from "./AroundLazy.jsx";
import AroundMemo from "./AroundMemo.jsx";
import BoundaryUser from "./BoundaryUser.jsx";
import BoxUser from "./BoxUser.jsx";
import CallsImported from "./CallsImported.jsx";
import CallsRender from "./CallsRender.jsx";
import ContextAndDiv from "./ContextAndDiv.jsx";
import ContextAndNav from "./ContextAndNav.jsx";
import ContextAroundHelper from "./ContextAroundHelper.jsx";
import ContextCloning from "./ContextCloning.jsx";
import Hello from "./Hello.jsx";
import IgnoresUpdates from "./IgnoresUpdates.jsx";
import InsideFragment from "./InsideFragment.jsx";
import InsideObject from "./InsideObject.jsx";
import KeepsFirst from "./KeepsFirst.jsx";
import { Footer, Layout } from "./Layout.jsx";
import LibraryBox from "./LibraryBox.jsx";
import LibraryProvider from "./LibraryProvider.jsx";
import MadeInEffect from "./MadeInEffect.jsx";
import MemoCard from "./MemoCard.jsx";
import NavUser from "./NavUser.jsx";
import OtherProp from "./OtherProp.jsx";
import OwnContent from "./OwnContent.jsx";
import PassesHandler from "./PassesHandler.jsx";
import PassesImported from "./PassesImported.jsx";
import PassesRender from "./PassesRender.jsx";
import Providers from "./Providers.jsx";
import RebuildAround from "./RebuildAround.jsx";
import ShortContext from "./ShortContext.jsx";
import SlotAround from "./SlotAround.jsx";
import SuspenseUser from "./SuspenseUser.jsx";
import TwoContexts from "./TwoContexts.jsx";
import { cardText } from "./cardText.jsx";
import HiddenInside from "./hiddenInside.jsx";
import HiddenRest from "./hiddenRest.jsx";
import { hotHidden } from "./hotHidden.jsx";
import OtherHook from "./otherHook.jsx";

const LazyCard = lazy(() => import("./LazyCard.jsx"));
const HotUser = () => hotHidden();

// Every element below is new in each render, so an update hands new content to every wrapper.
export default function Decisions() {
  const [updates, setUpdates] = useState(0);

  return (
    <div id="decisions" data-updates={updates}>
      <button id="update" type="button" onClick={() => setUpdates(updates + 1)}>Update</button>
      <div id="short-context"><ShortContext><p>Given</p></ShortContext></div>
      <div id="two-contexts"><TwoContexts><p>Given</p></TwoContexts></div>
      <div id="providers"><Providers><p>Given</p><Hello /></Providers></div>
      <div id="context-nav"><ContextAndNav><p>Given</p></ContextAndNav></div>
      <div id="context-nav-again"><ContextAndNav><Hello /></ContextAndNav></div>
      <div id="context-div"><ContextAndDiv><p>Given</p></ContextAndDiv></div>
      <div id="own-content"><OwnContent /></div>
      <div id="nav-user"><NavUser><p>Given</p><Hello /></NavUser></div>
      <div id="box-user"><BoxUser><p>Given</p></BoxUser></div>
      <div id="suspense"><SuspenseUser><p>Given</p></SuspenseUser></div>
      <div id="boundary"><BoundaryUser><p>Given</p></BoundaryUser></div>
      <div id="cloning"><ContextCloning><p>Given</p></ContextCloning></div>
      <div id="slot"><SlotAround><p>Given</p></SlotAround></div>
      <div id="rebuild"><RebuildAround><Hello /></RebuildAround></div>
      <div id="other-prop"><OtherProp aside={<p>Given</p>} /></div>
      <div id="object"><InsideObject tabs={[{ content: <p>Given</p> }]} /></div>
      <div id="fragment"><InsideFragment><><p>Given</p><Hello /></></InsideFragment></div>
      <div id="memo"><AroundMemo><MemoCard label="given" /></AroundMemo></div>
      <div id="lazy"><Suspense fallback={null}><AroundLazy><LazyCard /></AroundLazy></Suspense></div>
      <div id="library-provider"><LibraryProvider><p>Given</p></LibraryProvider></div>
      <div id="library-box"><LibraryBox><p>Given</p></LibraryBox></div>
      <div id="calls"><CallsRender render={() => <p>Given</p>} /></div>
      <div id="passes"><PassesRender renderItem={(item) => <p key={item}>{item}</p>} /></div>
      <div id="context-helper"><ContextAroundHelper /></div>
      <div id="calls-imported"><CallsImported render={cardText} /></div>
      <div id="passes-imported"><PassesImported renderItem={cardText} /></div>
      <div id="passes-handler"><PassesHandler onPress={() => setUpdates(0)} /></div>
      <div id="keeps"><KeepsFirst><p>Given</p></KeepsFirst></div>
      <div id="ignores"><IgnoresUpdates><p>Given</p></IgnoresUpdates></div>
      <div id="effect"><MadeInEffect><p>Given</p></MadeInEffect></div>
      <div id="layout"><Layout><section><Footer /></section></Layout></div>
      <div id="hidden-inside"><HiddenInside items={["a", "b"]} /></div>
      <div id="hidden-rest"><HiddenRest items={["a", "b"]} /></div>
      <div id="other-hook"><OtherHook /></div>
      <div id="hot-hidden"><HotUser /></div>
    </div>
  );
}
