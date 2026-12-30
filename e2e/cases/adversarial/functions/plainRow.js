import { createElement } from "react";

export const plainRow = (text) => createElement("p", { key: text }, text);
