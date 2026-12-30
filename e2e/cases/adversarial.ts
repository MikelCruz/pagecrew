// Shapes chosen to make the resolver frame the wrong thing. Kept apart from the 60 cases
// in expected.ts, whose score decides whether the project goes on.
//
// Labels follow the same rule, from the component source: a file paints the outermost DOM
// elements produced by the React elements written in it, one group per component instance
// that contains them. A createElement call counts as written where it is; a fragment is not an
// element. They say what is right, not what the resolver can know.
//
// The two exceptions in expected.ts apply here too: a context provider paints nothing, and
// neither does passing on what was received in a prop. What a received function returns counts
// as received.

export interface AdversarialCase {
  name: string;
  file: string;
  /**
   * "functions" and "proof" are pages of their own, as they load. On the decisions page, "given" as it loads and "updated" once every component in it has
   * received new content. On the first page, "full" as it loads and "emptied" once its lists have no items. On the
   * shapes page, "shapes" as it loads, "swapped" once some elements give way to equal ones
   * from other files, and "burst" after creating over 10,000 elements at once.
   */
  state: "full" | "emptied" | "shapes" | "swapped" | "burst" | "given" | "updated" | "functions" | "proof" | "proofClose";
  expected: string[][];
  /** Known to get a wrong frame. Still counted as wrong. */
  open?: true;
}

const at = (file: string) => `adversarial/${file}`;

/** Each of these is checked twice: as the page loads and after an update. */
const decisions: Pick<AdversarialCase, "name" | "file" | "expected">[] = [
  { name: "context around children", file: "ContextOnly.jsx", expected: [] },
  { name: "context as its own provider", file: "ShortContext.jsx", expected: [] },
  { name: "two contexts around children", file: "TwoContexts.jsx", expected: [] },
  { name: "providers of other files around children", file: "Providers.jsx", expected: [] },
  { name: "context around a nav and children, twice", file: "ContextAndNav.jsx", expected: [["#context-nav > nav"], ["#context-nav-again > nav"]] },
  { name: "context around a div with children", file: "ContextAndDiv.jsx", expected: [["#context-div > div"]] },
  { name: "context around its own elements", file: "OwnContent.jsx", expected: [["#own-content > h3", "#own-content > p"]] },
  { name: "entry file with a provider", file: "main.jsx", expected: [["#decisions"]] },
  { name: "component that paints next to children", file: "NavUser.jsx", expected: [["#nav-user > nav"]] },
  { name: "component that paints around children", file: "BoxUser.jsx", expected: [["#box-user > article"]] },
  { name: "suspense around children", file: "SuspenseUser.jsx", expected: [] },
  { name: "error boundary", file: "Boundary.jsx", expected: [] },
  { name: "error boundary around children", file: "BoundaryUser.jsx", expected: [] },
  { name: "context that clones its children", file: "ContextCloning.jsx", expected: [] },
  { name: "library that clones received children", file: "SlotAround.jsx", expected: [] },
  { name: "library that rebuilds received children", file: "RebuildAround.jsx", expected: [] },
  { name: "content received in another prop", file: "OtherProp.jsx", expected: [["#other-prop > nav"]] },
  { name: "content received inside an object", file: "InsideObject.jsx", expected: [] },
  { name: "content received in a fragment", file: "InsideFragment.jsx", expected: [["#fragment > nav"]] },
  { name: "received memo", file: "AroundMemo.jsx", expected: [["#memo > nav"]] },
  { name: "received lazy", file: "AroundLazy.jsx", expected: [["#lazy > nav"]] },
  { name: "library provider around children", file: "LibraryProvider.jsx", expected: [] },
  { name: "library box around children", file: "LibraryBox.jsx", expected: [["#library-box > .lib-frame"]] },
  { name: "received function, called", file: "CallsRender.jsx", expected: [] },
  { name: "received function, passed on", file: "PassesRender.jsx", expected: [] },
  { name: "context around an element of another file", file: "ContextAroundHelper.jsx", expected: [] },
  { name: "received function of a third file, called", file: "CallsImported.jsx", expected: [] },
  { name: "received function of a third file, passed on", file: "PassesImported.jsx", expected: [] },
  { name: "received handler, passed on", file: "PassesHandler.jsx", expected: [["#passes-handler > button"]] },
  { name: "component that keeps the first children", file: "KeepsFirst.jsx", expected: [] },
  { name: "component that ignores new children", file: "IgnoresUpdates.jsx", expected: [] },
  { name: "element with children made in an effect", file: "MadeInEffect.jsx", expected: [] },
  { name: "layout and a component inside what it received", file: "Layout.jsx", expected: [["#layout > nav"], ["#layout footer"]] },
  { name: "createElement destructured by assignment, in a function", file: "hiddenInside.jsx", expected: [["#hidden-inside > ul"]] },
  { name: "createElement in the rest of a destructuring", file: "hiddenRest.jsx", expected: [["#hidden-rest > ul"]] },
  { name: "only a hook destructured", file: "otherHook.jsx", expected: [["#other-hook > p"]] },
];

