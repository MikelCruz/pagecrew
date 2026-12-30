import { createElement } from "react";

/** Calls what it gets, as tables do with their cells. */
export const flexCell = (text) => createElement("p", null, text);
export const flexRow = (text) => [createElement("p", { key: "row" }, text)];
export const TableOf = ({ children }) => children.props.render("table");
export const Router = ({ router }) => router.element;
