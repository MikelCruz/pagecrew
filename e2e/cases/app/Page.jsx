import BadgePair from "./BadgePair.jsx";
import Banner from "./Banner.jsx";
import Cloned from "./Cloned.jsx";
import ClonedOuter from "./ClonedOuter.jsx";
import Compared from "./Compared.jsx";
import Field from "./Field.jsx";
import Hint from "./Hint.jsx";
import List from "./List.jsx";
import Mixed from "./Mixed.jsx";
import Nothing from "./Nothing.jsx";
import Only from "./Only.jsx";
import Passthrough from "./Passthrough.jsx";
import { Note, Title } from "./Several.jsx";
import Terms from "./Terms.jsx";
import Toggle from "./Toggle.jsx";
import Tree from "./Tree.jsx";
import Words from "./Words.jsx";

const tree = [{ name: "a", items: [{ name: "a1", items: [{ name: "a11" }] }, { name: "a2" }] }, { name: "b" }];

// Every case sits in its own container, so selectors never depend on another case.
export default function Page() {
  return (
    <div id="page">
      <div id="banner"><Banner text="First root" /></div>
      <ul id="list"><List items={["one", "two", "three"]} /></ul>
      <div id="tree"><Tree items={tree} /></div>
      <dl id="terms"><Terms terms={[["clay", "earth"], ["glaze", "glass"]]} /></dl>
      <div id="compared"><Compared label="x" /><Compared label="y" /></div>
      <div id="badges"><BadgePair /></div>
      <div id="cloned"><Cloned /></div>
      <div id="cloned-outer"><ClonedOuter /></div>
      <div id="field"><Field label="Name" /></div>
      <div id="hint"><Hint /></div>
      <div id="nothing"><Nothing /></div>
      <div id="words"><Words /></div>
      <div id="passthrough"><Passthrough><p>From the page</p></Passthrough></div>
      <div id="mixed"><Mixed ready><p>From the page</p></Mixed></div>
      <div id="only"><Only /></div>
      <div id="title"><Title /></div>
      <div id="note"><Note /></div>
      <div id="toggle"><Toggle /></div>
    </div>
  );
}