/**
 * Files whose only element is a component of another file, which gets a function they received.
 * What the function returned is not theirs; what the component wrote itself is.
 */
const functions: Pick<AdversarialCase, "name" | "file" | "expected" | "open">[] = [
  { name: "passes on close", file: "GetsClose.jsx", expected: [["#GetsClose > p"]] },
  { name: "passes on toggle", file: "GetsToggle.jsx", expected: [["#GetsToggle > p"]] },
  { name: "passes on dispatch", file: "GetsDispatch.jsx", expected: [["#GetsDispatch > p"]] },
  { name: "passes on removeItem", file: "GetsRemoveItem.jsx", expected: [["#GetsRemoveItem > p"]] },
  { name: "passes on onClose", file: "GetsOnClose.jsx", expected: [["#GetsOnClose > p"]] },
  { name: "passes on t", file: "GetsT.jsx", expected: [["#GetsT > p"]] },
  { name: "passes on an icon component", file: "GetsIcon.jsx", expected: [["#GetsIcon > p"]] },
  { name: "passes on a class instance", file: "GetsInstance.jsx", expected: [["#GetsInstance > p"]] },
  { name: "passes close to a memo", file: "ToMemo.jsx", expected: [["#ToMemo > p"]] },
  { name: "passes close to a memo with a comparison", file: "ToCompared.jsx", expected: [["#ToCompared > p"]] },
  { name: "passes close to a forwardRef", file: "ToRef.jsx", expected: [["#ToRef > p"]] },
  { name: "passes close to a class", file: "ToClass.jsx", expected: [["#ToClass > p"]] },
  { name: "passes close to a component that reads the environment", file: "ToEnv.jsx", expected: [["#ToEnv > p"]] },
  { name: "passes close to a component with a dynamic import", file: "ToLoader.jsx", expected: [["#ToLoader > p"]] },
  { name: "passes close to a list keyed after a spread", file: "ToKeyed.jsx", expected: [["#ToKeyed > p:nth-child(1)", "#ToKeyed > p:nth-child(2)"]] },
  { name: "passes close one level deeper", file: "ToDeeper.jsx", expected: [["#ToDeeper > p"]] },
  { name: "passes close to an anonymous component", file: "ToAnonymous.jsx", expected: [["#ToAnonymous > p"]] },
  { name: "passes close to an anonymous memo", file: "ToAnonymousMemo.jsx", expected: [["#ToAnonymousMemo > p"]] },
  { name: "passes close to an anonymous class", file: "ToAnonymousClass.jsx", expected: [["#ToAnonymousClass > p"]] },
  { name: "passes close to a component under a HOC of the app", file: "ToLogged.jsx", expected: [["#ToLogged > p"]] },
  { name: "passes close to a component under a library HOC", file: "ToLibWrapped.jsx", expected: [["#ToLibWrapped > p"]] },
  { name: "passes close to a component that shows a helper of another file", file: "ToHelper.jsx", expected: [["#ToHelper > p"]] },
  { name: "passes close to a component defined in a function", file: "ToInner.jsx", expected: [["#ToInner > p"]] },
  { name: "passes close to a component next to a helper", file: "ToMixed.jsx", expected: [["#ToMixed > p"]] },
  { name: "passes close to a library component", file: "ToLibrary.jsx", expected: [["#ToLibrary > .lib-button"]] },
  { name: "onRenderRow that paints", file: "OnRender.jsx", expected: [] },
  { name: "onRenderRow that paints next to own elements", file: "OnRenderNext.jsx", expected: [["#OnRenderNext > h2"]] },
  { name: "render function of a third file", file: "RendersThird.jsx", expected: [] },
  { name: "render function next to own elements", file: "RendersNext.jsx", expected: [["#RendersNext > h2"]] },
  { name: "render function inside another", file: "RendersClosure.jsx", expected: [] },
  { name: "render function one level deeper", file: "RendersDeeper.jsx", expected: [] },
  { name: "render function through a context", file: "RendersContext.jsx", expected: [] },
  { name: "render function in a class instance", file: "RendersInstance.jsx", expected: [] },
  { name: "render function in an object with no prototype", file: "RendersBare.jsx", expected: [] },
  { name: "render function behind a getter", file: "RendersGetter.jsx", expected: [] },
  { name: "render function that returns received elements", file: "RendersGiven.jsx", expected: [] },
  { name: "render function that returns a constant", file: "RendersConstant.jsx", expected: [] },
  { name: "render function that returns text", file: "RendersText.jsx", expected: [] },
  { name: "render function with createElement in a .js file", file: "RendersPlain.jsx", expected: [] },
  { name: "createElement function of a .js file, called", file: "CallsPlain.jsx", expected: [] },
  // Neither the element nor those the library makes have a known origin, so they look the same.
  { name: "createElement function of a .js file, called by a library", file: "RendersPlainInLibrary.jsx", expected: [], open: true },
  { name: "render function of a third file, called by a library", file: "RendersInLibrary.jsx", expected: [] },
  { name: "render function written next to who calls it", file: "RendersHeadless.jsx", expected: [] },
  { name: "keyed render function written next to who calls it", file: "RendersKeyed.jsx", expected: [] },
];

