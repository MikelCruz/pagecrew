// 60 hand-labelled cases, written from the component source. The resolver was not on disk
// yet, but its approach was already decided by whoever wrote the labels.
//
// A file paints the outermost DOM elements produced by the React elements written in
// it, component elements included. One group per appearance of the component that
// contains them. Order does not matter. [] means the file paints nothing of its own.
//
// Two exceptions, for files that only give data to the app or wrap what they are given:
// - The element of a context provider paints nothing. The file's own elements below it do.
// - What a component received in its props is not painted by the file that passes it on.
//
// Every selector must match exactly one element.

export type State =
  | "studio" // example app, with the lazy section loaded
  | "studio-loading" // the lazy section is still on its way
  | "studio-modal" // details of the first product open
  | "studio-subscribed" // newsletter form sent
  | "cases" // e2e/cases/app
  | "cases-open"; // its toggle open

export interface HotEdit {
  from: string;
  to: string;
  /** Where the edit shows once it has reached the page. */
  shows: { selector: string; text: string };
}

export interface Case {
  name: string;
  file: string;
  state: State;
  expected: string[][];
  /** Applied to the running page, which must take it without a full reload. */
  hot?: HotEdit;
}

const app = ["header.header", "main", "footer.footer"];
const sections = ["#shop", "#process", "#classes", "#notes", "#visit"];
const products = [1, 2, 3, 4].map((n) => `#shop article:nth-of-type(${n})`);
const lessons = [1, 2, 3].map((n) => `#classes article:nth-of-type(${n})`);
const terms = ["dt:nth-of-type(1)", "dd:nth-of-type(1)", "dt:nth-of-type(2)", "dd:nth-of-type(2)"];

