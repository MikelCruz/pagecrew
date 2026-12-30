import { Children, cloneElement, Component, createContext, useContext, useState } from "react";
import { flexCell, flexRow } from "../lib/proof.js";
import { chained } from "./chain.jsx";
import * as everything from "./shared.jsx";
import { shared, sharedRow, ui, useDialog } from "./shared.jsx";

// The outermost element is out of the code of the component.
const EMPTY = <p>empty</p>;
export const Empty = () => EMPTY;

const TABS = [{ id: "first", body: <p>first</p> }];
export const Tabs = () => TABS[0].body;

const show = (text) => <p>{text}</p>;
export const Helped = () => show("helped");

const inner = (text) => <p>{text}</p>;
const outer = (text) => inner(text);
export const HelpedTwice = () => outer("twice");

export const UI = {
  Title({ text }) {
    return <p>{text}</p>;
  },
  Calls({ render }) {
    return render("method");
  },
};

export const KeyedA = () => ["a"].map((id) => <p {...{ title: id }} key={id}>a</p>);
export const KeyedB = () => ["b"].map((id) => <p {...{ title: id }} key={id}>b</p>);

export const ShowsShared = () => shared;
export const CallsShared = () => sharedRow("row");
export const CallsHook = () => {
  const { dialog } = useDialog();
  return <>{dialog}</>;
};
export const CallsNamespace = () => everything.sharedRow("namespace");
export const CallsMember = () => ui.row("member");
export const CallsChain = () => chained("chain");

export const InState = () => {
  const [element] = useState(<p>state</p>);
  return element;
};

export class Method extends Component {
  row() {
    return <p>row</p>;
  }
  render() {
    return this.row();
  }
}

const VIEWS = { list: () => <p>list</p>, grid: () => <p>grid</p> };
export const View = ({ kind }) => VIEWS[kind]();

export const Pass = ({ children }) => children;
export const Env = () => <p>{process.env.NODE_ENV === "test" ? "test" : "env"}</p>;
export const CloneOwn = () => cloneElement(<p>clone</p>, { title: "clone" });
export const LibraryCell = () => flexCell("cell");
export const LibraryRow = () => flexRow("row");

// The outermost element is from a function, or an element, that reached the component.
export const Calls = ({ render }) => render("called");
export const GivesImported = () => <Calls render={sharedRow} />;
export const GivesClosure = () => <Calls render={(text) => <p>{text}</p>} />;
export const Section = ({ children }) => Children.only(children).props.render("section");

export const Painter = createContext(null);
export const CallsContext = () => useContext(Painter)("context");

let kept;
export const keep = (render) => {
  kept = render;
};
export const CallsKept = () => kept("kept");

/** Its parameter has the name of a helper of this file. */
export const Shadows = ({ show }) => show("shadow");
/** It receives what it also imports. */
export const CallsBoth = ({ render }) => (render ? render("both") : sharedRow("both"));

const Shown = createContext(null);
export const ShowsPage = Shown.Provider;
const Outlet = () => useContext(Shown);
export const Layout = () => (
  <>
    <h2>Layout</h2>
    <Outlet />
  </>
);
