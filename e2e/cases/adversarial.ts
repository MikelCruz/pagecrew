// Shapes chosen to make the resolver frame the wrong thing. Kept apart from the 60 cases
// in expected.ts, whose score decides whether the project goes on.
//
// Labels follow the same rule, from the component source: a file paints the outermost DOM
// elements produced by the React elements written in it, one group per component instance
// that contains them. They say what is right, not what the resolver can know.

export interface AdversarialCase {
  name: string;
  file: string;
  /** "full" as the page loads, "emptied" once its lists have no items. */
  state: "full" | "emptied";
  expected: string[][];
  /** Known to get a wrong frame. Still counted as wrong. */
  open?: true;
}

const at = (file: string) => `adversarial/${file}`;

export const adversarialCases: AdversarialCase[] = [
  // The outer element is copied with a ref, which changes its owner.
  { name: "helper cloned by a library", file: at("helper.jsx"), state: "full", expected: [["#helper > div"]] },
  { name: "helper cloned by the app", file: at("ownHelper.jsx"), state: "full", expected: [["#own-clone > div"]] },
  { name: "component around an element, cloned", file: at("panelHelper.jsx"), state: "full", expected: [["#panel > section"]] },
  { name: "element constant, cloned", file: at("constant.jsx"), state: "full", expected: [["#constant > div"]] },
  { name: "constant around a component of its file, cloned", file: at("starred.jsx"), state: "full", expected: [["#starred > div"]] },
  { name: "helper rebuilt with createElement", file: at("rebuilt.jsx"), state: "full", expected: [["#rebuilt > div"]] },
  { name: "wrapping helper, cloned", file: at("wrapper.jsx"), state: "full", expected: [["#wrapper > div"]] },
  { name: "wrapping helper, rebuilt", file: at("rebuiltWrapper.jsx"), state: "full", expected: [["#rebuilt-wrapper > div"]] },
  { name: "wrapper cloned around new content", file: at("replacedWrapper.jsx"), state: "full", expected: [["#replaced-wrapper > div"]] },
  { name: "wrapper rebuilt around new content", file: at("refilledWrapper.jsx"), state: "full", expected: [["#refilled-wrapper > div"]], open: true },
  { name: "component rebuilt around an element of the same file", file: at("refilledOwn.jsx"), state: "full", expected: [["#refilled-own > section"]] },

  // Part of the file, or somebody else's element, is lost.
  { name: "one of two constants cloned", file: at("pair.jsx"), state: "full", expected: [["#pair > p:nth-child(1)", "#pair > p:nth-child(2)"]] },
  { name: "one of two helpers rebuilt", file: at("rebuiltPair.jsx"), state: "full", expected: [["#rebuilt-pair > p:nth-child(1)", "#rebuilt-pair > p:nth-child(2)"]] },
  { name: "shared owner, lost element", file: at("sharedLost.jsx"), state: "full", expected: [["#shared > b"]] },
  { name: "shared owner, kept element", file: at("sharedKept.jsx"), state: "full", expected: [["#shared > i"]] },
  { name: "shared owner, no element of its own", file: at("SharedUser.jsx"), state: "full", expected: [] },
  { name: "trigger that shows its children", file: at("Trigger.jsx"), state: "full", expected: [] },

  // Library components that call a render prop.
  { name: "render prop, with rows", file: at("rows.jsx"), state: "full", expected: [["#rows p:nth-child(1)", "#rows p:nth-child(2)"]] },
  { name: "render prop, no rows left", file: at("rows.jsx"), state: "emptied", expected: [] },
  { name: "render prop in a compiled library, with rows", file: at("runtimeRows.jsx"), state: "full", expected: [["#runtime-rows p:nth-child(1)", "#runtime-rows p:nth-child(2)"]] },
  { name: "render prop in a compiled library, no rows left", file: at("runtimeRows.jsx"), state: "emptied", expected: [] },

  // Frames that must survive.
  { name: "entry file", file: at("main.jsx"), state: "full", expected: [["#page"]] },
  { name: "page inside a library provider", file: at("Page.jsx"), state: "full", expected: [["#page"]] },
  { name: "component inside library wrappers", file: at("Inside.jsx"), state: "full", expected: [["#inside article"], ["#inside-runtime article"]] },
  { name: "component cloned by a library", file: at("Chip.jsx"), state: "full", expected: [["#chip > span"]] },
  { name: "component whose element was cloned", file: at("Panel.jsx"), state: "full", expected: [["#panel > section"]] },
  { name: "component that forwards its children, rebuilt", file: at("Outer.jsx"), state: "full", expected: [["#forward > div"]] },
  { name: "component that receives forwarded children", file: at("Box.jsx"), state: "full", expected: [["#forward > div"]] },
  { name: "components from a render prop", file: at("RowCard.jsx"), state: "full", expected: [["#cards article:nth-child(1)"], ["#cards article:nth-child(2)"]] },
  { name: "file that uses a library list", file: at("RowsUser.jsx"), state: "full", expected: [["#rows > .lib-list"]] },
  { name: "file that uses a library tooltip", file: at("HelperUser.jsx"), state: "full", expected: [["#helper > div"]] },
  { name: "file that uses a trigger", file: at("TriggerUser.jsx"), state: "full", expected: [["#trigger > button"]] },
  { name: "render helper", file: at("plainHelper.jsx"), state: "full", expected: [["#plain-helper > p"]] },

  { name: "element constant with no library above", file: at("bareConstant.jsx"), state: "full", expected: [["#bare > b"]] },

  // Right answers that may be out of reach.
  { name: "element constant in two places, inside a library provider", file: at("plainConstant.jsx"), state: "full", expected: [["#stars > b:nth-child(1)"], ["#stars > b:nth-child(2)"]] },
  { name: "element constant inside a library wrapper", file: at("framedConstant.jsx"), state: "full", expected: [["#framed-constant p"]] },
  { name: "own element next to a library one", file: at("HolderUser.jsx"), state: "full", expected: [["#holder > p"]] },
];