/**
 * Files whose only element is a component of another file, and the outermost DOM element is out
 * of the code of that component. Checked twice: "proof", where they receive nothing, and
 * "proofClose", where they receive a function.
 */
const proof: Pick<AdversarialCase, "name" | "file" | "expected" | "open">[] = [
  { name: "element is a constant", file: "Constant.jsx", expected: [["#Constant > p"]] },
  { name: "element is in a list of its file", file: "List.jsx", expected: [["#List > p"]] },
  { name: "element is from a helper", file: "Helper.jsx", expected: [["#Helper > p"]] },
  { name: "element is from a helper that calls another", file: "HelperTwice.jsx", expected: [["#HelperTwice > p"]] },
  { name: "component is an object method", file: "ObjectMethod.jsx", expected: [["#ObjectMethod > p"]] },
  { name: "element is keyed after a spread, first of two", file: "KeyedFirst.jsx", expected: [["#KeyedFirst > p"]] },
  { name: "element is keyed after a spread, second of two", file: "KeyedSecond.jsx", expected: [["#KeyedSecond > p"]] },
  { name: "element is an imported constant", file: "ImportedConstant.jsx", expected: [["#ImportedConstant > p"]] },
  { name: "element is from an imported helper", file: "ImportedHelper.jsx", expected: [["#ImportedHelper > p"]] },
  { name: "element is from an imported hook", file: "ImportedHook.jsx", expected: [["#ImportedHook > p"]] },
  { name: "element is from a helper of an imported namespace", file: "ImportedNamespace.jsx", expected: [["#ImportedNamespace > p"]] },
  { name: "element is from a method of an imported object", file: "ImportedMember.jsx", expected: [["#ImportedMember > p"]] },
  { name: "element is from an imported helper that calls another", file: "ImportedChain.jsx", expected: [["#ImportedChain > p"]] },
  { name: "code is equal to that of another file", file: "EqualCode.jsx", expected: [["#EqualCode > p"]] },
  { name: "element is kept in state", file: "State.jsx", expected: [["#State > p"]] },
  { name: "element is from a method of its class", file: "ClassMethod.jsx", expected: [["#ClassMethod > p"]] },
  { name: "view is picked from a map", file: "Views.jsx", expected: [["#Views > p"]] },
  { name: "component reads the mode", file: "Mode.jsx", expected: [["#Mode > p"]] },
  { name: "component clones its own element", file: "Clone.jsx", expected: [["#Clone > p"]] },
  { name: "element is from a library function", file: "LibraryElement.jsx", expected: [["#LibraryElement > p"]] },
  { name: "element is in a list from a library function", file: "LibraryList.jsx", expected: [["#LibraryList > p"]] },
  { name: "imported helper, passed on", file: "PassesImported.jsx", expected: [["#PassesImported > p"]] },
  { name: "component passes on an imported helper", file: "PartGivesImported.jsx", expected: [["#PartGivesImported > p"]] },
  { name: "component passes on a function of its own", file: "PartGivesClosure.jsx", expected: [["#PartGivesClosure > p"]] },
  { name: "child is from an imported helper", file: "ChildHelper.jsx", expected: [["#ChildHelper > p"]] },
  { name: "child is from a library function", file: "ChildLibrary.jsx", expected: [["#ChildLibrary > p"]] },
  { name: "element is in the router of its file", file: "Routes.jsx", expected: [["#Routes > em"]] },
  { name: "element is picked from a map of its file", file: "LocalMap.jsx", expected: [["#LocalMap > p"]] },
  { name: "function is picked from an imported map", file: "ImportedViews.jsx", expected: [["#ImportedViews > p"]] },
  { name: "element is picked from an imported map", file: "ImportedIcons.jsx", expected: [["#ImportedIcons > p"]] },
  { name: "element is inside an imported list", file: "ImportedFirst.jsx", expected: [["#ImportedFirst > p"]] },
  { name: "elements are all those of an imported list", file: "ImportedAll.jsx", expected: [["#ImportedAll > p"]] },
  { name: "component is a static method", file: "StaticMethod.jsx", expected: [["#StaticMethod > p"]] },
  { name: "file is asked for with a query, imported helper", file: "SplitHelper.jsx", expected: [["#SplitHelper > p"]] },
  { name: "file is asked for with a query, keyed after a spread", file: "split.jsx", expected: [["#SplitKeyed > p"]] },
  { name: "element is under a literal key of an imported map", file: "LiteralKey.jsx", expected: [["#LiteralKey > p"]] },
  { name: "plain JSX in a file asked for with a query, that file", file: "splitPage.jsx", expected: [["#SplitUser > ul"]] },
  { name: "plain JSX in a file asked for with a query, file that uses it", file: "SplitUser.jsx", expected: [["#SplitUser > ul"]] },
];

