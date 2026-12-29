import { createElement } from "react";
import List from "./List.jsx";

const menu = <List items={["m"]} renderItem={(item) => <li key={item}>{item}</li>} />;

export const OwnRebuild = () => createElement(menu.type, { ...menu.props });