export const cases: Case[] = [
  // Example app
  { name: "entry file", file: "src/main.jsx", state: "studio", expected: [app] },
  { name: "app inside a provider", file: "src/App.jsx", state: "studio", expected: [app] },
  { name: "app with an open portal", file: "src/App.jsx", state: "studio-modal", expected: [[...app, "body > .backdrop"]] },
  { name: "context provider", file: "src/context/CartContext.jsx", state: "studio", expected: [] },
  { name: "single element", file: "src/components/Header.jsx", state: "studio", expected: [["header.header"]] },
  { name: "component used in two places", file: "src/components/Logo.jsx", state: "studio", expected: [["header .logo"], ["footer .logo"]] },
  { name: "early return, before", file: "src/components/Newsletter.jsx", state: "studio", expected: [["form.newsletter"]] },
  { name: "early return, after", file: "src/components/Newsletter.jsx", state: "studio-subscribed", expected: [["p.newsletter"]] },
  { name: "class component", file: "src/components/OpeningHours.jsx", state: "studio", expected: [["dl.hours"]] },
  { name: "memo in a list", file: "src/components/ProductCard.jsx", state: "studio", expected: products.map((p) => [p]) },
  { name: "leaf that shares its class name", file: "src/components/Price.jsx", state: "studio", expected: products.map((p) => [`${p} > .price`]) },
  { name: "wrapper around foreign children", file: "src/components/Section.jsx", state: "studio", expected: sections.map((s) => [s]) },
  { name: "fragment, repeated", file: "src/components/SectionTitle.jsx", state: "studio", expected: sections.map((s) => [`${s} > h2`, `${s} > hr`]) },
  { name: "component that clones its children", file: "src/components/StepList.jsx", state: "studio", expected: [["ol.steps"]] },
  { name: "component whose element was cloned", file: "src/components/Step.jsx", state: "studio", expected: [1, 2, 3, 4].map((n) => [`ol.steps > li:nth-child(${n})`]) },
  { name: "conditional inside a list", file: "src/components/Tag.jsx", state: "studio", expected: [[`${products[0]} > .tag`], [`${products[2]} > .tag`]] },
  {
    name: "component used by several files",
    file: "src/components/Button.jsx",
    state: "studio",
    expected: [
      ...products.flatMap((p) => [[`${p} button:nth-of-type(1)`], [`${p} button:nth-of-type(2)`]]),
      ...lessons.map((l) => [`${l} > button`]),
    ],
  },
  { name: "static section", file: "src/sections/Hero.jsx", state: "studio", expected: [["#top"]] },
  { name: "section made of components", file: "src/sections/Process.jsx", state: "studio", expected: [["#process"]] },
  { name: "lazy, loaded", file: "src/sections/Visit.jsx", state: "studio", expected: [["#visit"]] },
  { name: "lazy, still loading", file: "src/sections/Visit.jsx", state: "studio-loading", expected: [] },
  { name: "portal", file: "src/components/Modal.jsx", state: "studio-modal", expected: [["body > .backdrop"]] },

  // e2e/cases/app
  { name: "entry file with two roots", file: "cases/main.jsx", state: "cases", expected: [["#page"], ["#second > .banner"]] },
  { name: "component in two roots", file: "cases/Banner.jsx", state: "cases", expected: [["#banner > .banner"], ["#second > .banner"]] },
  { name: "list with no wrapper", file: "cases/List.jsx", state: "cases", expected: [[1, 2, 3].map((n) => `#list > li:nth-child(${n})`)] },
  { name: "nested list", file: "cases/Tree.jsx", state: "cases", expected: [["#tree > ul"]] },
  { name: "keyed fragments", file: "cases/Terms.jsx", state: "cases", expected: [terms.map((t) => `#terms > ${t}`)] },
  { name: "memo with a comparison", file: "cases/Compared.jsx", state: "cases", expected: [["#compared > p:nth-child(1)"], ["#compared > p:nth-child(2)"], ["#only > p"]] },
  { name: "class with defaultProps", file: "cases/Badge.jsx", state: "cases", expected: [["#badges > .badge-calm"], ["#badges > .badge-loud"]] },
  { name: "file that uses a class with defaultProps", file: "cases/BadgePair.jsx", state: "cases", expected: [["#badges > .badge-calm", "#badges > .badge-loud"]] },
  { name: "cloneElement", file: "cases/Cloned.jsx", state: "cases", expected: [["#cloned > button"]] },
  { name: "cloneElement around a plain element", file: "cases/ClonedOuter.jsx", state: "cases", expected: [["#cloned-outer > div"]] },
  { name: "forwardRef", file: "cases/Field.jsx", state: "cases", expected: [["#field > label"]] },
  { name: "portal next to an element", file: "cases/Hint.jsx", state: "cases", expected: [["#hint > button", "body > .hint"]] },
  { name: "null", file: "cases/Nothing.jsx", state: "cases", expected: [] },
  { name: "only text", file: "cases/Words.jsx", state: "cases", expected: [] },
  { name: "only children", file: "cases/Passthrough.jsx", state: "cases", expected: [] },
  { name: "own markup not shown, only children", file: "cases/Mixed.jsx", state: "cases", expected: [] },
  { name: "only another component", file: "cases/Only.jsx", state: "cases", expected: [["#only > p"]] },
  { name: "several components in a file", file: "cases/Several.jsx", state: "cases", expected: [["#title > h4"], ["#note > p", "#note > small"]] },
  { name: "conditional, off", file: "cases/Toggle.jsx", state: "cases", expected: [["#toggle > button"]] },
  { name: "conditional, on", file: "cases/Toggle.jsx", state: "cases-open", expected: [["#toggle > button", "#toggle > .panel"]] },

  // After a hot update
  {
    name: "hot: memo in a list",
    file: "src/components/ProductCard.jsx",
    state: "studio",
    expected: products.map((p) => [p]),
    hot: { from: "<h3>{product.name}</h3>", to: "<h3>{product.name} (edited)</h3>", shows: { selector: `${products[0]} > h3`, text: "(edited)" } },
  },
  {
    name: "hot: lazy",
    file: "src/sections/Visit.jsx",
    state: "studio",
    expected: [["#visit"]],
    hot: { from: "12 Sample Lane", to: "14 Sample Lane", shows: { selector: "#visit > p", text: "14 Sample Lane" } },
  },
  {
    name: "hot: context provider",
    file: "src/context/CartContext.jsx",
    state: "studio",
    expected: [],
    hot: { from: "useState(0)", to: "useState(7)", shows: { selector: ".cart", text: "Basket (7)" } },
  },
  {
    name: "hot: class component",
    file: "src/components/OpeningHours.jsx",
    state: "studio",
    expected: [["dl.hours"]],
    hot: { from: "<dt>{day}</dt>", to: "<dt>{day} (edited)</dt>", shows: { selector: "dl.hours > div:first-child > dt", text: "(edited)" } },
  },
  {
    name: "hot: portal",
    file: "src/components/Modal.jsx",
    state: "studio-modal",
    expected: [["body > .backdrop"]],
    hot: { from: "<h3>{title}</h3>", to: "<h3>{title} (edited)</h3>", shows: { selector: ".modal > h3", text: "(edited)" } },
  },
  {
    name: "hot: list grows an element per item",
    file: "cases/List.jsx",
    state: "cases",
    expected: [[1, 2, 3, 4].map((n) => `#list > li:nth-child(${n})`)],
    hot: { from: "return items.map(", to: 'return [...items, "four"].map(', shows: { selector: "#list > li:last-child", text: "four" } },
  },
  {
    name: "hot: nested list",
    file: "cases/Tree.jsx",
    state: "cases",
    expected: [["#tree > ul"]],
    hot: { from: "<span>{item.name}</span>", to: "<span>{item.name} (edited)</span>", shows: { selector: "#tree > ul > li:last-child", text: "b (edited)" } },
  },
  {
    name: "hot: keyed fragments",
    file: "cases/Terms.jsx",
    state: "cases",
    expected: [terms.map((t) => `#terms > ${t}`)],
    hot: { from: "<dd>{meaning}</dd>", to: "<dd>{meaning} (edited)</dd>", shows: { selector: "#terms > dd:nth-of-type(1)", text: "(edited)" } },
  },
  {
    name: "hot: class with defaultProps",
    file: "cases/Badge.jsx",
    state: "cases",
    expected: [["#badges > .badge-calm"], ["#badges > .badge-loud"]],
    // Not the default itself: React 18 applies it in the parent, which this edit does not render again.
    hot: { from: "{this.props.tone}</span>", to: "{this.props.tone} (edited)</span>", shows: { selector: "#badges > span:first-child", text: "(edited)" } },
  },
  {
    name: "hot: cloneElement",
    file: "cases/Cloned.jsx",
    state: "cases",
    expected: [["#cloned > button"]],
    hot: { from: ">Clone<", to: ">Clone (edited)<", shows: { selector: "#cloned > button", text: "(edited)" } },
  },
  {
    name: "hot: forwardRef",
    file: "cases/Field.jsx",
    state: "cases",
    expected: [["#field > label"]],
    hot: { from: "{label} <input", to: "{label} (edited) <input", shows: { selector: "#field > label", text: "(edited)" } },
  },
  {
    name: "hot: null becomes an element",
    file: "cases/Nothing.jsx",
    state: "cases",
    expected: [["#nothing > p"]],
    hot: { from: "enabled = false", to: "enabled = true", shows: { selector: "#nothing", text: "Enabled" } },
  },
  {
    name: "hot: only text",
    file: "cases/Words.jsx",
    state: "cases",
    expected: [],
    hot: { from: "Just words", to: "Other words", shows: { selector: "#words", text: "Other words" } },
  },
  {
    name: "hot: only children",
    file: "cases/Passthrough.jsx",
    state: "cases",
    expected: [],
    hot: { from: "return children;", to: 'return ["Edited: ", children];', shows: { selector: "#passthrough", text: "Edited: " } },
  },
  {
    name: "hot: conditional stays on",
    file: "cases/Toggle.jsx",
    state: "cases-open",
    expected: [["#toggle > button", "#toggle > .panel"]],
    hot: { from: ">Panel<", to: ">Panel (edited)<", shows: { selector: "#toggle > .panel", text: "(edited)" } },
  },
  {
    name: "hot: component in two roots",
    file: "cases/Banner.jsx",
    state: "cases",
    expected: [["#banner > .banner"], ["#second > .banner"]],
    hot: { from: "{text}", to: "{text} (edited)", shows: { selector: "#second > .banner", text: "(edited)" } },
  },
  {
    name: "hot: several components in a file",
    file: "cases/Several.jsx",
    state: "cases",
    expected: [["#title > h4"], ["#note > p", "#note > small"]],
    hot: { from: "Two exports", to: "Still two exports", shows: { selector: "#note > small", text: "Still two" } },
  },
  {
    name: "hot: only another component",
    file: "cases/Only.jsx",
    state: "cases",
    expected: [["#only > p"]],
    hot: { from: 'label="only"', to: 'label="edited"', shows: { selector: "#only > p", text: "edited" } },
  },
];