/** The same, without a function that means nothing: these are about the ones that do. */
const unproven: typeof proof = [
  { name: "layout around a page kept in a constant", file: "LayoutUser.jsx", expected: [["#LayoutUser > h2"]] },
  { name: "function in a received element, called", file: "ColumnStrict.jsx", expected: [] },
  { name: "function in a received element, passed on", file: "ColumnPassed.jsx", expected: [] },
  { name: "function in a received element, read one level down", file: "ColumnBelow.jsx", expected: [] },
  { name: "function in a received element, read by a library", file: "ColumnLibrary.jsx", expected: [] },
  { name: "function from a context, passed on", file: "ContextPassed.jsx", expected: [] },
  { name: "function from a context, read one level down", file: "ContextBelow.jsx", expected: [] },
  { name: "function kept in a module", file: "ModuleKept.jsx", expected: [] },
  { name: "function from a store, passed on", file: "StoreKept.jsx", expected: [] },
  { name: "createElement function of a .js file, called by an object method", file: "PlainToMethod.jsx", expected: [] },
  { name: "function in a parameter with the name of a helper", file: "SameName.jsx", expected: [] },
  { name: "function that the component also imports", file: "SameHelper.jsx", expected: [] },
  { name: "createElement function of a .js file, called by a static method", file: "StaticCalls.jsx", expected: [] },
  { name: "menu made from the same list as the page", file: "MenuUser.jsx", expected: [["#MenuUser > nav"]] },
  { name: "text from the same list as the page", file: "RouteUser.jsx", expected: [["#RouteUser > nav"]] },
  { name: "function that is also in an imported map", file: "SameView.jsx", expected: [] },
  { name: "another entry of a map that the component reads by a literal key", file: "OtherEntry.jsx", expected: [["#OtherEntry > h2"]] },
  // Only running the code would tell which entry it picks, so all of them count as its own.
  { name: "another entry of a map that the component picks from", file: "OtherPicked.jsx", expected: [], open: true },
  // The proof says what a component could make, not what it did. The same through a module or a component used as a value.
  { name: "function from a context that the component also imports", file: "TwoRoutes.jsx", expected: [], open: true },
  // The same, with an element.
  { name: "constant from a context that the component also imports", file: "TwoRoutesConstant.jsx", expected: [["#TwoRoutesConstant > h2"]], open: true },
  // The plugin does not know the component, so it looks like one of a library. The same on Vite 5 to 7 if it reads the mode.
  { name: "createElement function of a .js file, called by a component of a .js file", file: "PlainComponent.jsx", expected: [], open: true },
];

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

  // The outermost element was created with createElement, by the compiler or by hand.
  { name: "list keyed after a spread", file: at("shapes/picker.jsx"), state: "shapes", expected: [["#picker > ul"]] },
  { name: "list rebuilt in its own file", file: at("shapes/ownRebuild.jsx"), state: "shapes", expected: [["#own-rebuild > ul"]] },
  { name: "element and component keyed after a spread", file: at("shapes/both.jsx"), state: "shapes", expected: [["#both > div"]] },
  { name: "mapped components keyed after a spread, in a wrapper", file: at("shapes/keyed.jsx"), state: "shapes", expected: [["#keyed > div"]] },
  { name: "mapped components keyed after a spread", file: at("shapes/keyedBare.jsx"), state: "shapes", expected: [["#keyed-bare > article:nth-child(1)", "#keyed-bare > article:nth-child(2)"]] },
  { name: "prop getter before the key", file: at("shapes/options.jsx"), state: "shapes", expected: [["#options > button:nth-child(1)", "#options > button:nth-child(2)"]] },
  { name: "keyed spread, render prop forwarded", file: at("shapes/nested.jsx"), state: "shapes", expected: [["#nested > .shell"]] },
  { name: "render prop forwarded, in a library slot", file: at("shapes/nestedSlot.jsx"), state: "shapes", expected: [["#nested-slot > .shell"]] },
  { name: "keyed spread, render prop forwarded, in a library slot", file: at("shapes/nestedKeyedSlot.jsx"), state: "shapes", expected: [["#nested-keyed-slot > .shell"]] },
  { name: "render prop forwarded, rebuilt by another file", file: at("shapes/nestedRebuilt.jsx"), state: "shapes", expected: [["#nested-rebuilt > .shell"]] },
  { name: "file that rebuilds an element of another", file: at("shapes/rebuilder.jsx"), state: "shapes", expected: [["#nested-rebuilt > .shell"]] },
  { name: "render prop forwarded, rebuilt by a library", file: at("shapes/nestedLibRebuilt.jsx"), state: "shapes", expected: [["#nested-lib-rebuilt > .shell"]] },
  { name: "render function inside an object, rebuilt by a library", file: at("shapes/columns.jsx"), state: "shapes", expected: [["#columns > section"]] },
  { name: "React.createElement, default import", file: at("shapes/reactDefault.jsx"), state: "shapes", expected: [["#react-default > ul"]] },
  { name: "React.createElement, namespace import", file: at("shapes/reactNamespace.jsx"), state: "shapes", expected: [["#react-namespace > ul"]] },
  { name: "React.createElement kept in a variable", file: at("shapes/reactAlias.jsx"), state: "shapes", expected: [["#react-alias > ul"]] },
  // Contrived: takes createElement out of the React object by destructuring it, in a JSX file.
  // These files get no frame, on purpose.
  { name: "createElement destructured from React", file: at("shapes/reactDestructured.jsx"), state: "shapes", expected: [["#react-destructured > ul"]] },
  { name: "function as children, rebuilt by a library", file: at("shapes/functionChildren.jsx"), state: "shapes", expected: [["#function-children > section"]] },
  { name: "createElement under another name", file: at("shapes/aliased.jsx"), state: "shapes", expected: [["#aliased > ul"]] },

  // A memo that skips its render keeps the props of the element it had before.
  { name: "memo before the swap, shown file", file: at("shapes/adminBadge.jsx"), state: "shapes", expected: [["#badge > span"], ["#cond > span:nth-child(2)"]] },
  { name: "memo before the swap, other file", file: at("shapes/userBadge.jsx"), state: "shapes", expected: [] },
  { name: "memo after the swap, old file", file: at("shapes/adminBadge.jsx"), state: "swapped", expected: [["#cond > span:nth-child(2)"]] },
  { name: "memo after the swap, new file", file: at("shapes/userBadge.jsx"), state: "swapped", expected: [["#badge > span"]] },
  { name: "memo with a comparison before the swap, shown file", file: at("shapes/adminTuned.jsx"), state: "shapes", expected: [["#tuned > span"]] },
  { name: "memo with a comparison before the swap, other file", file: at("shapes/userTuned.jsx"), state: "shapes", expected: [] },
  { name: "memo with a comparison after the swap, old file", file: at("shapes/adminTuned.jsx"), state: "swapped", expected: [] },
  { name: "memo with a comparison after the swap, new file", file: at("shapes/userTuned.jsx"), state: "swapped", expected: [["#tuned > span"]] },
  { name: "memo constant before the swap, shown file", file: at("shapes/adminConstant.jsx"), state: "shapes", expected: [["#swap-constant > span"]] },
  { name: "memo constant before the swap, other file", file: at("shapes/userConstant.jsx"), state: "shapes", expected: [] },
  { name: "memo constant after the swap, old file", file: at("shapes/adminConstant.jsx"), state: "swapped", expected: [] },
  { name: "memo constant after the swap, new file", file: at("shapes/userConstant.jsx"), state: "swapped", expected: [["#swap-constant > span"]] },
  { name: "memo from two owners before the swap", file: at("shapes/given.jsx"), state: "shapes", expected: [["#fallback > span"]] },
  { name: "memo from two owners after the swap, old file", file: at("shapes/given.jsx"), state: "swapped", expected: [] },
  { name: "memo from two owners after the swap, new file", file: at("shapes/Fallback.jsx"), state: "swapped", expected: [["#fallback > span"]] },
  { name: "memo before a library makes its own", file: at("shapes/libGiven.jsx"), state: "shapes", expected: [["#lib-fallback > span"]] },
  { name: "memo after a library makes its own", file: at("shapes/libGiven.jsx"), state: "swapped", expected: [] },

  // More frames that must survive.
  { name: "list keyed before a spread", file: at("shapes/pickerKeyFirst.jsx"), state: "shapes", expected: [["#picker-key-first > ul"]] },
  { name: "same memo as another file, other props", file: at("shapes/cond.jsx"), state: "shapes", expected: [["#cond > span:nth-child(1)"]] },
  { name: "page created by a library", file: at("shapes/Home.jsx"), state: "shapes", expected: [["#home > section"]] },
  { name: "helper called by a page created by a library", file: at("shapes/pageTitle.jsx"), state: "shapes", expected: [["#home h2"]] },
  { name: "memo page created by a library", file: at("shapes/MemoPage.jsx"), state: "shapes", expected: [["#memo-page > section"]] },
  { name: "forwardRef page created by a library", file: at("shapes/RefPage.jsx"), state: "shapes", expected: [["#ref-page > section"]] },
  { name: "row created by a virtual list", file: at("shapes/VirtualRow.jsx"), state: "shapes", expected: [["#virtual button:nth-child(1)"], ["#virtual button:nth-child(2)"]] },
  { name: "component under a HOC", file: at("shapes/Labelled.jsx"), state: "shapes", expected: [["#labelled > section"]] },
  { name: "HOC", file: at("shapes/hoc.jsx"), state: "shapes", expected: [["#labelled > section"]] },
  { name: "file that uses a library list with no element", file: at("shapes/headless.jsx"), state: "shapes", expected: [["#headless > em:nth-child(1)", "#headless > em:nth-child(2)"]] },
  { name: "render prop of a library that adds no element", file: at("shapes/bareRow.jsx"), state: "shapes", expected: [["#bare-rows > em:nth-child(1)", "#bare-rows > em:nth-child(2)"]] },
  { name: "object shared with library elements above", file: at("shapes/ClientUser.jsx"), state: "shapes", expected: [["#client > p"]] },
  { name: "ordinary file after a burst", file: at("shapes/plainFile.jsx"), state: "burst", expected: [["#late > p"]] },
  { name: "trigger in a library tooltip after a burst", file: at("shapes/wrappedTrigger.jsx"), state: "burst", expected: [["#late > button"]] },

  ...(["given", "updated"] as const).flatMap((state) =>
    decisions.map(({ name, file, expected }) => ({ name: `${name} (${state})`, file: at(`decisions/${file}`), state, expected })),
  ),
  ...functions.map((item) => ({ ...item, file: at(`functions/${item.file}`), state: "functions" as const })),
  ...unproven.map((item) => ({ ...item, file: at(`proof/${item.file}`), state: "proof" as const })),
  ...(["proof", "proofClose"] as const).flatMap((state) =>
    proof.map((item) => ({ ...item, name: state === "proof" ? item.name : `${item.name}, close received`, file: at(`proof/${item.file}`), state })),
  ),
];
