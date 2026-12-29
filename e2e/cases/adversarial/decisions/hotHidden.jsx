import React from "react";
import List from "../shapes/List.jsx";
import MemoCard from "./MemoCard.jsx";

const h = React.createElement;
const text = "Plain";

// Not a component, so the file that uses it takes the hot update.
export const hotHidden = () => h(List, { items: [text], renderItem: (item) => [item, <MemoCard key="card" label="hot" />] });
